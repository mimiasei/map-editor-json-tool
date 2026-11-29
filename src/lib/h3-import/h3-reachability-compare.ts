// ─── Which unreachable placements does the H3 map have too? ─────────────────
// After the final auto-fix some placements are still cut off from every player start. On the H3 maps checked (Tale of two lands, Carpe Diem and their
// variants) almost all of them are cut off in the H3 source as well: filler objects inside rock rings and sealed pockets that no hero reaches there
// either. A few are the conversion's own doing: a squad or building left in a nook whose only exits are an interactable and decoration, which H3
// reaches (possibly diagonally) and the converted map does not. The first kind is the map maker's design, the second is worth moving.
//
// "Reachable in H3" here: the placement's access tile lies, within one tile, in a connected stretch of H3-walkable ground (ground-truth-passability.ts,
// 8-neighbour like H3 movement) that the converted map reaches at some tile. Approximate: that set only knows terrain and object footprints.

import type { GameCatalog } from '@/lib/catalog/types'
import type { PlacedObject } from '@/types/map-context'
import { accessNodesFor, buildPortalEdges, floodFill, PLAYER_START_SIDS, type ReachabilityContext, type UnreachablePlacement } from '@/lib/map-grid/reachability-validation'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'

export interface UnreachableSplit {
  /** Reachable in H3, not in the converted map: the conversion cut them off. */
  fromConversion: UnreachablePlacement[]
  /** Cut off in the H3 map as well. */
  sealedInH3: UnreachablePlacement[]
}

export function splitUnreachableByH3(
  context: ReachabilityContext,
  catalog: GameCatalog | null,
  unreachable: UnreachablePlacement[],
  h3Walkable: Set<number>,
): UnreachableSplit {
  const { sizeX, sizeZ, placedObjects } = context
  const catalogById = new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o]))

  // Components of the H3-walkable tiles.
  const component = new Map<number, number>()
  let componentCount = 0
  for (const start of h3Walkable) {
    if (component.has(start)) continue
    const stack = [start]
    component.set(start, componentCount)
    while (stack.length > 0) {
      const node = stack.pop() as number
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
          const next = nz * sizeX + nx
          if (h3Walkable.has(next) && !component.has(next)) { component.set(next, componentCount); stack.push(next) }
        }
      }
    }
    componentCount++
  }

  // What the converted map reaches from the player starts, and so which H3 components it already touches.
  const blocked = buildBlockedTileSet(context, catalog)
  const seeds = placedObjects.filter((o) => o.type === 0 && PLAYER_START_SIDS.has(o.sid)).flatMap((o) => accessNodesFor(o, catalogById, sizeX))
  const reach = floodFill(seeds, blocked, sizeX, sizeZ, buildPortalEdges(placedObjects, catalogById, sizeX))
  const reachedComponents = new Set<number>()
  for (const node of reach) {
    const c = component.get(node)
    if (c !== undefined) reachedComponents.add(c)
  }

  const placedByKey = new Map<string, PlacedObject>(placedObjects.map((o) => [`${o.type}:${o.id}`, o]))
  const around = [0, 1, -1, sizeX, -sizeX, sizeX + 1, sizeX - 1, -sizeX + 1, -sizeX - 1]
  const result: UnreachableSplit = { fromConversion: [], sealedInH3: [] }
  for (const u of unreachable) {
    const placed = placedByKey.get(`${u.entityType}:${u.id}`)
    const access = placed ? accessNodesFor(placed, catalogById, sizeX) : [u.node]
    const reachableInH3 = access.some((n) => around.some((d) => {
      const c = component.get(n + d)
      return c !== undefined && reachedComponents.has(c)
    }))
    ;(reachableInH3 ? result.fromConversion : result.sealedInH3).push(u)
  }
  return result
}
