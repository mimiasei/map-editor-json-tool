// A prefab's picture (lib/map-grid/prefab-preview.ts), sized to fit a box.

import { useEffect, useRef } from 'react'
import { useCatalogStore } from '@/store/useCatalogStore'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import { groupOf } from '@/lib/map-grid/tile-index'
import { GROUP_COLORS } from '@/lib/map-grid/group-colors'
import { drawPrefabPreview } from '@/lib/map-grid/prefab-preview'
import type { ObjectClipboard } from '@/lib/map-grid/clipboard'
import type { PlacedObject } from '@/types/map-context'

interface Props {
  clip: ObjectClipboard
  /** The box the picture fits into, in CSS pixels. */
  box: number
  className?: string
}

export function PrefabPreview({ clip, box, className }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const catalog = useCatalogStore((s) => s.catalog)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const px = Math.max(1, Math.min(32, Math.floor(box / Math.max(clip.width, clip.height))))
    canvas.width = clip.width * px
    canvas.height = clip.height * px
    ctx.imageSmoothingEnabled = false
    drawPrefabPreview(ctx, clip, px, (sid) => findMapObject(catalog, sid), (sid, type) => {
      if (type === 0 && !findMapObject(catalog, sid)) return null
      const group = groupOf({ type, sid } as PlacedObject, catalog)
      return group ? GROUP_COLORS[group] : null
    })
  }, [clip, box, catalog])
  // One tile is at least a pixel; a small prefab is drawn big and a large one is scaled down by the browser.
  const scale = Math.min(box / Math.max(clip.width, clip.height), 32)
  return <canvas ref={ref} className={className} style={{ width: Math.round(clip.width * scale), height: Math.round(clip.height * scale), imageRendering: 'pixelated' }} />
}
