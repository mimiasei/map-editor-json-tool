// The fireflies and fires of the Map Grid drawn as particles (lib/map-grid/firefly-particles.ts, fire-particles.ts).
// Unlike the fog, this canvas is the size of the viewport and sits outside the zoomed layer: each frame it draws the tiles with the current pan and
// zoom, so the small dots stay sharp at any zoom instead of being a map-sized bitmap stretched by CSS.

import { useEffect, useMemo, useRef } from 'react'
import { useMapGridActive } from '@/components/map-grid/MapGridActive'
import { buildFireSheets, drawFire, drawFireCached, type FireTile } from '@/lib/map-grid/fire-particles'
import type { LoopSheet } from '@/lib/map-grid/vfx-loop'
import { drawFireflies, FIREFLY_GLOWS, makeFireflySprite, type FireflyTile } from '@/lib/map-grid/firefly-particles'

interface Props {
  tiles: readonly FireflyTile[]
  fireTiles: readonly FireTile[]
  /** Draw the fire from pre-rendered loops (light) and not ember by ember. */
  cached: boolean
  /** The Map Grid's pan (screen px) and zoom. */
  transform: { x: number; y: number; scale: number }
  width: number
  height: number
  /** Pixels one tile takes at zoom 1. */
  cellPx: number
}

const FRAME_MS = 33

export function FireflyParticles({ tiles, fireTiles, cached, transform, width, height, cellPx }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const active = useMapGridActive()
  const sprites = useMemo(() => new Map(Object.values(FIREFLY_GLOWS).map((glow) => [glow, makeFireflySprite(glow)] as const)), [])
  // Read by the frame loop, so panning does not restart it.
  const transformRef = useRef(transform)
  transformRef.current = transform
  // The fire loops are drawn at a few fixed sizes and rebuilt only when the zoom crosses into another one.
  const sheetsRef = useRef<{ res: number; sheets: LoopSheet[] } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || width <= 0 || height <= 0 || !active) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let last = 0
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (now - last < FRAME_MS) return
      last = now
      const { x, y, scale } = transformRef.current
      const px = cellPx * scale * dpr
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      // Tile units from here on: one tile is `px` canvas pixels, and the map's corner is at the pan offset.
      ctx.setTransform(px, 0, 0, px, x * dpr, y * dpr)
      const time = still ? 0 : now / 1000
      drawFireflies(ctx, sprites, tiles, time, 1)
      if (cached) {
        const need = px <= 40 ? 32 : px <= 72 ? 64 : 96
        if (sheetsRef.current?.res !== need) sheetsRef.current = { res: need, sheets: buildFireSheets(need) }
        drawFireCached(ctx, sheetsRef.current.sheets, fireTiles, time, 1)
      } else drawFire(ctx, fireTiles, time, 1)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [width, height, cellPx, sprites, tiles, fireTiles, cached, active])

  return <canvas ref={canvasRef} className="absolute top-0 left-0 pointer-events-none" style={{ width, height }} />
}
