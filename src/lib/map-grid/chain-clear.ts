// ─── Clearing the cheapest chain of objects between a region and a goal ─────
// Shared by the isolation fix (a player start walled off from every other player) and the opening fix (a room the H3 import left closed). A 0-1 search
// from the region: a free tile costs 0, a tile an object holds costs 1, terrain (water, elevation walls) is never a way through. The objects on the
// cheapest chain are then dealt with: decorations are deleted, everything else (never a player start) moves to the nearest tile where it fits and does
// not cut a passage. A chain with an object that may not change, or one that cannot be moved, gives no plan.

import type { MapContext, PlacedObject } from '@/types/map-context'
import type { GameCatalog, CatalogMapObject } from '@/lib/catalog/types'
import { computeFootprintTiles, isFootprintInBounds } from './footprint'
import { entranceApproachNodes } from './entrance-validation'
import { buildBlockedTileSet, footprintOnFlatGround, NON_BLOCKING_SPAWNER_SIDS, objectBlockedCells } from './passability'
import { buildPortalEdges, PLAYER_START_SIDS, type ReachabilityContext } from './reachability-validation'
import { findNearestValidPosition, wouldCutPassage } from './relocate'
import { groupOf } from './tile-index'

const NEIGHBORS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const MAX_RELOCATION_RADIUS = 24

export interface ChainPlan {
  deletions: { entityType: 0; id: number; sid: string }[]
  relocations: { entityType: 0; id: number; sid: string; fromNode: number; toNode: number }[]
}

export type ChainContext = ReturnType<typeof buildChainContext>

/** Everything the search needs about the map, worked out once and reused for every goal. */
/** `pickupsBlock`: the isolation check counts every placed object as a wall, the reachability check (what the opening fix serves) does not: a pickup or a
 *  walk-onto placeholder is stepped on there, so it is no obstacle in the chain. */
export function buildChainContext(fullContext: ReachabilityContext & Pick<MapContext, 'forbiddenNodes'>, catalog: GameCatalog | null, pickupsBlock = true) {
  const placedObjects = pickupsBlock ? fullContext.placedObjects : fullContext.placedObjects.filter((o) => !(o.type === 0 && (NON_BLOCKING_SPAWNER_SIDS.has(o.sid) || ['artifacts', 'resources'].includes(groupOf(o, catalog) ?? ''))))
  const context = { ...fullContext, placedObjects }
  const { sizeX, sizeZ } = context
  const catalogById = new Map<string, CatalogMapObject>((catalog?.mapObjects ?? []).map((o) => [o.id, o]))
  const blocked = buildBlockedTileSet(context, catalog)
  const terrainBlocked = buildBlockedTileSet({ ...context, placedObjects: [] }, catalog)
  const portalEdges = buildPortalEdges(placedObjects, catalogById, sizeX)
  const ownersOf = new Map<number, PlacedObject[]>()
  const blockers = new Map<number, number>()
  const cellsOf = new Map<number, number[]>()
  for (const obj of placedObjects) {
    if (obj.type !== 0) continue
    const nodes: number[] = []
    for (const cell of objectBlockedCells(obj.sid, obj.x, obj.z, catalog, false, obj.rotation)) {
      if (cell.x < 0 || cell.x >= sizeX || cell.z < 0 || cell.z >= sizeZ) continue
      const node = cell.z * sizeX + cell.x
      nodes.push(node)
      blockers.set(node, (blockers.get(node) ?? 0) + 1)
      const list = ownersOf.get(node)
      if (list) list.push(obj)
      else ownersOf.set(node, [obj])
    }
    cellsOf.set(obj.id, nodes)
  }
  return { catalogById, blocked, terrainBlocked, portalEdges, ownersOf, blockers, cellsOf }
}

/** The plan to join `region` to the nearest of `goals`, or null when they are already joined, no chain exists, or the chain cannot be cleared. */
export function planChainClear(
  cc: ChainContext,
  context: ReachabilityContext & Pick<MapContext, 'forbiddenNodes'>,
  catalog: GameCatalog | null,
  mayChange: (entityType: number, id: number) => boolean,
  region: Set<number>,
  goals: number[],
  /** How far an object that has to move may go to find a place (a big interactable in a cave corridor can need more than the default). */
  relocationRadius = MAX_RELOCATION_RADIUS,
  /** An object that finds no place to go is deleted instead of leaving the chain closed. */
  deleteWhenNoSpot = false,
): ChainPlan | null {
  const { sizeX, sizeZ } = context
  const { catalogById, blocked, terrainBlocked, portalEdges, ownersOf, blockers, cellsOf } = cc

  const dist = new Map<number, number>()
  const prev = new Map<number, number>()
  const buckets: number[][] = [[...region]]
  for (const n of region) dist.set(n, 0)
  for (let d = 0; d < buckets.length; d++) {
    for (let i = 0; i < buckets[d].length; i++) {
      const node = buckets[d][i]
      if (dist.get(node) !== d) continue
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      const next: number[] = []
      for (const [dx, dz] of NEIGHBORS) {
        const nx = x + dx
        const nz = z + dz
        if (nx >= 0 && nz >= 0 && nx < sizeX && nz < sizeZ) next.push(nz * sizeX + nx)
      }
      for (const t of portalEdges.get(node) ?? []) next.push(t)
      for (const m of next) {
        if (terrainBlocked.has(m)) continue
        const nd = d + (blocked.has(m) ? 1 : 0)
        if ((dist.get(m) ?? Infinity) <= nd) continue
        dist.set(m, nd)
        prev.set(m, node)
        while (buckets.length <= nd) buckets.push([])
        buckets[nd].push(m)
      }
    }
  }
  let best: { node: number; cost: number } | null = null
  for (const n of goals) {
    const cost = dist.get(n)
    if (cost !== undefined && (best === null || cost < best.cost)) best = { node: n, cost }
  }
  if (best === null || best.cost === 0) return null

  const chain = new Map<number, PlacedObject>()
  const path = new Set<number>()
  for (let cur: number | undefined = best.node; cur !== undefined && !region.has(cur); cur = prev.get(cur)) {
    path.add(cur)
    for (const o of ownersOf.get(cur) ?? []) chain.set(o.id, o)
  }
  if (chain.size === 0 || [...chain.values()].some((o) => !mayChange(0, o.id) || PLAYER_START_SIDS.has(o.sid))) return null

  // Plan every object of the chain; give up when one cannot move.
  const claimed = new Set<number>(path)
  const plan: ChainPlan = { deletions: [], relocations: [] }
  for (const obj of chain.values()) {
    if (groupOf(obj, catalog) === 'decorations') { plan.deletions.push({ entityType: 0, id: obj.id, sid: obj.sid }); continue }
    const template = catalogById.get(obj.sid)
    const mine = new Set(cellsOf.get(obj.id) ?? [])
    const taken = { has: (n: number) => terrainBlocked.has(n) || claimed.has(n) || (blockers.get(n) ?? 0) - (mine.has(n) ? 1 : 0) > 0 }
    const approach = entranceApproachNodes(context, catalog, obj.key)
    const found = findNearestValidPosition(obj.x, obj.z, sizeX, sizeZ, (x, z) => {
      const cells = computeFootprintTiles(template, x, z, obj.rotation)
      if (!isFootprintInBounds(cells, sizeX, sizeZ) || !footprintOnFlatGround(cells, context)) return false
      const solid = cells.filter((c) => c.value === 1).map((c) => c.z * sizeX + c.x)
      if (solid.some((n) => taken.has(n) || approach.has(n))) return false
      if (cells.some((c) => c.value === 2 && taken.has(c.z * sizeX + c.x))) return false
      return !wouldCutPassage(solid, (n) => taken.has(n), sizeX, sizeZ)
    }, relocationRadius)
    if (!found) {
      if (!deleteWhenNoSpot) return null
      plan.deletions.push({ entityType: 0, id: obj.id, sid: obj.sid })
      continue
    }
    plan.relocations.push({ entityType: 0, id: obj.id, sid: obj.sid, fromNode: obj.node, toNode: found.z * sizeX + found.x })
    for (const c of computeFootprintTiles(template, found.x, found.z, obj.rotation)) if (c.value >= 1) claimed.add(c.z * sizeX + c.x)
  }
  return plan
}
