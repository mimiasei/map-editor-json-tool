// ─── Picture of a map for the recent-files list ──────────────────────────────
// The same one-pixel-per-tile terrain picture the Map Grid minimap draws (paintTerrainCanvas), scaled down to a small PNG and kept with the
// recent-file entry, so the start screen can show what each map looks like without opening it. Taken from the loaded map when it is opened
// or saved (captureRecentPreview); an entry from before pictures existed is filled in by reading its file (backfillRecentPreview).

import { paintTerrainCanvas } from '@/lib/map-grid/terrain-canvas'
import { extractMapContext } from '@/lib/map-extract'
import { parseMapFile } from '@/lib/map-parser'
import { readBinaryFile } from '@/lib/native-fs'
import { setRecentPreview } from '@/lib/recent-files'
import { useMapContextStore } from '@/store/useMapContextStore'
import type { MapContext } from '@/types/map-context'

/** Longest side of the stored picture, in pixels: enough for a 64 px thumbnail on a sharp screen. */
const MAX_PX = 128

/** A larger picture of the open map with a dot on every player city, for the "Map ready" panel of AI Map Setup. */
export function mapReadyPreview(ctx: MapContext): string | null {
  const cities = ctx.placedObjects.filter((o) => o.type === 0 && (o.sid === 'city-spawner' || o.sid === 'random-city')).map((o) => o.node)
  return drawPreview(ctx.sizeX, ctx.sizeZ, ctx.tilesMap, ctx.waterMap, 640, cities)
}

function drawPreview(sizeX: number, sizeZ: number, tilesMap: number[], waterMap: number[], maxPx = MAX_PX, cityNodes: number[] = []): string | null {
  if (sizeX <= 0 || sizeZ <= 0) return null
  const full = document.createElement('canvas')
  full.width = sizeX
  full.height = sizeZ
  const fullCtx = full.getContext('2d')
  if (!fullCtx) return null
  // Full colour: the default opacity mixes the ground with white, which made the picture look ghosted at this size.
  paintTerrainCanvas(fullCtx, sizeX, sizeZ, tilesMap, waterMap, 1)
  // The recent-files picture only shrinks; the panel's picture is scaled up to its width (a tile is a block of pixels, not smoothed).
  const fit = cityNodes.length > 0 ? maxPx / Math.max(sizeX, sizeZ) : Math.min(1, maxPx / Math.max(sizeX, sizeZ))
  const small = document.createElement('canvas')
  small.width = Math.max(1, Math.round(sizeX * fit))
  small.height = Math.max(1, Math.round(sizeZ * fit))
  const smallCtx = small.getContext('2d')
  if (!smallCtx) return null
  smallCtx.imageSmoothingEnabled = false
  smallCtx.drawImage(full, 0, 0, small.width, small.height)
  const radius = Math.max(4, small.width / 90)
  for (const node of cityNodes) {
    smallCtx.beginPath()
    smallCtx.arc(((node % sizeX) + 0.5) * fit, (sizeZ - 1 - Math.floor(node / sizeX) + 0.5) * fit, radius, 0, Math.PI * 2)
    smallCtx.fillStyle = '#ffffff'
    smallCtx.fill()
    smallCtx.lineWidth = Math.max(2, radius / 2)
    smallCtx.strokeStyle = '#1f2937'
    smallCtx.stroke()
  }
  return small.toDataURL('image/png')
}

/** From the map that is loaded now. A path that is not in the list is ignored. */
export function captureRecentPreview(path: string): void {
  try {
    const ctx = useMapContextStore.getState().context
    if (!ctx) return
    const thumb = drawPreview(ctx.sizeX, ctx.sizeZ, ctx.tilesMap, ctx.waterMap)
    if (thumb) setRecentPreview(path, { sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, thumb })
  } catch { /* the picture is a nicety: a canvas that cannot be made just leaves the entry without one */ }
}

/** From the file itself, without loading it as the open map. Returns false when the file could not be read. */
export async function backfillRecentPreview(path: string): Promise<boolean> {
  try {
    const buffer = await readBinaryFile(path)
    if (!buffer) return false
    const ctx = extractMapContext(await parseMapFile(buffer))
    const thumb = drawPreview(ctx.sizeX, ctx.sizeZ, ctx.tilesMap, ctx.waterMap)
    if (!thumb) return false
    setRecentPreview(path, { sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, thumb })
    return true
  } catch {
    return false
  }
}
