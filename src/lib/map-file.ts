// ─── .map file orchestration ──────────────────────────────────────────────────
// Ties together: open dialog → binary parse → sidecar JSON check → load stores.
// This is the single entry point for "Open .map file".

import { openMapFile, checkFileExists, readTextFileAt, readBinaryFile, pickSavePath } from '@/lib/native-fs'
import { getMyMapsDir, myMapsPath } from '@/lib/game-dir'
import { recordRecentFile } from '@/lib/recent-files'
import { captureRecentPreview } from '@/lib/recent-preview'
import { parseMapFile } from '@/lib/map-parser'
import { extractMapContext, extractScenario } from '@/lib/map-extract'
import { importScenario } from '@/lib/import'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import { readMapContainer, gunzipBytes } from '@/lib/map-write'
import { logInfo, logWarn } from '@/lib/logger'
import { DEBUG } from '@/lib/debug'
import i18n from '@/lib/i18n'
import { mapHasWinCondition } from '@/lib/map-grid/win-condition-check'

export interface OpenMapResult {
  /** Display name, e.g. "my_map.map" */
  name: string
  /** Absolute path to the .map file (null in browser) */
  mapPath: string | null
  /** Absolute path to the sidecar .json (null when not discoverable, e.g. browser) */
  sidecarPath: string | null
  /** Whether the sidecar JSON was found and used */
  sidecarLoaded: boolean
  /** Whether Block 4 fallback was used (no sidecar) */
  block4Used: boolean
  /** Non-fatal warnings (sidecar parse issues, etc.) */
  warnings: string[]
}

/**
 * Derive the sidecar JSON path from the native .map path, preserving the
 * original path separator style so Tauri FS APIs receive a valid OS path.
 */
function sidecarPathFor(mapPath: string, mapName: string): string {
  const stem = mapName.replace(/\.map$/i, '')
  // Find the directory prefix from the raw (possibly backslash) path
  // by stripping the filename from the end.
  const nameEscaped = mapName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const dirMatch = mapPath.match(new RegExp(`^(.*[/\\\\])${nameEscaped}$`))
  const dir = dirMatch ? dirMatch[1] : ''
  return dir ? `${dir}${stem}.json` : `${stem}.json`
}

/**
 * Show an open dialog for .map files, parse the binary, load the sidecar JSON
 * (or fall back to Block 4), and populate both the scenario store and the map
 * context store. Returns null if the user cancels.
 */
export async function openAndLoadMapFile(): Promise<OpenMapResult | null> {
  const file = await openMapFile()
  if (!file) return null
  const result = await loadParsedMapFile(file.name, file.path || null, file.buffer)
  if (file.path) { recordRecentFile(file.path, 'map'); captureRecentPreview(file.path) }
  return result
}

/** Opens a .map whose path is already known (File > Open Recent). Throws when the file can no longer be read. */
export async function openMapFromPath(path: string): Promise<OpenMapResult> {
  const buffer = await readBinaryFile(path)
  if (!buffer) throw new Error(`Could not read ${path}. It may have been moved or deleted.`)
  const name = path.replace(/\\/g, '/').split('/').pop() ?? path
  const result = await loadParsedMapFile(name, path, buffer)
  recordRecentFile(path, 'map')
  captureRecentPreview(path)
  return result
}

/**
 * Parse an already-in-memory .map file's bytes, load the sidecar JSON (or
 * fall back to Block 4), and populate both the scenario store and the map
 * context store — the shared tail end of `openAndLoadMapFile()`, factored
 * out so a freshly-created map (written to disk, never opened via a picker)
 * can be loaded through the exact same path. For a brand-new map there's no
 * sidecar yet and Block 4 is a blank shell, so this naturally produces an
 * empty scenario with zero special-casing.
 */
export async function loadParsedMapFile(name: string, mapPath: string | null, buffer: ArrayBuffer): Promise<OpenMapResult> {
  const warnings: string[] = []

  // ── Parse binary ────────────────────────────────────────────────────────────
  const raw = await parseMapFile(buffer)
  logInfo(`Parsed .map: ${name}`)

  // Full reset before loading anything new — every field this touches gets
  // explicitly overwritten again below (setScenario/setCurrentFile/
  // setMapFile/setMapName), so this is safe to call unconditionally. Without
  // it, `dialogs`/`localization`/`customHeroes`/`customMapObjects`/
  // `customArtifacts`/`customBuffs` (the only fields NOT explicitly
  // overwritten below — they're populated via merge-only setters) would
  // still hold the PREVIOUS map's data, silently merged with the new map's
  // own subset instead of replaced (confirmed real: this is the shared load
  // path for New Map, Import H3 Map, and Open Map alike). Must run before
  // `setContext()` below, since this also clears `useMapContextStore`.
  useScenarioStore.getState().resetScenario()

  // ── In-memory document (issue #195 follow-up) ────────────────────────────
  // A second, independent parse of the same bytes via map-write.ts's own
  // reader — deliberately duplicated rather than shared with parseMapFile
  // above, matching this codebase's existing "neither parser is safe to
  // build the other on" convention (see map-write.ts's header comment).
  // Every Map Grid edit applies to this container directly from now on;
  // nothing touches disk until an explicit Save.
  useMapDocumentStore.getState().loadContainer(readMapContainer(await gunzipBytes(new Uint8Array(buffer))))
  if (DEBUG.mapLoading) {
    console.log('[map-file] raw blocks:', {
      block1Keys: Object.keys(raw.block1),
      block2Keys: Object.keys(raw.block2),
      block3Keys: Object.keys(raw.block3),
      block4Keys: Object.keys(raw.block4),
      block4: raw.block4,
    })
  }

  // ── Map context (always from .map binary) ────────────────────────────────────
  const context = extractMapContext(raw)
  if (DEBUG.mapLoading) {
    console.log('[map-file] extractMapContext result:', {
      mapName: context.mapName,
      entityCount: context.entities.length,
      entities: context.entities,
      objectSidsCount: context.objectSids.length,
      spawnsCount: context.spawns.length,
    })
  }
  useMapContextStore.getState().setContext(context)

  // ── Sidecar path — derived from native OS path, not forward-slash-normalized ─
  // Using the raw path preserves backslashes on Windows so Tauri FS calls work.
  const sidecarPath = mapPath ? sidecarPathFor(mapPath, name) : null

  let sidecarLoaded = false
  let block4Used = false
  let scenario = extractScenario(raw)   // default: Block 4
  let mapName = context.mapName
  let importedMapName = ''
  // Editor-only metadata from the sidecar. Without carrying these through, opening
  // a .map would silently drop every dialog and localization token the project has.
  let importedDialogs: Record<string, import('@/types/dialog').DialogFlow> = {}
  let importedLocalization: Record<string, string> = {}
  let importedTranslations: import('@/lib/languages').TranslationMap = {}
  let importedCustomHeroes: Record<string, import('@/types/hero').CustomHeroDefinition> = {}
  let importedCustomMapObjects: Record<string, import('@/types/custom-map-object').CustomMapObjectDefinition> = {}
  // Also never restored from the sidecar before this fix (issue #165 audit) —
  // opening a .map+sidecar silently dropped any custom artifacts/buffs it had,
  // unlike the "Open JSON" and "Load template" paths which already handled them.
  let importedCustomArtifacts: Record<string, import('@/types/custom-artifact').CustomArtifactDefinition> = {}
  let importedCustomBuffs: Record<string, import('@/types/custom-buff').CustomBuffDefinition> = {}

  // ── Try sidecar (Tauri only — needs file system access) ──────────────────────
  if (sidecarPath && (await checkFileExists(sidecarPath))) {
    const text = await readTextFileAt(sidecarPath)
    if (text) {
      const {
        scenario: imported,
        errors,
        warnings: iw,
        mapName: mn,
        dialogs: dl,
        localization: loc,
        translations: tr,
        customHeroes: ch,
        customMapObjects: cmo,
        customArtifacts: ca,
        customBuffs: cb,
      } = importScenario(text)
      if (imported) {
        scenario = imported
        importedMapName = mn
        importedDialogs = dl
        importedLocalization = loc
        importedTranslations = tr
        importedCustomHeroes = ch
        importedCustomMapObjects = cmo
        importedCustomArtifacts = ca
        importedCustomBuffs = cb
        sidecarLoaded = true
        logInfo(`Loaded sidecar: ${sidecarPath}`)
      } else {
        warnings.push(...errors.map((e) => `Sidecar parse error: ${e}`))
        // fall through to Block 4
      }
      if (iw.length > 0) warnings.push(...iw.map((w) => `Sidecar warning: ${w}`))
    }
  }

  if (!sidecarLoaded) {
    block4Used = true
    logWarn(`No sidecar found for ${name}, using Block 4 scripting data`)
  }

  if (DEBUG.mapLoading) {
    console.log('[map-file] scenario loaded:', {
      sidecarLoaded,
      block4Used,
      countersCount: scenario.counters?.length ?? 0,
      interruptionsCount: scenario.interruptions?.length ?? 0,
      questsCount: scenario.quests?.length ?? 0,
    })
  }

  // Use _mapName from sidecar if present, else Block 2 mapName
  if (importedMapName) mapName = importedMapName

  // ── Load scenario store ──────────────────────────────────────────────────────
  // currentFileName = the .map filename so the toolbar shows the correct name.
  // currentFilePath = sidecarPath so Ctrl+S knows where to write.
  const store = useScenarioStore.getState()
  store.setScenario(scenario)
  store.setCurrentFile(sidecarPath ?? null, name)
  store.setMapFile(mapPath ?? '', sidecarPath ?? '')
  store.setMapName(mapName)
  for (const [id, flow] of Object.entries(importedDialogs)) store.setDialogFlow(id, flow)
  if (Object.keys(importedLocalization).length > 0) {
    store.setLocalizationBatch(importedLocalization)
  }
  store.setTranslations(importedTranslations)
  for (const [heroSid, def] of Object.entries(importedCustomHeroes)) store.setCustomHero(heroSid, def)
  for (const [id, def] of Object.entries(importedCustomMapObjects)) store.setCustomMapObject(id, def)
  for (const [id, def] of Object.entries(importedCustomArtifacts)) store.setCustomArtifact(id, def)
  for (const [id, def] of Object.entries(importedCustomBuffs)) store.setCustomBuff(id, def)
  // setScenario() cleared the dirty flag; the hydration above must not resurrect it.
  store.markClean()

  return {
    name,
    mapPath,
    sidecarPath,
    sidecarLoaded,
    block4Used,
    warnings,
  }
}

/**
 * Persist the in-memory .map document to disk, prompting for a save
 * location first if none is known yet — a brand-new map created via "New
 * Map" starts with no path at all (see create-map.ts), so its first real
 * Save must behave exactly like Save As. No-op (returns true — nothing to
 * do isn't a cancellation) if there's no unsaved .map document
 * (`commitMapIfDirty`'s old plain-no-op-when-no-path behavior is what this
 * replaces at both live Save/Save As call sites). On success, updates
 * useScenarioStore's mapFilePath/sidecarPath so later saves go straight to
 * disk without prompting again.
 *
 * Pass `forceNewPath: true` for a genuine Save As — unlike plain Save,
 * which should only prompt the very first time a path is unknown, Save As
 * must always show the location prompt even when a path is already known
 * (a regression introduced when this function started backing both: it
 * only ever checked `mapIsDirty` before, so a map beyond its first save
 * silently overwrote the existing path with no dialog at all — see the
 * map-identity-hash fix's plan file for the full report). Gates on the
 * loaded container rather than `mapIsDirty` in that mode, since a
 * just-opened-but-unedited map still has something worth saving a copy of.
 *
 * Returns `'cancelled'` when a save-location prompt this call needed was
 * dismissed — callers (AppShell.handleSave / Toolbar.handleExport) must
 * check for this and abort their own Save/Save As entirely rather than
 * falling through to their scenario-JSON-saving logic, which would
 * otherwise pop a SECOND, unrelated save dialog for the JSON sidecar right
 * after the user just said "not now" to the first one. The .map write
 * itself always succeeds — a save-time validation problem only pops a
 * post-save warning dialog (`useMapDocumentStore`'s `mapValidationIssues`
 * is already set for the app-shell-level dialog to show by the time this
 * resolves), it never blocks the save.
 */
export async function commitMapWithPathPrompt(options?: { forceNewPath?: boolean }): Promise<'saved' | 'cancelled'> {
  const forceNewPath = options?.forceNewPath ?? false
  const { mapIsDirty, container } = useMapDocumentStore.getState()
  if (forceNewPath ? !container : !mapIsDirty) return 'saved'
  const scenarioState = useScenarioStore.getState()
  let mapPath = scenarioState.mapFilePath
  if (!mapPath || forceNewPath) {
    const suggested = scenarioState.mapName || 'New Map'
    const fileName = suggested.endsWith('.map') ? suggested : `${suggested}.map`
    const myMaps = await getMyMapsDir()
    mapPath = await pickSavePath(myMaps ? myMapsPath(myMaps, fileName) : fileName,{ name: i18n.t('shared.fileFilters.mapFile'), extensions: ['map'] }, i18n.t('shared.fileDialogs.saveMap'))
    if (!mapPath) return 'cancelled' // user cancelled — leave the in-memory edits dirty
  }
  // A map saved under a new file name is a new map to the game; the old hash would make it collide with the file it was copied from.
  if (mapPath !== scenarioState.mapFilePath) useMapDocumentStore.getState().assignFreshHash()
  await useMapDocumentStore.getState().commitToDisk(mapPath, scenarioState.scenario)
  // A map nobody can win is a status report on save (not a block): the Check map window opens on it, once per loaded map.
  const saved = useMapDocumentStore.getState().container
  if (saved && !mapHasWinCondition(saved.chunks[0], saved.chunks[1], scenarioState.scenario)) useMapDocumentStore.getState().noteMissingWinCondition()
  captureRecentPreview(mapPath)
  if (mapPath !== scenarioState.mapFilePath) {
    const name = mapPath.replace(/\\/g, '/').split('/').pop() ?? mapPath
    const sidecarPath = sidecarPathFor(mapPath, name)
    scenarioState.setMapFile(mapPath, sidecarPath)
    // The header and toolbar show the saved .map name, not the "New Map.map" it was created as.
    scenarioState.setCurrentFile(sidecarPath, name)
  }
  return 'saved'
}

/** Exposed for tests / consumers that need the sidecar path without opening a dialog. */
export { sidecarPathFor }
