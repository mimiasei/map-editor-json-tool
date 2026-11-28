// ─── Connecting a player start that cannot reach any other player ───────────
// findIsolatedPlayerStarts reports a start whose own flood fill reaches no other start. The reachability fixer cannot help: it only clears a chain
// of decorations and pickups, and it works on objects that are unreachable, not on a start sealed in with a few tiles of something. On The Battle of
// Daeyan's Ford (an H3 import) player 6's city was walled off from player 3's by two objects in a one-tile gap, a mountain piece and a sacrificial
// shrine; the shrine, an interactable, made the whole chain "not clearable". This pass takes the cheapest chain of objects between the start's region
// and the nearest other start and removes it: decorations are deleted, everything else (not a player start) moves to the nearest tile where it
// fits and does not cut a passage. Terrain (water, elevation walls) is never a way through. A start with no chain, or a chain with an object that
// may not change, is left alone.

import type { MapContext, PlacedObject } from '@/types/map-context'
import type { GameCatalog } from '@/lib/catalog/types'
import { computeFootprintTiles, isFootprintInBounds } from './footprint'
import { entranceApproachNodes } from './entrance-validation'
import { buildBlockedTileSet, footprintOnFlatGround, objectBlockedCells } from './passability'
import { accessNodesFor, buildPortalEdges, findIsolatedPlayerStarts, floodFill, PLAYER_START_SIDS, type ReachabilityContext } from './reachability-validation'
import { findNearestValidPosition, wouldCutPassage } from './relocate'
import { groupOf } from './tile-index'

const NEIGHBORS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const MAX_RELOCATION_RADIUS = 24

export interface IsolationFixResult {
  deletions: { entityType: 0; id: number; sid: string }[]
  relocations: { entityType: 0; id: number; sid: string; fromNode: number; toNode: number }[]
  /** Isolated starts this pass found no usable chain for. */
  unresolved: number
}

/** Fixes ONE isolated start per call (the first with a usable chain): its changes alter what the next start's chain looks like, so the caller loops. */
export function computeIsolationFix(context: ReachabilityContext & Pick<MapContext, 'forbiddenNodes'>, catalog: GameCatalog | null, mayChange: (entityType: number, id: number) => boolean): IsolationFixResult {
  const result: IsolationFixResult = { deletions: [], relocations: [], unresolved: 0 }
  const isolated = findIsolatedPlayerStarts(context, catalog)
  if (isolated.length === 0) return result

  const { sizeX, sizeZ, placedObjects } = context
  const catalogById = new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o]))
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
  const starts = placedObjects.filter((o) => o.type === 0 && PLAYER_START_SIDS.has(o.sid))
    .map((item) => ({ item, access: accessNodesFor(item, catalogById, sizeX) }))

  for (const iso of isolated) {
    const own = starts.find((s) => s.item.id === iso.id)
    if (!own) continue
    const seeds = own.access.filter((n) => !blocked.has(n))
    if (seeds.length === 0) { result.unresolved += 1; continue }
    const reach = floodFill(seeds, blocked, sizeX, sizeZ, portalEdges)

    // 0-1 search outward from the start's region: a free tile costs 0, a tile held by an object costs 1, terrain is a wall.
    const dist = new Map<number, number>()
    const prev = new Map<number, number>()
    const buckets: number[][] = [[...reach]]
    for (const n of reach) dist.set(n, 0)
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
    for (const other of starts) {
      if (other.item.id === iso.id) continue
      for (const n of other.access) {
        const cost = dist.get(n)
        if (cost !== undefined && (best === null || cost < best.cost)) best = { node: n, cost }
      }
    }
    if (best === null || best.cost === 0) { result.unresolved += 1; continue }

    const chain = new Map<number, PlacedObject>()
    const path = new Set<number>()
    for (let cur: number | undefined = best.node; cur !== undefined && !reach.has(cur); cur = prev.get(cur)) {
      path.add(cur)
      for (const o of ownersOf.get(cur) ?? []) chain.set(o.id, o)
    }
    if (chain.size === 0 || [...chain.values()].some((o) => !mayChange(0, o.id) || PLAYER_START_SIDS.has(o.sid))) { result.unresolved += 1; continue }

    // Plan every object of the chain; give up on this start when one cannot move.
    const claimed = new Set<number>(path)
    const deletions: IsolationFixResult['deletions'] = []
    const relocations: IsolationFixResult['relocations'] = []
    let ok = true
    for (const obj of chain.values()) {
      if (groupOf(obj, catalog) === 'decorations') { deletions.push({ entityType: 0, id: obj.id, sid: obj.sid }); continue }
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
      }, MAX_RELOCATION_RADIUS)
      if (!found) { ok = false; break }
      const toNode = found.z * sizeX + found.x
      relocations.push({ entityType: 0, id: obj.id, sid: obj.sid, fromNode: obj.node, toNode })
      for (const c of computeFootprintTiles(template, found.x, found.z, obj.rotation)) if (c.value >= 1) claimed.add(c.z * sizeX + c.x)
    }
    if (!ok) { result.unresolved += 1; continue }
    result.deletions.push(...deletions)
    result.relocations.push(...relocations)
    return result
  }
  return result
}
