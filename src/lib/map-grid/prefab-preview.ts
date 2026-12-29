// ─── Prefab library: a small picture of a saved copy ───────────────────────────────────────────────────────────────────────────────────────────
// Drawn from the clip alone (no map needed): the layers it carries (terrain, water, elevation, roads, rivers) as flat tile colours, and each object's
// footprint in its group colour, the way the Map Grid's overview swatches do. Objects whose sid the loaded game data lacks are one grey tile.

import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import type { ObjectClipboard, TemplateLookup } from '@/lib/map-grid/clipboard'
import { RIVER_BASE_COLOR, ROAD_BASE_COLORS, terrainFillColor, waterOverlayColor } from '@/lib/map-grid/terrain-colors'

export type PrefabLayerKey = 'objects' | 'ground' | 'terrain' | 'roads' | 'rivers' | 'zones'

/** The layers a clip carries, for the badges on a library card. */
export function prefabLayerKeys(clip: ObjectClipboard): PrefabLayerKey[] {
  const keys: PrefabLayerKey[] = []
  const g = clip.ground ?? []
  if (clip.items.length > 0) keys.push('objects')
  if (g.some((t) => t.water !== undefined || t.level !== undefined)) keys.push('ground')
  if (g.some((t) => t.biome !== undefined)) keys.push('terrain')
  if (g.some((t) => t.road !== undefined)) keys.push('roads')
  if (g.some((t) => t.river !== undefined)) keys.push('rivers')
  if (g.some((t) => t.zone !== undefined)) keys.push('zones')
  return keys
}

const UNKNOWN_OBJECT = '#6b6b6b'

/** Draws the clip at `px` canvas pixels a tile; the canvas must be width*px by height*px. North (higher z) is up, like the grid. */
export function drawPrefabPreview(
  ctx: CanvasRenderingContext2D,
  clip: ObjectClipboard,
  px: number,
  lookup: TemplateLookup,
  colorOf: (sid: string, type: 0 | 2) => string | null,
  /** Items the caller lays over the canvas as real pictures: no footprint colour for them. */
  pictured: (index: number) => boolean = () => false,
): void {
  const top = (dz: number) => (clip.height - 1 - dz) * px
  // No backdrop fill: tiles the clip does not paint stay transparent, so the surface behind (the preview pane, a card) shows through.
  const inset = Math.max(1, Math.round(px * 0.25))
  for (const g of clip.ground ?? []) {
    const x = g.dx * px
    const y = top(g.dz)
    if (g.biome !== undefined && g.biome > 0) { ctx.fillStyle = terrainFillColor(g.biome, undefined, 0.5); ctx.fillRect(x, y, px, px) }
    if (g.water) { ctx.fillStyle = waterOverlayColor(g.water, 0.85); ctx.fillRect(x, y, px, px) }
    if (g.level) { ctx.fillStyle = g.level > 0 ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y, px, px) }
    if (g.road) { ctx.fillStyle = ROAD_BASE_COLORS[g.road] ?? ROAD_BASE_COLORS[1]; ctx.fillRect(x + inset, y + inset, px - 2 * inset, px - 2 * inset) }
    if (g.river) { ctx.fillStyle = g.river === 2 ? '#ffffff' : RIVER_BASE_COLOR; ctx.fillRect(x + inset, y + inset, px - 2 * inset, px - 2 * inset) }
  }
  for (const [index, item] of clip.items.entries()) {
    if (pictured(index)) continue
    const color = colorOf(item.sid, item.type)
    ctx.fillStyle = color ?? UNKNOWN_OBJECT
    // Only the blocking and entrance cells of the footprint: the open part of a big object is ground you can walk on.
    const cells = color ? computeFootprintTiles(item.type === 0 ? lookup(item.sid) : undefined, item.dx, item.dz, item.rotation).filter((c) => c.value !== 0) : [{ x: item.dx, z: item.dz }]
    for (const c of cells) {
      if (c.x < 0 || c.x >= clip.width || c.z < 0 || c.z >= clip.height) continue
      ctx.fillRect(c.x * px, top(c.z), px, px)
    }
  }
}

export type PrefabFilter = 'all' | 'terrain' | 'roads' | 'rivers' | 'objects'
export type PrefabSort = 'newest' | 'name' | 'size'

/** Whether a clip belongs under a library filter chip: "objects" means it carries no terrain, road, river or zone layer. */
export function matchesPrefabFilter(clip: ObjectClipboard, filter: PrefabFilter): boolean {
  if (filter === 'all') return true
  const keys = prefabLayerKeys(clip)
  if (filter === 'objects') return !keys.some((k) => k === 'terrain' || k === 'roads' || k === 'rivers' || k === 'zones')
  return keys.includes(filter)
}
