// ─── RMG post-generation validation & repair (issue #210, user-reported) ────
// A real user report: "the validation pass must really look for 'impossible'
// cases, like objects (resource, item or squad) on water or zones that have
// no opening at all. General rule: quality over speed — better to spend more
// time on passes and validation than to get a random map generated super
// quickly." This module is that pass: it runs LAST, after every other
// placement decision has been made, and checks the map's own FINAL state
// against real physical-possibility rules this codebase already enforces
// everywhere else — not by re-deriving a new passability model, but by
// reusing the exact same `buildBlockedTileSet` (`passability.ts`) every
// other reachability computation in this codebase already trusts.
//
// Two checks, both fix-then-verify (never just a warning where a real repair
// is possible):
// 1. Sealed zones — a zone with literally no tile reachable from any player
//    spawner (a real risk this generator's own wall-the-boundary feature
//    introduced: a zone whose only real road/river crossing failed to be
//    detected, or one that never got a crossing at all, would otherwise be
//    walled in on every side with zero gates). Repaired by removing wall
//    obstacles bordering the sealed zone until it opens up, then
//    re-verifying — not by guessing which wall tile is "the" blocker.
// 2. Objects on water — any object or squad whose own tile is marked water
//    in the final `waterMap`. Repaired by reclaiming that specific water
//    tile back to land (the same "land bridge" technique the road
//    generator's own water-partition repair already uses), never by moving
//    the object (which could just relocate the problem into a new
//    collision).

import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { buildBlockedTileSet, isElevationWallTile } from '@/lib/map-grid/passability'
import type { PlacedObject } from '@/types/map-context'
import type { ObjectPlacementGroup } from '@/lib/h3-import/accessibility-pass'
import type { ConcreteSquadPlacement } from './zone-population'
import { findAdjacentLevelZeroNode } from './zone-elevation'

const NEIGHBOR_OFFSETS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]]

/** `portalNodeAdjacency` (node -> its linked portal's node) treats a
 *  linked portal pair as a direct edge — required because an island is
 *  reached ONLY by portal, never a walkable path (this codebase's own
 *  standing rule), so a pure orthogonal-neighbor flood-fill would flag
 *  EVERY island zone as sealed regardless of whether its portal actually
 *  works, real bug confirmed 2026-09-08: every island generation logged
 *  4-6 of 12 zones as sealed, at a rate matching "every real island zone",
 *  and the repair that followed then stripped those zones' own decorative
 *  placements for nothing (removing an obstacle can't open a portal-only
 *  route) — a real, non-decorative-object false positive, not the
 *  degenerate case its own doc comment describes. */
function floodFillReachable(seeds: number[], blocked: Set<number>, sizeX: number, sizeZ: number, portalNodeAdjacency: Map<number, number>): Set<number> {
  const visited = new Set<number>(seeds)
  const queue = [...seeds]
  while (queue.length > 0) {
    const node = queue.pop() as number
    const portalPartner = portalNodeAdjacency.get(node)
    if (portalPartner !== undefined && !visited.has(portalPartner) && !blocked.has(portalPartner)) {
      visited.add(portalPartner)
      queue.push(portalPartner)
    }
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    for (const [dx, dz] of NEIGHBOR_OFFSETS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      const n = nz * sizeX + nx
      if (visited.has(n) || blocked.has(n)) continue
      visited.add(n)
      queue.push(n)
    }
  }
  return visited
}

/** `buildBlockedTileSet` (`passability.ts`) reads a `PlacedObject`'s own
 *  `x`/`z` fields, NOT `node` — a real bug this file's own first version
 *  had (`x: -1, z: -1` placeholders, on the wrong assumption only `node`
 *  mattered): every object's footprint cells landed at nonsensical negative
 *  coordinates and got silently dropped by `buildBlockedTileSet`'s own
 *  bounds check, so NO object — including this module's own wall
 *  obstacles — ever counted as blocking, and `repairSealedZones` below
 *  could never detect a real sealed zone at all. Confirmed via a real
 *  16×16/2-player/`boundaryGuardStrength:'strong'` generation that came out
 *  with 3 of its 4 zones fully walled in with zero openings, silently,
 *  because this exact bug made the check believe everything was fine. */
export function buildFlatPlaced(objectGroups: Map<string, ObjectPlacementGroup>, sizeX: number): PlacedObject[] {
  const flat: PlacedObject[] = []
  for (const [sid, group] of objectGroups) {
    for (let i = 0; i < group.ids.length; i++) {
      const id = group.ids[i]
      const node = group.nodes[i]
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      flat.push({ key: `0:${id}`, type: 0, id, sid, x, z, node, rotation: group.rotations[i] ?? 0 } as PlacedObject)
    }
  }
  return flat
}

/** Removes every entry (across `objectGroups`' own parallel arrays) whose
 *  `tempId` is in `tempIds` — the repair primitive both checks below use to
 *  actually undo a placement decision rather than just reporting it. */
function removeFromObjectGroups(objectGroups: Map<string, ObjectPlacementGroup>, tempIds: Set<number>): void {
  if (tempIds.size === 0) return
  for (const group of objectGroups.values()) {
    for (let i = group.ids.length - 1; i >= 0; i--) {
      if (!tempIds.has(group.ids[i])) continue
      group.ids.splice(i, 1)
      group.nodes.splice(i, 1)
      group.rotations.splice(i, 1)
      group.levels.splice(i, 1)
    }
  }
}

/** tempId -> linked portal's ACCESS node (value===2 footprint cell, not its
 *  raw anchor — every real portal_1..portal_5 template's anchor is itself a
 *  SOLID, permanently-blocked cell, confirmed real bug 2026-09-08, same
 *  root cause fixed in accessibility-pass.ts's own portalNodeAdjacency —
 *  using the anchor here would make this "portal-aware" resolution a no-op
 *  in practice, since the anchor node can never become `visited`). Shared
 *  by `repairSealedZones` and `repairIsolatedPlayerStarts` below — both
 *  need the exact same node-based adjacency for their own
 *  `floodFillReachable` calls. Returns an empty map when `portalAdjacency`
 *  is undefined/empty, so a caller with no portals sees no behavior
 *  change. */
function resolvePortalNodeAdjacency(
  portalAdjacency: Map<number, number> | undefined,
  objectGroups: Map<string, ObjectPlacementGroup>,
  catalogById: Map<string, CatalogMapObject>,
  sizeX: number,
  sizeZ: number,
): Map<number, number> {
  const portalNodeAdjacency = new Map<number, number>()
  if (!portalAdjacency || portalAdjacency.size === 0) return portalNodeAdjacency
  const idToNode = new Map<number, number>()
  const idToSid = new Map<number, string>()
  for (const [sid, group] of objectGroups) {
    for (let i = 0; i < group.ids.length; i++) { idToNode.set(group.ids[i], group.nodes[i]); idToSid.set(group.ids[i], sid) }
  }
  const accessNodeFor = (id: number): number | undefined => {
    const node = idToNode.get(id)
    if (node === undefined) return undefined
    const template = catalogById.get(idToSid.get(id) ?? '')
    const cells = computeFootprintTiles(template, node % sizeX, Math.floor(node / sizeX))
    const access = cells.find((c) => c.value === 2)
    if (!access || access.x < 0 || access.x >= sizeX || access.z < 0 || access.z >= sizeZ) return node
    return access.z * sizeX + access.x
  }
  for (const [fromId, toId] of portalAdjacency) {
    const fromNode = accessNodeFor(fromId)
    const toNode = accessNodeFor(toId)
    if (fromNode !== undefined && toNode !== undefined) portalNodeAdjacency.set(fromNode, toNode)
  }
  return portalNodeAdjacency
}

export interface SealedZoneRepairOptions {
  sizeX: number
  sizeZ: number
  zoneIds: number[]
  zoneIdByNode: number[]
  objectGroups: Map<string, ObjectPlacementGroup>
  /** Every DECORATIVE placement (zone-boundary wall obstacles AND regular
   *  zone-interior scatter obstacles alike — anything already marked
   *  removable-if-blocking, same set `applyAccessibilityPass`'s own
   *  `decorativeIds` uses) — the repair's own candidate pool. Deliberately
   *  not scoped to wall obstacles alone: on a small enough map, regular
   *  obstacle scattering can seal a tiny zone in on its own, with no
   *  boundary-wall feature involved at all (confirmed on a real 16×16/
   *  2-player generation), so the repair needs to consider anything
   *  removable, not just this specific feature's own placements. */
  decorativePlacements: { tempId: number; node: number }[]
  spawnerSid: string
  catalog: GameCatalog
  catalogById: Map<string, CatalogMapObject>
  levelsMap: number[]
  /** Mutated in place when the ramp-punching repair tactic fires (see this
   *  function's own doc comment) — a caller should treat its own array as
   *  possibly changed after this call, same as `objectGroups`. */
  climbsMap: number[]
  waterMap: number[]
  /** tempId -> linked portal's tempId (generate-random-map.ts's own
   *  `portalAdjacency`, the exact same map `applyAccessibilityPass`
   *  already consumes) — an island is reached ONLY by portal, so this
   *  reachability check needs the same portal-hop awareness or it flags
   *  every island zone as sealed. Optional/defaults to empty so a caller
   *  with no portals (or one that hasn't been updated) sees no behavior
   *  change. */
  portalAdjacency?: Map<number, number>
  /** Tiles that never get a ramp (the river tiles: a ramp there would cut the river). */
  noRampNodes?: ReadonlySet<number>
}

export interface SealedZoneRepairResult {
  /** Zone ids that were sealed before repair (empty on a clean map — the
   *  overwhelmingly common case). */
  sealedZoneIds: number[]
  /** Zone ids still sealed AFTER repair — a real, disclosed failure (e.g. a
   *  zone with no decorative object bordering it at all to remove, so
   *  whatever's actually sealing it is a REAL, non-decorative placement —
   *  a mine/dwelling this pass deliberately never deletes), not silently
   *  swallowed. */
  stillSealedZoneIds: number[]
  /** Ramp tiles this repair added (second tactic, tried only for a zone
   *  still sealed after decorative-object removal) — feed to
   *  `paintClimbTiles` to patch the real container, same as
   *  `reclaimWaterCollisions`'s own reclaimed-node list. Empty on a clean
   *  map or one decorative removal alone already fixed. */
  addedClimbChanges: { node: number; climb: 1 }[]
}

/**
 * Real flood-fill reachability from every player spawner over the CURRENT
 * `objectGroups` state (post accessibility-pass, pre-serialization) — if
 * any zone comes back with zero reachable tiles, removes decorative objects
 * bordering it (from `decorativePlacements`, mutating `objectGroups` in
 * place) until it opens up or there's nothing left to remove, then
 * re-verifies. Up to 3 rounds of removal per zone (each round removes every
 * decorative tile still bordering that zone, which should open it on the
 * very first round in every real case — more rounds only matter if an
 * opened gap still routes through another fully-sealed pocket, a
 * degenerate case this guards without assuming can't happen).
 */
export function repairSealedZones(options: SealedZoneRepairOptions): SealedZoneRepairResult {
  const { sizeX, sizeZ, zoneIds, zoneIdByNode, objectGroups, decorativePlacements, spawnerSid, catalog, catalogById, levelsMap, climbsMap, waterMap, portalAdjacency, noRampNodes: noRamp } = options

  // Resolves tempId-based portalAdjacency to node-based once up front —
  // portals themselves are never in `decorativePlacements` (so
  // `removeFromObjectGroups` never removes them across rounds below),
  // making this stable for the whole repair. See resolvePortalNodeAdjacency's
  // own doc comment for why this resolves to each portal's own ACCESS cell,
  // not its raw anchor.
  const portalNodeAdjacency = resolvePortalNodeAdjacency(portalAdjacency, objectGroups, catalogById, sizeX, sizeZ)

  // Factored out so the ramp-punching repair below can also know which
  // tiles are already occupied — a candidate ramp spot must never land on
  // one (real bug confirmed on `maps/map_elevation.map`: a stray ramp
  // landed directly on player 4's own city-spawner anchor tile, and the
  // map failed to load in the actual game because of it).
  const computeBlocked = (): Set<number> => {
    const placed = buildFlatPlaced(objectGroups, sizeX)
    return buildBlockedTileSet({ sizeX, sizeZ, placedObjects: placed, levelsMap, climbsMap, waterMap }, catalog)
  }

  const computeReachable = (): Set<number> => {
    const blocked = computeBlocked()
    const spawnerGroup = objectGroups.get(spawnerSid)
    const spawnerTemplate = catalogById.get(spawnerSid)
    const seeds: number[] = []
    if (spawnerGroup) {
      for (const [spawnerIndex, node] of spawnerGroup.nodes.entries()) {
        const x = node % sizeX
        const z = Math.floor(node / sizeX)
        const cells = computeFootprintTiles(spawnerTemplate, x, z, spawnerGroup.rotations[spawnerIndex] ?? 0)
        const accessCells = cells.filter((c) => c.value === 2)
        for (const cell of accessCells.length > 0 ? accessCells : [{ x, z }]) {
          if (cell.x < 0 || cell.x >= sizeX || cell.z < 0 || cell.z >= sizeZ) continue
          seeds.push(cell.z * sizeX + cell.x)
        }
      }
    }
    return floodFillReachable(seeds, blocked, sizeX, sizeZ, portalNodeAdjacency)
  }

  const sealedNow = (): Set<number> => {
    const reachable = computeReachable()
    const reachableZones = new Set<number>()
    for (const node of reachable) reachableZones.add(zoneIdByNode[node])
    return new Set(zoneIds.filter((id) => !reachableZones.has(id)))
  }

  const sealedBefore = sealedNow()
  if (sealedBefore.size === 0) return { sealedZoneIds: [], stillSealedZoneIds: [], addedClimbChanges: [] }

  for (let round = 0; round < 3; round++) {
    const stillSealed = sealedNow()
    if (stillSealed.size === 0) break
    const toRemove = new Set<number>()
    for (const placement of decorativePlacements) {
      if (stillSealed.has(zoneIdByNode[placement.node])) toRemove.add(placement.tempId)
    }
    if (toRemove.size === 0) break // nothing decorative left to remove — a real, disclosed dead end
    removeFromObjectGroups(objectGroups, toRemove)
  }

  // Second repair tactic (only reached for a zone STILL sealed after
  // decorative-object removal above): a real elevation wall — not a
  // removable object — sealing a zone can only be fixed by adding a ramp.
  // Punches one through every elevation-wall tile bordering a still-sealed
  // zone, same "keep trying while something changed" shape as the removal
  // loop above, tried strictly after (and only if) removal alone wasn't
  // enough — a ramp is a real terrain change, decorative removal isn't, so
  // the cheaper fix stays first-choice.
  const addedClimbChanges: { node: number; climb: 1 }[] = []
  if (sealedNow().size > 0) {
    const tileCount = sizeX * sizeZ
    for (let round = 0; round < 3; round++) {
      const stillSealed = sealedNow()
      if (stillSealed.size === 0) break
      let addedAny = false
      const blocked = computeBlocked()
      for (let node = 0; node < tileCount; node++) {
        if (!stillSealed.has(zoneIdByNode[node])) continue
        if (!isElevationWallTile(node, sizeX, sizeZ, levelsMap, climbsMap)) continue
        if (levelsMap[node] < 0 && blocked.has(node)) continue // the valley tile itself is occupied — not a usable ramp spot either
        const rampNode = levelsMap[node] < 0 ? node : findAdjacentLevelZeroNode(node, sizeX, sizeZ, levelsMap, noRamp ? new Set([...blocked, ...noRamp]) : blocked)
        if (rampNode === null || climbsMap[rampNode] === 1 || noRamp?.has(rampNode)) continue
        climbsMap[rampNode] = 1
        addedClimbChanges.push({ node: rampNode, climb: 1 })
        addedAny = true
      }
      if (!addedAny) break // nothing left to open a ramp through — a real, disclosed dead end
    }
  }

  return { sealedZoneIds: [...sealedBefore], stillSealedZoneIds: [...sealedNow()], addedClimbChanges }
}

export interface IsolatedStartRepairOptions {
  sizeX: number
  sizeZ: number
  /** Every player's own spawner instance ({sid, node} — `generate-terrain.ts`'s
   *  own `players[]` shape). Needs at least 2 to mean anything — isolation
   *  is only meaningful relative to another player, same as
   *  `findIsolatedPlayerStarts` (reachability-validation.ts). */
  players: { sid: string; node: number }[]
  objectGroups: Map<string, ObjectPlacementGroup>
  catalog: GameCatalog
  catalogById: Map<string, CatalogMapObject>
  levelsMap: number[]
  /** Mutated in place when a ramp gets added, same as `repairSealedZones`'s own. */
  climbsMap: number[]
  waterMap: number[]
  portalAdjacency?: Map<number, number>
  /** Tiles that never get a ramp (the river tiles: a ramp there would cut the river). */
  noRampNodes?: ReadonlySet<number>
  /** Decorative placements (trees, rocks, boundary walls) that may be removed. When a start is still cut off after the ramp tactic, the
   *  cheapest corridor through these to another player's side is cleared (the walls between zones are made of them, not of elevation). */
  decorativePlacements?: { tempId: number; node: number }[]
}

export interface IsolatedStartRepairResult {
  /** Indices into `players` that were isolated before repair. */
  isolatedOwners: number[]
  /** Indices into `players` still isolated after repair — a real,
   *  disclosed failure (no wall tile bordering that player's own local
   *  pocket had a legal, unoccupied ramp spot), not silently swallowed. */
  stillIsolatedOwners: number[]
  /** Ramp tiles this repair added — feed to `paintClimbTiles`. */
  addedClimbChanges: { node: number; climb: 1 }[]
  /** Decorative placements removed to clear a corridor (already removed from `objectGroups`). */
  carvedPlacementCount: number
}

/** Cheapest way out of `pocket` into `goal` over free tiles (cost 1) and tiles held by a removable placement (cost 6). Returns the ids of the placements to remove, or null when no route exists. */
function cheapestCorridor(options: {
  pocket: Set<number>
  goal: Set<number>
  blocked: Set<number>
  coverByTile: Map<number, number[]>
  sizeX: number
  sizeZ: number
}): Set<number> | null {
  const { pocket, goal, blocked, coverByTile, sizeX, sizeZ } = options
  const REMOVE_COST = 6
  const dist = new Map<number, number>()
  const prev = new Map<number, number>()
  // binary min-heap of [cost, node]
  const heap: [number, number][] = []
  const push = (item: [number, number]) => {
    heap.push(item)
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p][0] <= heap[i][0]) break
      ;[heap[p], heap[i]] = [heap[i], heap[p]]
      i = p
    }
  }
  const pop = (): [number, number] => {
    const top = heap[0]
    const last = heap.pop() as [number, number]
    if (heap.length > 0) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i], heap[m]]
        i = m
      }
    }
    return top
  }
  for (const n of pocket) { dist.set(n, 0); push([0, n]) }
  let found = -1
  while (heap.length > 0) {
    const [d, node] = pop()
    if (d > (dist.get(node) ?? Infinity)) continue
    if (goal.has(node)) { found = node; break }
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    for (const [dx, dz] of NEIGHBOR_OFFSETS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      const n = nz * sizeX + nx
      let step = 1
      if (blocked.has(n)) {
        if (!coverByTile.has(n)) continue // water, a wall of elevation or a placement that must stay
        step = REMOVE_COST
      }
      const nd = d + step
      if (nd < (dist.get(n) ?? Infinity)) { dist.set(n, nd); prev.set(n, node); push([nd, n]) }
    }
  }
  if (found < 0) return null
  const remove = new Set<number>()
  for (let n: number | undefined = found; n !== undefined && !pocket.has(n); n = prev.get(n)) {
    for (const id of coverByTile.get(n) ?? []) remove.add(id)
  }
  return remove
}

/**
 * `repairSealedZones`'s own blind spot, confirmed on a real generated map
 * (map_elevation.map, user-reported): its "is any tile of this ZONE
 * reachable" check can pass even when a SPECIFIC player's own spawner sits
 * in a small local pocket fully walled off from the rest of that same
 * zone — the zone's OTHER tiles stayed reachable via a completely
 * different route, so the zone-level check never fired, and the actual
 * player-start point shipped genuinely unreachable (the map failed to
 * load in the real game because of it). This is the exact same
 * reachability test `findIsolatedPlayerStarts` (reachability-
 * validation.ts) already runs POST-generation — this version runs during
 * generation and can actually fix what it finds, rather than only
 * reporting it. Punches a ramp through whichever wall tile bordering the
 * isolated player's own local pocket sits closest to its own start (the
 * ramp always lands on the LOWER-level side of that specific boundary —
 * isValidRampNode's real rule — and is skipped if that exact tile is
 * already occupied, same "never stamp a ramp on something standing on the
 * tile" rule this whole file's other repair already enforces), then
 * re-verifies, up to 3 rounds.
 */
export function repairIsolatedPlayerStarts(options: IsolatedStartRepairOptions): IsolatedStartRepairResult {
  const { sizeX, sizeZ, players, objectGroups, catalog, catalogById, levelsMap, climbsMap, waterMap, portalAdjacency, noRampNodes: noRamp, decorativePlacements } = options
  if (players.length < 2) return { isolatedOwners: [], stillIsolatedOwners: [], addedClimbChanges: [], carvedPlacementCount: 0 }

  const portalNodeAdjacency = resolvePortalNodeAdjacency(portalAdjacency, objectGroups, catalogById, sizeX, sizeZ)

  const accessNodeForPlayer = (p: { sid: string; node: number; rotation?: number }): number => {
    const template = catalogById.get(p.sid)
    const x = p.node % sizeX
    const z = Math.floor(p.node / sizeX)
    const cells = computeFootprintTiles(template, x, z, p.rotation)
    const access = cells.find((c) => c.value === 2)
    if (!access || access.x < 0 || access.x >= sizeX || access.z < 0 || access.z >= sizeZ) return p.node
    return access.z * sizeX + access.x
  }
  const accessNodes = players.map(accessNodeForPlayer)

  const computeBlocked = (): Set<number> => {
    const placed = buildFlatPlaced(objectGroups, sizeX)
    return buildBlockedTileSet({ sizeX, sizeZ, placedObjects: placed, levelsMap, climbsMap, waterMap }, catalog)
  }

  const isolatedNow = (blocked: Set<number>): Set<number> => {
    const isolated = new Set<number>()
    for (let i = 0; i < accessNodes.length; i++) {
      const reach = floodFillReachable([accessNodes[i]], blocked, sizeX, sizeZ, portalNodeAdjacency)
      const reachesOther = accessNodes.some((n, j) => j !== i && reach.has(n))
      if (!reachesOther) isolated.add(i)
    }
    return isolated
  }

  const isolatedBefore = isolatedNow(computeBlocked())
  if (isolatedBefore.size === 0) return { isolatedOwners: [], stillIsolatedOwners: [], addedClimbChanges: [], carvedPlacementCount: 0 }

  const addedClimbChanges: { node: number; climb: 1 }[] = []
  for (let round = 0; round < 3; round++) {
    const blocked = computeBlocked()
    const stillIsolated = isolatedNow(blocked)
    if (stillIsolated.size === 0) break
    let addedAny = false
    for (const i of stillIsolated) {
      const seed = accessNodes[i]
      const pocket = floodFillReachable([seed], blocked, sizeX, sizeZ, portalNodeAdjacency)
      const seedX = seed % sizeX
      const seedZ = Math.floor(seed / sizeX)
      let bestRampNode: number | null = null
      let bestDist = Infinity
      for (const node of pocket) {
        const x = node % sizeX
        const z = Math.floor(node / sizeX)
        for (const [dx, dz] of NEIGHBOR_OFFSETS) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
          const n = nz * sizeX + nx
          if (pocket.has(n)) continue
          if (!isElevationWallTile(n, sizeX, sizeZ, levelsMap, climbsMap)) continue
          const rampNode = (levelsMap[node] ?? 0) < (levelsMap[n] ?? 0) ? node : n
          if (blocked.has(rampNode) || climbsMap[rampNode] === 1 || noRamp?.has(rampNode)) continue
          const rx = rampNode % sizeX
          const rz = Math.floor(rampNode / sizeX)
          const dist = (rx - seedX) ** 2 + (rz - seedZ) ** 2
          if (dist < bestDist) { bestDist = dist; bestRampNode = rampNode }
        }
      }
      if (bestRampNode === null) continue
      climbsMap[bestRampNode] = 1
      addedClimbChanges.push({ node: bestRampNode, climb: 1 })
      addedAny = true
    }
    if (!addedAny) break // nothing left to open a ramp through — a real, disclosed dead end
  }

  // Third tactic: the walls between zones are made of trees and rocks, not of elevation, so a start can stay cut off with no wall to ramp
  // through. Clear the cheapest corridor of decorative placements to another player's side, one isolated start at a time.
  let carvedPlacementCount = 0
  if (decorativePlacements && decorativePlacements.length > 0) {
    const removableIds = new Set(decorativePlacements.map((d) => d.tempId))
    for (let round = 0; round < players.length; round++) {
      const blocked = computeBlocked()
      const isolated = [...isolatedNow(blocked)]
      if (isolated.length === 0) break
      const i = isolated[0]
      // which removable placement holds which blocked tile
      const coverByTile = new Map<number, number[]>()
      for (const [sid, group] of objectGroups) {
        const template = catalogById.get(sid)
        for (let k = 0; k < group.ids.length; k++) {
          if (!removableIds.has(group.ids[k])) continue
          const node = group.nodes[k]
          for (const cell of computeFootprintTiles(template, node % sizeX, Math.floor(node / sizeX), group.rotations[k] ?? 0)) {
            if (cell.x < 0 || cell.x >= sizeX || cell.z < 0 || cell.z >= sizeZ) continue
            const tile = cell.z * sizeX + cell.x
            if (!blocked.has(tile)) continue
            const list = coverByTile.get(tile)
            if (list) list.push(group.ids[k])
            else coverByTile.set(tile, [group.ids[k]])
          }
        }
      }
      const pocket = floodFillReachable([accessNodes[i]], blocked, sizeX, sizeZ, portalNodeAdjacency)
      const goal = new Set<number>()
      accessNodes.forEach((n, j) => { if (j !== i) for (const t of floodFillReachable([n], blocked, sizeX, sizeZ, portalNodeAdjacency)) goal.add(t) })
      const corridor = cheapestCorridor({ pocket, goal, blocked, coverByTile, sizeX, sizeZ })
      if (!corridor || corridor.size === 0) break // no route even through removable placements: a real dead end, reported
      removeFromObjectGroups(objectGroups, corridor)
      carvedPlacementCount += corridor.size
    }
  }

  return { isolatedOwners: [...isolatedBefore], stillIsolatedOwners: [...isolatedNow(computeBlocked())], addedClimbChanges, carvedPlacementCount }
}

export interface ReclaimWaterCollisionsOptions {
  objectGroups: Map<string, ObjectPlacementGroup>
  concreteSquads: ConcreteSquadPlacement[]
  waterNodes: Set<number>
  /** Sids allowed to legitimately sit on water — `zone-fauna.ts`'s `fish`
   *  and approved ambient `fxs` sids, which are deliberately placed ON
   *  water and must never be "fixed" by draining the tile out from under
   *  them (this function's own reclaim logic has no way to tell "ended up
   *  on water by mistake" apart from "supposed to be on water" otherwise).
   *  Defaults to empty — every other caller's behavior is unchanged. */
  waterCompatibleSids?: Set<string>
}

export interface ReclaimWaterCollisionsResult {
  /** Nodes reclaimed back to land because a real object/squad was standing
   *  on them — feed to `paintWaterTiles`/`paintLevelTiles` (waterId 0,
   *  level 0) to patch the final container, same as the road generator's
   *  own water-partition repair does. */
  reclaimedNodes: Set<number>
}

/**
 * Any placed object OR squad whose own node is in `waterNodes` gets that
 * tile reclaimed to land — never the object moved (which could just
 * relocate the same problem into a new collision this pass hasn't checked
 * for). `waterNodes` is mutated in place so a caller checking it afterward
 * (or painting from it) sees the corrected state.
 */
export function reclaimWaterCollisions(options: ReclaimWaterCollisionsOptions): ReclaimWaterCollisionsResult {
  const { objectGroups, concreteSquads, waterNodes, waterCompatibleSids } = options
  const reclaimedNodes = new Set<number>()
  for (const [sid, group] of objectGroups) {
    if (waterCompatibleSids?.has(sid)) continue
    for (const node of group.nodes) {
      if (waterNodes.has(node)) { waterNodes.delete(node); reclaimedNodes.add(node) }
    }
  }
  for (const squad of concreteSquads) {
    if (waterNodes.has(squad.node)) { waterNodes.delete(squad.node); reclaimedNodes.add(squad.node) }
  }
  return { reclaimedNodes }
}
