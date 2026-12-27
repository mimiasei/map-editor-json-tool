// ─── Map Grid — overlapping-footprint auto-fix ───────────────────────────────
// Relocates one side of each overlap found by overlap-validation.ts to the
// nearest in-bounds, non-colliding, reachable tile — same search shape as
// bounds-autofix.ts's own fix, via the shared relocate.ts helpers.

import type { MapContext, PlacedObject } from '@/types/map-context'
import type { GameCatalog } from '@/lib/catalog/types'
import { computeFootprintTiles, isFootprintInBounds } from './footprint'
import { entranceApproachIndex } from './entrance-validation'
import { buildBlockedTileSet, footprintOnFlatGround, objectBlockedCells } from './passability'
import { groupOf } from './tile-index'
import { findOverlappingPlacements, type OverlappingPlacement } from './overlap-validation'
import { findNearestValidPosition, floodFillReachable, wouldCutPassage } from './relocate'

export interface OverlapAutoFixRelocation {
  entityType: 0 | 1 | 2
  id: number
  sid: string
  fromNode: number
  toNode: number
}

export interface OverlapAutoFixResult {
  relocations: OverlapAutoFixRelocation[]
  /** No valid destination found anywhere — real, not silently dropped. */
  unresolved: OverlappingPlacement[]
}

const PLAYER_START_SIDS = new Set(['city-spawner', 'hero-spawner'])
/** A placement moved further than this is not a fix; looking further only costs time when nothing near fits. */
const MAX_RELOCATION_RADIUS = 48

type OverlapAutoFixContext = Pick<MapContext, 'sizeX' | 'sizeZ' | 'placedObjects' | 'levelsMap' | 'climbsMap' | 'waterMap'>

/** Decides which of an overlapping pair relocates. Decorations stay put —
 *  RMG scatters them for visual density, so deleting/moving one to fix an
 *  unrelated overlap is a worse outcome than nudging the smaller placement
 *  that landed on it (the concrete case this fixer exists for: a random-item
 *  spawned on top of an already-placed obstacle). A real player start never
 *  moves either — load-bearing for zone layout, same rule entrance-autofix.ts
 *  already applies. Otherwise (both real, non-start placements — expected to
 *  be rare, since tryPlaceAt already prevents most such overlaps during
 *  generation) the higher id moves: a stable, arbitrary tiebreak. */
function pickMover(a: PlacedObject, b: PlacedObject, catalog: GameCatalog | null): PlacedObject {
  const groupA = groupOf(a, catalog)
  const groupB = groupOf(b, catalog)
  if (groupA === 'decorations' && groupB !== 'decorations') return b
  if (groupB === 'decorations' && groupA !== 'decorations') return a
  // A pickup always yields: it is the small thing a larger object can bury, and a buried pickup is unreachable (the id tiebreak below would
  // otherwise move the interactable, or leave the pickup under it when the pickup has the lower id).
  const aIsPickup = groupA === 'artifacts' || groupA === 'resources'
  const bIsPickup = groupB === 'artifacts' || groupB === 'resources'
  if (aIsPickup && !bIsPickup) return a
  if (bIsPickup && !aIsPickup) return b
  const aIsStart = a.type === 0 && PLAYER_START_SIDS.has(a.sid)
  const bIsStart = b.type === 0 && PLAYER_START_SIDS.has(b.sid)
  if (aIsStart && !bIsStart) return b
  if (bIsStart && !aIsStart) return a
  return a.id >= b.id ? a : b
}

/** `mayMove`: a caller that throws away the relocations of some objects (Beautify keeps the user's own) says so up front, so no destination is searched for them. */
export function computeOverlapAutoFix(context: OverlapAutoFixContext, catalog: GameCatalog | null, mayMove?: (entityType: number, id: number) => boolean): OverlapAutoFixResult {
  const { sizeX, sizeZ, placedObjects } = context
  const overlaps = findOverlappingPlacements(context, catalog)
  if (overlaps.length === 0) return { relocations: [], unresolved: [] }

  const catalogById = new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o]))
  const placedByKey = new Map((placedObjects as PlacedObject[]).map((o) => [o.key, o]))
  const blocked = buildBlockedTileSet(context, catalog)
  // What blocks without any object (elevation wall, water), and how many objects block each tile. "Blocked with the mover left out" is then a lookup
  // per tile: rebuilding the whole blocked set for every overlap took minutes on a large imported map.
  const terrainBlocked = buildBlockedTileSet({ ...context, placedObjects: [] }, catalog)
  const blockers = new Map<number, number>()
  const cellsOf = new Map<string, number[]>()
  for (const obj of placedObjects as PlacedObject[]) {
    if (obj.type !== 0) continue
    const nodes: number[] = []
    for (const cell of objectBlockedCells(obj.sid, obj.x, obj.z, catalog, false, obj.rotation)) {
      if (cell.x < 0 || cell.x >= sizeX || cell.z < 0 || cell.z >= sizeZ) continue
      nodes.push(cell.z * sizeX + cell.x)
    }
    cellsOf.set(obj.key, nodes)
    for (const node of nodes) blockers.set(node, (blockers.get(node) ?? 0) + 1)
  }
  // Cells claimed by a relocation decided earlier in this same pass — merged
  // into each mover's own freshly-recomputed blocked set below, so two
  // movers never pick the same destination.
  const claimedDestinations = new Set<number>()

  // Seed from each player start's own walkable access cell (value===2 — "step
  // here to use it"), never its solid anchor tile — the anchor is itself in
  // `blocked`, so seeding from it would make floodFillReachable drop the seed
  // immediately and return an empty reachable set. Same rule bounds-autofix.ts
  // already applies for the identical reason.
  const seeds: number[] = []
  for (const obj of placedObjects as PlacedObject[]) {
    if (obj.type !== 0 || !PLAYER_START_SIDS.has(obj.sid)) continue
    const startTemplate = catalogById.get(obj.sid)
    const accessCells = computeFootprintTiles(startTemplate, obj.x, obj.z, obj.rotation).filter((c) => c.value === 2)
    if (accessCells.length > 0) {
      for (const c of accessCells) seeds.push(c.z * sizeX + c.x)
    } else {
      seeds.push(obj.node)
    }
  }
  const approachIndex = entranceApproachIndex(context, catalog)
  const reachable = seeds.length > 0 ? floodFillReachable(seeds, blocked, sizeX, sizeZ) : null

  const relocations: OverlapAutoFixRelocation[] = []
  const unresolved: OverlappingPlacement[] = []
  const alreadyMoved = new Set<string>()

  for (const overlap of overlaps) {
    if (alreadyMoved.has(overlap.key) || alreadyMoved.has(overlap.overlapsWith.key)) continue
    const a = placedByKey.get(overlap.key)
    const b = placedByKey.get(overlap.overlapsWith.key)
    if (!a || !b) continue
    const mover = pickMover(a, b, catalog)
    if (mayMove && !mayMove(mover.type, mover.id)) continue
    const template = mover.type === 0 ? catalogById.get(mover.sid) : undefined

    // Recomputed excluding only the mover — not a delete of its cells from
    // the shared `blocked` set, which would also incorrectly un-block a cell
    // the OTHER (staying) side of this same overlap still legitimately
    // occupies, since both share at least one cell by definition. Mirrors
    // reachability-validation.ts's findFreeTileForBlocker for the identical
    // reason.
    const moverCells = new Set(cellsOf.get(mover.key) ?? [])
    const moverBlocked = {
      has: (node: number) => terrainBlocked.has(node) || claimedDestinations.has(node) || (blockers.get(node) ?? 0) - (moverCells.has(node) ? 1 : 0) > 0,
    }
    // A moved object never lands on another object's entrance or approach ring (it would trade an overlap for a blocked entrance).

    const isValidCandidate = (x: number, z: number): boolean => {
      if (mover.type !== 0) {
        if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) return false
        const node = z * sizeX + x
        if (moverBlocked.has(node)) return false
        return !reachable || reachable.has(node)
      }
      const cells = computeFootprintTiles(template, x, z, mover.rotation)
      if (!isFootprintInBounds(cells, sizeX, sizeZ) || !footprintOnFlatGround(cells, context)) return false
      let anyReachable = !reachable
      for (const cell of cells) {
        const n = cell.z * sizeX + cell.x
        if (cell.value === 1 && (moverBlocked.has(n) || approachIndex.claimedByOthers(mover.key, n))) return false
        if (reachable?.has(n)) anyReachable = true
      }
      if (!anyReachable) return false
      // Not into a corridor (relocate.ts wouldCutPassage).
      return !wouldCutPassage(cells.filter((c) => c.value === 1).map((c) => c.z * sizeX + c.x), (n) => moverBlocked.has(n), sizeX, sizeZ)
    }

    const found = findNearestValidPosition(mover.x, mover.z, sizeX, sizeZ, isValidCandidate, MAX_RELOCATION_RADIUS)
    if (!found) {
      unresolved.push(overlap)
      continue
    }

    const toNode = found.z * sizeX + found.x
    relocations.push({ entityType: mover.type, id: mover.id, sid: mover.sid, fromNode: mover.node, toNode })
    alreadyMoved.add(mover.key)

    const newCells = mover.type === 0
      ? computeFootprintTiles(template, found.x, found.z, mover.rotation).filter((c) => c.value === 1)
      : [{ x: found.x, z: found.z, value: 1 }]
    for (const cell of newCells) claimedDestinations.add(cell.z * sizeX + cell.x)
  }

  return { relocations, unresolved }
}
