// ─── "Create New Map" orchestration ───────────────────────────────────────────
// Ties together: read the bundled blank-map template resource → build a
// fresh container (buildBlankMap, map-write.ts) → load it in-memory through
// the exact same path Import Map uses (loadParsedMapFile, map-file.ts), so
// the rest of the app treats a freshly-created map no differently from one
// just opened — except it has no file path yet. Deliberately does NOT
// prompt for or write to a save location here — the user can work on a new
// map entirely in-memory; the first real Save (or Save As) is what prompts
// for a path, exactly like any other never-saved document (see
// commitMapWithPathPrompt in map-file.ts). Tauri-only — needs real
// filesystem read access for the template resource; there is no equivalent
// for the web build.

import { isTauri, readBinaryFile } from '@/lib/native-fs'
import { readMapContainer, buildMapContainer, gzipBytes, gunzipBytes, buildBlankMap, type BlankMapPlayer, type MapContainer } from '@/lib/map-write'
import { loadParsedMapFile, type OpenMapResult } from '@/lib/map-file'
import type { LandWaterMask } from '@/lib/map-grid/image-reduce'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { blankMapFromMask } from '@/lib/rmg/map-from-image'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'

export interface CreateNewMapOptions {
  mapName: string
  sizeX: number
  sizeZ: number
  /** Biome id 1-7 (BIOME_NAMES in terrain-colors.ts). */
  biomeId: number
  /** Fills the whole map with water of this id at level -1 (see BlankMapOptions); `biomeId` stays the ground under it. */
  waterId?: number
  players: BlankMapPlayer[]
}

/** Reads the bundled blank-map template, lets `build` make the container from it, and loads that as a new map with no file path (see the header). */
async function loadNewMap(mapName: string, build: (template: MapContainer) => MapContainer): Promise<OpenMapResult> {
  const { resourceDir, join } = await import('@tauri-apps/api/path')
  // Tauri preserves the declared resource's original directory structure
  // under $RESOURCE (tauri.conf.json's "resources/template.map" entry ->
  // $RESOURCE/resources/template.map) — confirmed against a real dev build,
  // where the file lands at src-tauri/target/debug/resources/template.map.
  const templatePath = await join(await resourceDir(), 'resources', 'template.map')
  const templateBuffer = await readBinaryFile(templatePath)
  if (!templateBuffer) throw new Error(`Could not read the blank-map template at "${templatePath}"`)

  const container = build(readMapContainer(await gunzipBytes(new Uint8Array(templateBuffer))))
  const gzipped = await gzipBytes(buildMapContainer(container))
  const buffer = gzipped.buffer.slice(gzipped.byteOffset, gzipped.byteOffset + gzipped.byteLength) as ArrayBuffer

  const name = mapName.endsWith('.map') ? mapName : `${mapName}.map`
  const result = await loadParsedMapFile(name, null, buffer)
  // A brand-new map has nowhere on disk yet — unlike opening a real file
  // (where loadParsedMapFile's own markClean() correctly means "nothing
  // changed since disk"), this needs saving somewhere, so the dirty-dot/
  // exit-guard must reflect that immediately rather than only after the
  // user's first edit.
  useMapDocumentStore.setState({ mapIsDirty: true })
  return result
}

/**
 * Build a brand-new blank .map document in memory and load it into the app
 * exactly like Import Map would — with no file path yet. Returns null only
 * when not running in Tauri (no write access at all in the web build, and
 * the template resource itself needs real filesystem read access even
 * though nothing is written here).
 */
export async function createNewMap(options: CreateNewMapOptions): Promise<OpenMapResult | null> {
  if (!isTauri()) return null
  return loadNewMap(options.mapName, (template) => buildBlankMap(template, { sizeX: options.sizeX, sizeZ: options.sizeZ, biomeId: options.biomeId, waterId: options.waterId, players: options.players }))
}

/** A new map whose land and water come from a reduced picture ("Map from image"); null in the web build, like `createNewMap`. */
export async function createMapFromMask(mapName: string, mask: LandWaterMask, biomeId: BiomeId): Promise<OpenMapResult | null> {
  if (!isTauri()) return null
  return loadNewMap(mapName, (template) => blankMapFromMask(template, mask, biomeId))
}

/** A new map made from the blank template by `build` (the picture's fills and cities, see map-from-image.ts); null in the web build. */
export async function createMapWith(mapName: string, build: (template: MapContainer) => MapContainer): Promise<OpenMapResult | null> {
  if (!isTauri()) return null
  return loadNewMap(mapName, build)
}
