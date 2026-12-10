// ─── Picture of a map for the recent-files list ──────────────────────────────
// The same one-pixel-per-tile terrain picture the Map Grid minimap draws (paintTerrainCanvas), scaled down to a small PNG and kept with the
// recent-file entry, so the start screen can show what each map looks like without opening it. Taken from the loaded map when it is opened
// or saved; a map that is not in the list (a new, unsaved one) is ignored.

import { paintTerrainCanvas } from '@/lib/map-grid/terrain-canvas'
import { setRecentPreview } from '@/lib/recent-files'
import { useMapContextStore } from '@/store/useMapContextStore'

/** Longest side of the stored picture, in pixels: enough for a 64 px thumbnail on a sharp screen. */
const MAX_PX = 128

export function captureRecentPreview(path: string): void {
  try {
    const ctx = useMapContextStore.getState().context
    if (!ctx || ctx.sizeX <= 0 || ctx.sizeZ <= 0) return
    const full = document.createElement('canvas')
    full.width = ctx.sizeX
    full.height = ctx.sizeZ
    const fullCtx = full.getContext('2d')
    if (!fullCtx) return
    paintTerrainCanvas(fullCtx, ctx.sizeX, ctx.sizeZ, ctx.tilesMap, ctx.waterMap)
    const fit = Math.min(1, MAX_PX / Math.max(ctx.sizeX, ctx.sizeZ))
    const small = document.createElement('canvas')
    small.width = Math.max(1, Math.round(ctx.sizeX * fit))
    small.height = Math.max(1, Math.round(ctx.sizeZ * fit))
    const smallCtx = small.getContext('2d')
    if (!smallCtx) return
    smallCtx.imageSmoothingEnabled = false
    smallCtx.drawImage(full, 0, 0, small.width, small.height)
    setRecentPreview(path, { sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, thumb: small.toDataURL('image/png') })
  } catch { /* the picture is a nicety: a canvas that cannot be made just leaves the entry without one */ }
}
