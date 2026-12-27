// ─── Road tidy on a map: which road tiles must stay, which bare tiles a road may take ───
// road-tidy.ts is pure; this reads the open map for it. Road tiles beside an object's entrance, under an object or a bridge stay (they are what the road is for).

import type { GameCatalog } from '@/lib/catalog/types'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import type { MapContext } from '@/types/map-context'
import { computeFootprintTiles, entranceGroups } from './footprint'
import { buildBlockedTileSet } from './passability'
import { groupOf } from './tile-index'
import { tidyRoads, type RoadTidyResult } from './road-tidy'

export function tidyRoadsOnMap(ctx: MapContext, catalog: GameCatalog, mask: Uint8Array | null, maxHole?: number): RoadTidyResult {
  const { sizeX, sizeZ } = ctx
  const solid = buildBlockedTileSet(ctx, catalog)
  const keep = new Set<number>()
  // Tiles where only scenery stands (trees, rocks): a lattice painted round them is still a lattice. A tile under anything else (a building, a pickup) is a real feature and its hole stays.
  const scenery = new Set<number>()
  const other = new Set<number>()
  for (const o of ctx.placedObjects) {
    if (o.type !== 0) continue
    const cells = computeFootprintTiles(findMapObject(catalog, o.sid), o.x, o.z)
    for (const c of cells) {
      if (c.x < 0 || c.z < 0 || c.x >= sizeX || c.z >= sizeZ) continue
      // Under any object (a bridge over a river, a dwelling's own tiles) the road is not touched.
      keep.add(c.z * sizeX + c.x)
      ;(groupOf(o, catalog) === 'decorations' ? scenery : other).add(c.z * sizeX + c.x)
    }
    for (const g of entranceGroups(cells, sizeX, sizeZ)) for (const n of g.protectedNodes) keep.add(n)
  }
  const fillable = (n: number): boolean => !solid.has(n) && !ctx.waterMap[n] && !ctx.riverNodes.has(n)
  const standIn = (n: number): boolean => scenery.has(n) && !other.has(n) && !ctx.waterMap[n] && !ctx.riverNodes.has(n)
  return tidyRoads({ roadsMap: ctx.roadsMap, sizeX, sizeZ, mask, keep, fillable, standIn, maxHole })
}
