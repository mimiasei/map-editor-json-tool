// A prefab's picture: the ground layers as flat tile colours, with the objects drawn as the Map Grid draws them (their rendered
// images, or their icon where the game has no render), at the grid's 100 % zoom. 'fit' scales the whole picture down to a box;
// 'actual' keeps 100 % and lets the caller scroll.

import { useEffect, useMemo, useRef } from 'react'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useObjectRenderStore } from '@/store/useObjectRenderStore'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import { CatalogIcon } from '@/lib/catalog/thumbnails'
import { groupOf } from '@/lib/map-grid/tile-index'
import { GROUP_COLORS } from '@/lib/map-grid/group-colors'
import { resolveGridCellVisual, type GridCellVisual } from '@/lib/map-grid/cell-visual'
import { isFxSid } from '@/lib/map-grid/stack-order'
import { mirrorSpan } from '@/lib/map-grid/footprint'
import { drawPrefabPreview } from '@/lib/map-grid/prefab-preview'
import { FX_IMAGE_STYLE } from '@/lib/map-grid/fx-style'
import type { ObjectClipboard } from '@/lib/map-grid/clipboard'
import type { PlacedObject } from '@/types/map-context'
import { RenderedObject } from './RenderedObject'

/** The Map Grid's tile size at 100 % zoom (BASE_CELL_PX in MapGridDialog). */
const CELL = 32
/** Room around the tiles: renders are 3/4 views, so tall objects rise above their footprint and lean past its sides. */
const PAD_TOP = 4
const PAD_SIDE = 2
const PAD_BOTTOM = 1

interface Props {
  clip: ObjectClipboard
  /** 'fit' (default) scales the picture to fit the box, never above 100 %; 'actual' draws it at 100 % whatever the box. */
  zoom?: 'fit' | 'actual'
  /** The box the picture fits into, in CSS pixels. */
  box: number
  className?: string
}

export function PrefabPreview({ clip, box, zoom = 'fit', className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const catalog = useCatalogStore((s) => s.catalog)
  const renderIndex = useObjectRenderStore((s) => s.index) // redraw when a render job adds images

  // Which items are shown as a picture, and what picture.
  const visuals = useMemo(() => clip.items.map((item, i) => {
    const placed = { key: `${item.type}:${i}`, type: item.type, id: i, sid: item.sid, x: item.dx, z: item.dz, node: 0, rotation: item.rotation } as PlacedObject
    const visual = resolveGridCellVisual(placed, catalog)
    return visual.kind === 'render' || visual.kind === 'catalog' || visual.kind === 'catalogOverride' ? { placed, visual } : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [clip, catalog, renderIndex])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.width = clip.width * CELL
    canvas.height = clip.height * CELL
    ctx.imageSmoothingEnabled = false
    drawPrefabPreview(ctx, clip, CELL, (sid) => findMapObject(catalog, sid), (sid, type) => {
      if (type === 0 && !findMapObject(catalog, sid)) return null
      const group = groupOf({ type, sid } as PlacedObject, catalog)
      return group ? GROUP_COLORS[group] : null
    }, (i) => visuals[i] !== null)
  }, [clip, catalog, visuals])

  const width = (clip.width + 2 * PAD_SIDE) * CELL
  const height = (clip.height + PAD_TOP + PAD_BOTTOM) * CELL
  const scale = zoom === 'actual' ? 1 : Math.min(1, box / width, box / height)
  const left = (dx: number) => (dx + PAD_SIDE) * CELL
  const top = (dz: number) => (clip.height - 1 - dz + PAD_TOP) * CELL
  // Lower on screen paints later, like the grid's own order.
  const order = visuals.flatMap((v, i) => (v ? [i] : [])).sort((a, b) => top(clip.items[a].dz) - top(clip.items[b].dz) || clip.items[a].dx - clip.items[b].dx)

  const picture = (i: number, v: { placed: PlacedObject; visual: GridCellVisual }) => {
    const { placed, visual } = v
    const fx = isFxSid(placed.sid, catalog)
    const mirrored = placed.type === 0 && (placed.rotation ?? 0) >= 10
    const template = mirrored ? findMapObject(catalog, placed.sid) : undefined
    return (
      <div key={i} className="absolute flex items-center justify-center" style={{ left: left(placed.x), top: top(placed.z), width: CELL, height: CELL }}>
        {visual.kind === 'render' && (
          <RenderedObject render={visual.render} name={placed.sid} cell={CELL} fx={fx} mirrored={mirrored} mirrorCentreTiles={template?.nodes?.length ? mirrorSpan(template) / 2 - (template.pivotX ?? 0) : 0} shiftX={0} shiftY={0} />
        )}
        {visual.kind === 'catalog' && <CatalogIcon iconId={placed.sid} name={placed.sid} size={CELL} style={fx ? FX_IMAGE_STYLE : undefined} />}
        {visual.kind === 'catalogOverride' && <CatalogIcon iconId={visual.iconId} name={visual.name} size={CELL} />}
      </div>
    )
  }

  return (
    <div className={className} style={{ width: Math.round(width * scale), height: Math.round(height * scale), flexShrink: 0, overflow: 'hidden' }}>
      <div className="relative" style={{ width, height, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <canvas ref={ref} className="absolute" style={{ left: left(0), top: top(clip.height - 1), width: clip.width * CELL, height: clip.height * CELL, imageRendering: 'pixelated' }} />
        {order.map((i) => picture(i, visuals[i]!))}
      </div>
    </div>
  )
}
