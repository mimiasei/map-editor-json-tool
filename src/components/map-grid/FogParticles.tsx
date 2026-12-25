// The fog of the Map Grid drawn as drifting particles (lib/map-grid/fog-particles.ts), in the same coordinate space as the icons.

import { useEffect, useMemo, useRef } from 'react'
import { useMapGridActive } from '@/components/map-grid/MapGridActive'
import { buildSmokeSheets, drawFog, drawSmoke, drawSmokeCached, fogResolution, makeFogSprite, makeSmokeSprite, type FogTile } from '@/lib/map-grid/fog-particles'

interface Props {
  tiles: readonly FogTile[]
  smokeTiles: readonly FogTile[]
  /** Draw the smoke from pre-rendered loops (light) and not puff by puff. */
  cached: boolean
  sizeX: number
  sizeZ: number
  cellPx: number
}

/** About 30 frames a second is plenty for slow fog. */
const FRAME_MS = 33

export function FogParticles({ tiles, smokeTiles, cached, sizeX, sizeZ, cellPx }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const active = useMapGridActive()
  const res = fogResolution(sizeX, sizeZ)
  const sprite = useMemo(() => makeFogSprite(), [])
  const smokeSprite = useMemo(() => makeSmokeSprite(), [])
  const smokeSheets = useMemo(() => (cached ? buildSmokeSheets(smokeSprite, res) : null), [cached, smokeSprite, res])

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !active) return
    canvas.width = sizeX * res
    canvas.height = sizeZ * res
    // Someone who asked their system for less motion gets still fog.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      drawFog(ctx, sprite, tiles, 0, res)
      if (smokeSheets) drawSmokeCached(ctx, smokeSheets, smokeTiles, 0, res)
      else drawSmoke(ctx, smokeSprite, smokeTiles, 0, res)
      return
    }
    let frame = 0
    let last = 0
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop)
      if (now - last < FRAME_MS) return
      last = now
      drawFog(ctx, sprite, tiles, now / 1000, res)
      if (smokeSheets) drawSmokeCached(ctx, smokeSheets, smokeTiles, now / 1000, res)
      else drawSmoke(ctx, smokeSprite, smokeTiles, now / 1000, res)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [sizeX, sizeZ, res, sprite, smokeSprite, smokeSheets, tiles, smokeTiles, active])

  // Kept mounted with no fog so the canvas is there the moment the first fog tile scrolls in.
  return <canvas ref={canvasRef} className="absolute top-0 left-0 pointer-events-none" style={{ width: sizeX * cellPx, height: sizeZ * cellPx }} />
}
