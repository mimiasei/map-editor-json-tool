// ─── Map Grid — minimap ───────────────────────────────────────────────────────
// A small picture of the whole map in a corner of the map view, with a rectangle for the part the main view shows. Click or drag on the
// picture to move the main view there (the view keeps its zoom). The rectangle moves over a still picture, as in image editors' navigators.
//
// The picture has its own canvas, 1 px per tile, drawn with paintTerrainCanvas at full fill: the main overview canvas draws its terrain
// fill transparent while ground textures are on (TERRAIN_TEXTURE_STRENGTH = 1), so copying it would show no terrain. Row = sizeZ - 1 - z, as
// on every grid canvas, which is also the world Y order, so a point on the picture maps to the world without another flip.
// Panel dragging is useDraggableOffset (shared with ToolToaster); only the title bar drags, so every click on the picture navigates.

import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Cancel, Settings } from '@/components/ui/icons'
import { useDraggableOffset } from '@/hooks/useDraggableOffset'
import { paintTerrainCanvas } from '@/lib/map-grid/terrain-canvas'
import { RIVER_BASE_COLOR, ROAD_BASE_COLORS } from '@/lib/map-grid/terrain-colors'

/** Longest side of the picture, in screen pixels. */
const MAX_SIZE_PX = 200
const REDRAW_DELAY_MS = 200
const STORAGE_KEY = 'oe-minimap-offset'

interface Props {
  sizeX: number
  sizeZ: number
  tilesMap: number[]
  waterMap: number[]
  terrainOpacity: number
  /** Swatch colour of each occupied tile (node -> colour). */
  swatches: Map<number, string>
  /** Player starts, drawn as the player's number so a player's town is one click away. owner is the player slot (1..N), -1 when unknown. */
  starts: { x: number; z: number; owner: number }[]
  /** Road id per tile (0 none, 1 dirt, 2 stone) and the river tiles; drawn as one-tile lines when showRoads is on. */
  roadsMap: number[]
  riverNodes: Map<number, unknown>
  opacity: number
  showRoads: boolean
  onOpacityChange: (opacity: number) => void
  onShowRoadsChange: (show: boolean) => void
  transform: { x: number; y: number; scale: number }
  containerSize: { width: number; height: number }
  /** World pixels of one tile at scale 1 (BASE_CELL_PX of the grid). */
  cellPx: number
  /** The row/column numbers occupy the top and left edge strips; the minimap starts inside them. */
  gridNumbers: boolean
  onCenterWorld: (worldX: number, worldY: number) => void
  onClose: () => void
}

export default function MapGridMinimap({ sizeX, sizeZ, tilesMap, waterMap, terrainOpacity, swatches, starts, roadsMap, riverNodes, opacity, showRoads, onOpacityChange, onShowRoadsChange, transform, containerSize, cellPx, gridNumbers, onCenterWorld, onClose }: Props) {
  const { t } = useTranslation()
  const { ref, offset, handleProps } = useDraggableOffset(STORAGE_KEY, 'top-left', t('mapGrid.minimap.moveTitle'))
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const dragging = useRef(false)
  const pending = useRef<{ x: number; y: number } | null>(null)
  const frame = useRef(0)

  const fit = Math.min(MAX_SIZE_PX / sizeX, MAX_SIZE_PX / sizeZ)
  const width = Math.max(1, Math.round(sizeX * fit))
  const height = Math.max(1, Math.round(sizeZ * fit))
  /** Picture pixels per world pixel. */
  const k = width / (sizeX * cellPx)

  // Debounced: a paint stroke changes these arrays on every commit, and a full redraw of a 256x256 map is not free.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const canvas = canvasRef.current
      const ctx = canvas?.getContext('2d')
      if (!canvas || !ctx) return
      canvas.width = sizeX
      canvas.height = sizeZ
      paintTerrainCanvas(ctx, sizeX, sizeZ, tilesMap, waterMap, terrainOpacity, undefined, 1)
      // Roads and rivers go under the object swatches, one tile wide: at this scale a real road (a third of a tile) would not show at all.
      if (showRoads) {
        if (roadsMap.length === sizeX * sizeZ) {
          for (let node = 0; node < roadsMap.length; node++) {
            const id = roadsMap[node]
            if (!id) continue
            ctx.fillStyle = ROAD_BASE_COLORS[id] ?? ROAD_BASE_COLORS[1]
            ctx.fillRect(node % sizeX, sizeZ - 1 - Math.floor(node / sizeX), 1, 1)
          }
        }
        ctx.fillStyle = RIVER_BASE_COLOR
        for (const node of riverNodes.keys()) ctx.fillRect(node % sizeX, sizeZ - 1 - Math.floor(node / sizeX), 1, 1)
      }
      for (const [node, colour] of swatches) {
        ctx.fillStyle = colour
        ctx.fillRect(node % sizeX, sizeZ - 1 - Math.floor(node / sizeX), 1, 1)
      }
    }, REDRAW_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [sizeX, sizeZ, tilesMap, waterMap, terrainOpacity, swatches, showRoads, roadsMap, riverNodes])

  // The part of the map the main view shows, in picture pixels and clipped to the picture.
  const view = useMemo(() => {
    const left = Math.max(0, (-transform.x / transform.scale) * k)
    const top = Math.max(0, (-transform.y / transform.scale) * k)
    const right = Math.min(width, ((containerSize.width - transform.x) / transform.scale) * k)
    const bottom = Math.min(height, ((containerSize.height - transform.y) / transform.scale) * k)
    return { left, top, width: Math.max(2, right - left), height: Math.max(2, bottom - top) }
  }, [transform, containerSize, k, width, height])

  const navigate = (clientX: number, clientY: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const px = Math.min(width, Math.max(0, clientX - r.left))
    const py = Math.min(height, Math.max(0, clientY - r.top))
    onCenterWorld(px / k, py / k)
  }
  const schedule = (clientX: number, clientY: number, el: HTMLElement) => {
    pending.current = { x: clientX, y: clientY }
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const p = pending.current
      if (p) navigate(p.x, p.y, el)
    })
  }
  useEffect(() => () => { if (frame.current) cancelAnimationFrame(frame.current) }, [])

  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()

  return (
    <div
      ref={ref}
      className="absolute z-[1000] rounded-lg bg-popover/95 p-1.5 text-xs shadow-lg ring-1 ring-border"
      style={{ left: gridNumbers ? 32 : 8, top: gridNumbers ? 24 : 8, opacity, transform: `translate(${offset.dx}px, ${offset.dy}px)` }}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onWheel={stop}
      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }}
      data-nodrag
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex-1 cursor-grab touch-none select-none active:cursor-grabbing" {...handleProps}>
          <span className="text-xs font-semibold">{t('mapGrid.minimap.title')}</span>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="h-5 w-5" title={t('mapGrid.minimap.settings')}>
              <Settings className="h-3 w-3" />
            </Button>
          </PopoverTrigger>
          {/* Above the minimap and the tool toaster (z-[1000]); data-nodrag keeps clicks from reaching the grid. */}
          <PopoverContent align="start" className="z-[1100] w-56 space-y-3" data-nodrag>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs">{t('mapGrid.minimap.opacity')}</Label>
                <span className="tabular-nums text-xs text-muted-foreground">{Math.round(opacity * 100)}%</span>
              </div>
              <Slider min={0.3} max={1} step={0.05} value={[opacity]} onValueChange={([v]) => onOpacityChange(Math.round(v * 100) / 100)} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="minimap-roads" className="cursor-pointer text-xs">{t('mapGrid.minimap.roadsRivers')}</Label>
              <Switch id="minimap-roads" checked={showRoads} onCheckedChange={onShowRoadsChange} />
            </div>
          </PopoverContent>
        </Popover>
        <Button variant="ghost" size="icon" className="h-5 w-5" title={t('mapGrid.minimap.hide')} onClick={onClose}>
          <Cancel className="h-3 w-3" />
        </Button>
      </div>
      <div
        className="relative cursor-crosshair touch-none overflow-hidden rounded-sm"
        style={{ width, height }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          dragging.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          navigate(e.clientX, e.clientY, e.currentTarget)
        }}
        onPointerMove={(e) => { if (dragging.current) schedule(e.clientX, e.clientY, e.currentTarget) }}
        onPointerUp={(e) => {
          dragging.current = false
          if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        }}
        onPointerCancel={() => { dragging.current = false }}
      >
        <canvas ref={canvasRef} className="block" style={{ width, height, imageRendering: 'pixelated' }} />
        <svg className="pointer-events-none absolute inset-0" width={width} height={height}>
          {starts.map((s, i) => {
            const cx = ((s.x + 0.5) / sizeX) * width
            const cy = ((sizeZ - 1 - s.z + 0.5) / sizeZ) * height
            return (
              <g key={i}>
                {/* A white number with a thin dark outline for legibility on light terrain, no background; a start without a slot is a dot. */}
                {s.owner > 0
                  ? <text x={cx} y={cy} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700} fill="#fff" stroke="#000" strokeWidth={2.5} paintOrder="stroke">{s.owner}</text>
                  : <circle cx={cx} cy={cy} r={3} fill="#fff" stroke="#000" strokeWidth={1} />}
              </g>
            )
          })}
          <rect x={view.left} y={view.top} width={view.width} height={view.height} fill="rgba(251, 191, 36, 0.15)" stroke="#fbbf24" strokeWidth={1.5} />
        </svg>
      </div>
    </div>
  )
}
