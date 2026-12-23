// The fireflies and fires of the Map Grid drawn as particles (lib/map-grid/firefly-particles.ts, fire-particles.ts), in the same coordinate space as the icons.

import { useEffect, useMemo, useRef } from 'react'
import { drawFire, makeFireSprites, type FireTile } from '@/lib/map-grid/fire-particles'
import { drawFireflies, FIREFLY_GLOWS, fireflyResolution, makeFireflySprite, type FireflyTile } from '@/lib/map-grid/firefly-particles'

interface Props {
  tiles: readonly FireflyTile[]
  fireTiles: readonly FireTile[]
  sizeX: number
  sizeZ: number
  cellPx: number
}

const FRAME_MS = 33

export function FireflyParticles({ tiles, fireTiles, sizeX, sizeZ, cellPx }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const res = fireflyResolution(sizeX, sizeZ)
  const sprites = useMemo(() => new Map(Object.values(FIREFLY_GLOWS).map((glow) => [glow, makeFireflySprite(glow)] as const)), [])
  const fireSprites = useMemo(() => makeFireSprites(), [])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = sizeX * res
    canvas.height = sizeZ * res
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawFireflies(ctx, sprites, tiles, 0, res)
      drawFire(ctx, fireSprites, fireTiles, 0, res)
      return
    }
    let frame = 0
    let last = 0
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (now - last < FRAME_MS) return
      last = now
      drawFireflies(ctx, sprites, tiles, now / 1000, res)
      drawFire(ctx, fireSprites, fireTiles, now / 1000, res)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [sizeX, sizeZ, res, sprites, fireSprites, tiles, fireTiles])

  return <canvas ref={canvasRef} className="absolute top-0 left-0 pointer-events-none" style={{ width: sizeX * cellPx, height: sizeZ * cellPx }} />
}
