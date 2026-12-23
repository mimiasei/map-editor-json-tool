// The fireflies and fires of the Map Grid drawn as particles (lib/map-grid/firefly-particles.ts, fire-particles.ts).
// Unlike the fog, this canvas is the size of the viewport and sits outside the zoomed layer: each frame it draws the tiles with the current pan and
// zoom, so the small dots stay sharp at any zoom instead of being a map-sized bitmap stretched by CSS.

import { useEffect, useMemo, useRef } from 'react'
import { drawFire, type FireTile } from '@/lib/map-grid/fire-particles'
import { drawFireflies, FIREFLY_GLOWS, makeFireflySprite, type FireflyTile } from '@/lib/map-grid/firefly-particles'

interface Props {
  tiles: readonly FireflyTile[]
  fireTiles: readonly FireTile[]
  /** The Map Grid's pan (screen px) and zoom. */
  transform: { x: number; y: number; scale: number }
  width: number
  height: number
  /** Pixels one tile takes at zoom 1. */
  cellPx: number
}

const FRAME_MS = 33

export function FireflyParticles({ tiles, fireTiles, transform, width, height, cellPx }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sprites = useMemo(() => new Map(Object.values(FIREFLY_GLOWS).map((glow) => [glow, makeFireflySprite(glow)] as const)), [])
  // Read by the frame loop, so panning does not restart it.
  const transformRef = useRef(transform)
  transformRef.current = transform

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || width <= 0 || height <= 0) return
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
      drawFire(ctx, fireTiles, time, 1)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [width, height, cellPx, sprites, tiles, fireTiles])

  return <canvas ref={canvasRef} className="absolute top-0 left-0 pointer-events-none" style={{ width, height }} />
}
