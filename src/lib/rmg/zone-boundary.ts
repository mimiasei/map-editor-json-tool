// ─── RMG guarded zone boundaries (issue #210, Milestone 6) ──────────────────
// VCMI-style zone-to-zone chokepoints — researched directly from VCMI source
// before writing this (`lib/rmg/modificators/ConnectionsPlacer.cpp`,
// `ObjectManager.cpp::chooseGuard`, `docs/modders/Random_Map_Template.md` —
// see issue #210's own Milestone 6 write-up for the full citation), not just
// the third-party summary that prompted the milestone. Real difference from
// VCMI's own approach, needed because this generator's own zone shaping
// (Penrose-tiling vertex assignment, not a template-authored topology)
// doesn't guarantee every zone-graph EDGE pair is even geometrically
// adjacent — a third zone can sit between two graph-connected zones' own
// centers.
//
// A first version of this file derived one "gate" per abstract graph EDGE,
// requiring that edge's own road path to cross DIRECTLY between its two
// declared zones. Real-map measurement (a user report: "the guard at the
// opening is missing most of the time") found this failed on 50-80%+ of
// real edges — organic winding roads (a real, separately-fixed user
// request) very commonly drift through a third zone's corner on the way
// from A to B, which a strict "A steps directly to B" check never matches,
// even though the road demonstrably connects both zones just fine.
//
// This version derives gates from EVERY real zone-boundary crossing any
// edge's own road path actually makes, whichever zones are on either side —
// not just crossings that happen to match a declared edge's own endpoints.
// Each such crossing becomes a real gate (and, per zone entered, a guard),
// so a road that legitimately passes through zone C on its way from A to B
// gets C's own entrance guarded too, exactly as real as A's or B's — a
// strictly MORE complete picture of "where can this map actually be
// entered", not an approximation of the original per-edge idea.
//
// Every OTHER zone-to-zone boundary tile on the whole map (adjacent zone
// pairs no road ever actually crosses) gets walled solid with a real,
// biome-appropriate blocking obstacle — a zone's only real entrances are
// wherever a real road actually enters it. Guard strength scales with the
// entered zone's own "depth" (hop distance from the nearest player zone)
// via the SAME difficulty-band/value machinery `zone-population.ts` already
// uses for player/neutral-zone guards, and the SAME object-variety
// concrete-squad roll (`object-variety.ts`) `zone-population.ts`'s own
// `placeGuard` uses — deliberately not reinventing VCMI's own `chooseGuard`
// formula, since this codebase already has an equivalent value-to-squad
// pipeline.

import { createSeededRng } from './seeded-rng'
import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { borderDepthField, buildBorderBands, placeBorderCore, placeBorderRings, plugCandidates, ringWidths, type BorderBands } from './zone-border-bands'
import {
  pickSquadRange,
  randomInRange,
  sampleFraction,
} from '@/lib/map-grid/squad-pool'
import { GUARD_CONCRETE_SQUAD_CHANCE_SCALE, RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS } from './guard-value-bands'
import type { RmgDifficultyValues } from './rmg-schema'
import { pickSquadTemplate } from './object-variety'
import {
  decorRotation,
  tryPlaceAt,
  ZONE_BIOMES,
  type ConcreteSquadPlacement,
  type PlacementState,
  type ZonePlacement,
} from './zone-population'
import type { ZoneSpec } from './zone-graph'
//import {CLUSTER_MOUNTAIN_HEAVY_CHANCE} from "@/lib/rmg/zone-decoration.ts";

/** Every tile whose immediate (4-neighbor) cell belongs to a DIFFERENT zone
 *  — both sides of every zone-to-zone border on the whole map, regardless
 *  of whether that particular pair has a zone-graph edge (a road) between
 *  them. Only checks the E/S neighbor per tile (the standard "each adjacent
 *  pair counted once" trick), but adds BOTH sides of a differing pair, so
 *  the result is symmetric regardless of scan direction. */
export function computeAllBoundaryTiles(zoneIdByNode: number[], sizeX: number, sizeZ: number): Set<number> {
  const boundary = new Set<number>()
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const node = z * sizeX + x
      const zoneId = zoneIdByNode[node]
      if (x + 1 < sizeX && zoneIdByNode[node + 1] !== zoneId) { boundary.add(node); boundary.add(node + 1) }
      if (z + 1 < sizeZ && zoneIdByNode[node + sizeX] !== zoneId) { boundary.add(node); boundary.add(node + sizeX) }
    }
  }
  return boundary
}

export interface PathCrossing {
  /** The zone `path` steps INTO at this crossing. */
  enteringZone: number
  /** The tile just inside `enteringZone` — where a guard for this crossing
   *  would stand. */
  enteringNode: number
  /** The tile just inside the zone `path` is LEAVING — the other half of
   *  the gate buffer (a gate needs clearance on both sides). */
  exitingNode: number
  /** Index of `enteringNode` in the path. */
  index: number
}

/** Every real zone-to-zone crossing `path` makes, in path order — not just
 *  ones matching a specific declared (zoneA, zoneB) pair (see this file's
 *  own header comment on why that was too strict: a winding road commonly
 *  drifts through a third zone on the way from its own start to its own
 *  end, and that third zone's own entrance is just as real a gate as the
 *  path's declared endpoints). */
function findCrossings(path: number[], zoneIdByNode: number[]): PathCrossing[] {
  const crossings: PathCrossing[] = []
  for (let i = 1; i < path.length; i++) {
    const za = zoneIdByNode[path[i - 1]]
    const zb = zoneIdByNode[path[i]]
    if (za === zb) continue
    crossings.push({ enteringZone: zb, enteringNode: path[i], exitingNode: path[i - 1], index: i })
  }
  return crossings
}

/** The path tile to put the guard on: the first one, from the crossing on, whose neighbours on the path are not diagonal neighbours of each
 *  other. Where the road bends at the guard, the tile before it and the tile after it touch, and a hero steps from one to the other past the guard. */
function pickGuardNode(path: number[], crossing: PathCrossing, zoneIdByNode: number[], sizeX: number): number {
  for (let j = crossing.index; j <= Math.min(crossing.index + 3, path.length - 2); j++) {
    if (zoneIdByNode[path[j]] !== crossing.enteringZone) break
    const before = path[j - 1]
    const after = path[j + 1]
    if (Math.max(Math.abs((before % sizeX) - (after % sizeX)), Math.abs(Math.floor(before / sizeX) - Math.floor(after / sizeX))) >= 2) return path[j]
  }
  return crossing.enteringNode
}

/** Every tile within Chebyshev `radius` of any of `nodes` — the "keep this
 *  much breathing room open around the gate" buffer, excluded from the
 *  wall pass below regardless of which zone each buffer tile itself
 *  belongs to (a gate needs clearance on both sides to read as a real
 *  passage, not just a single unblocked tile in an otherwise solid wall). */
function gateBuffer(nodes: number[], sizeX: number, sizeZ: number, radius: number): Set<number> {
  const buffer = new Set<number>()
  for (const node of nodes) {
    const cx = node % sizeX
    const cz = Math.floor(node / sizeX)
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx
        const z = cz + dz
        if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
        buffer.add(z * sizeX + x)
      }
    }
  }
  return buffer
}

/** VCMI's own `monsters: weak/normal/strong/none` per-zone difficulty
 *  concept, adapted to a per-connection guard-strength control since this
 *  generator derives connections from the zone graph, not a per-zone
 *  template field. `'none'` skips this whole module's own work (no walls,
 *  no gate guards) — the safe, conservative default, since walling zone
 *  boundaries is a real structural change to every zone's own shape, not
 *  just a decoration density tweak. */
export type BoundaryGuardStrength = 'none' | 'normal' | 'strong' | 'very strong'

const DIFFICULTY_MULTIPLIER: Record<BoundaryGuardStrength, number> = { none: 0, normal: 1, strong: 1.5, 'very strong': 2.5 }

/** A zone boundary's own gate is a mandatory chokepoint on the way to
 *  anything past it — a real user request: it should never be trivial,
 *  regardless of how close to a player start it sits, so unlike a mine or
 *  treasure guard (see zone-guard-scatter.ts's own distance-scaled
 *  difficulty) this floors at `Impossible` rather than starting at `Easy`.
 *  Still climbs to `Lethal` for the deepest connections a ring topology
 *  produces at real player counts (2-8 players → depth 0-4ish). Not
 *  derived from real game data (there's no per-connection "guard" field to
 *  read the way VCMI's own template format has) — a reasonable
 *  topology-driven default, same spirit as `zone-population.ts`'s own
 *  flat-roll fallback for a mine with no real guard-value data. */
function depthToDifficultyLabel(depth: number): string {
  if (depth <= 3) return 'Impossible'
  return 'Lethal'
}

export interface FortifyZoneBoundariesOptions {
  sizeX: number
  sizeZ: number
  zones: ZoneSpec[]
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  /** Every road's own already-computed, already-smoothed path (roads AND
   *  the river — a river crossing a zone boundary is just as real a gate
   *  as a road doing it). Gates are derived from every REAL crossing any
   *  of these paths makes, not from the abstract zone-graph edge list (see
   *  this file's own header comment on why). */
  roadPaths: number[][]
  /** A multiplier per path (same order as `roadPaths`; paths past the end count 1) and per entered zone, for the guard value. */
  pathScale?: number[]
  zoneScale?: number[]
  /** All-pairs zone-graph hop distance (`zoneDistanceMatrix`'s own output)
   *  — used to compute each entered zone's own "depth" (how far from the
   *  nearest player zone) for guard-strength scaling. */
  zoneDistances: number[][]
  catalogById: Map<string, CatalogMapObject>
  mapObjects: CatalogMapObject[]
  /** Needed for the object-variety concrete-squad roll (`pickSquadTemplate`)
   *  — omit to always place `random-squad` placeholders instead. */
  catalog?: GameCatalog
  /** 0-1 chance a gate guard rolls a concrete `squads[]` army instead of a
   *  `random-squad` placeholder — the SAME option/semantics as
   *  `zone-population.ts`'s own `placeGuard`. No effect if `catalog` is
   *  omitted. */
  objectVariety?: number
  strength: BoundaryGuardStrength
  state: PlacementState
  rng: () => number
  /** Built-in ring layout (no imported template): gate-guard value rolls
   *  are replayed per zone kind (player/neutral) in crossing order, so
   *  equivalent entrances get equivalent guards (issue #254). Tile positions
   *  are unaffected. */
  symmetricZones?: boolean
  /** Classic mode's difficulty (game RMG schema values): border guard
   *  multiplier (on top of `strength`) and weekly growth. Omitted: unchanged. */
  difficulty?: RmgDifficultyValues
  /** Zone ids that became real islands (`islandLandmassByZone`'s own keys
   *  in generate-random-map.ts) — these zones' own boundary tiles are
   *  skipped entirely by the wall-placement loop below. Real bug confirmed
   *  2026-09-08: `zoneIdByNode` still reports an island zone's ORIGINAL,
   *  pre-shrink Voronoi boundary against its neighbors (only `tilesByZone`/
   *  `islandLandmassByZone` reflect the shrunk landmass — see generate-
   *  terrain.ts's own comment on this), so this pass was walling a
   *  boundary that's now mostly flooded moat, with no concept of "this
   *  zone is reached by portal, not a walkable gate." A wall placed near
   *  the portal's own tile (or simply enclosing the whole shrunk landmass
   *  with no gate, since gates are only ever cut for road/river crossings)
   *  could fully seal an island in — and the accessibility pass that runs
   *  afterward doesn't reopen it, it NUDGES the trapped portal object out
   *  to the nearest reachable tile instead, relocating it into a
   *  completely different, unrelated zone and leaving the island with no
   *  portal at all. An island's real security already comes from being
   *  surrounded by water — walling its notional leftover boundary serves
   *  no purpose and actively breaks its only access. Defaults to empty so
   *  a non-islands caller sees no behavior change. */
  islandZoneIds?: Set<number>
  /** Real bug confirmed 2026-09-09 (found while tracing why `zone-fauna.ts`'s
   *  fish placements kept failing — the actual root cause there turned out
   *  to be unrelated, see that investigation's own notes, but this was a
   *  real defect found along the way): the wall loop below had zero water
   *  awareness — it happily claimed `usedAnchors`/`blocked` on a zone-
   *  boundary tile that was already water (a lake can validly touch its own
   *  zone's boundary, since `scatterZoneWater` only scopes eligibility to
   *  ONE zone's tiles, not away from that zone's edges), wastefully placing
   *  a mountain/rock obstacle that `reclaimWaterCollisions` then has to
   *  notice and convert back to land. Skips a water tile entirely instead —
   *  never placed here, never wastefully claimed/reclaimed. Optional so a
   *  caller with no water pass (or `waterContent: 'none'`) sees no change. */
  waterNodes?: Set<number>
}

export interface FortifyZoneBoundariesResult {
  wallPlacements: ZonePlacement[]
  guardPlacements: ZonePlacement[]
  concreteSquads: ConcreteSquadPlacement[]
  /** The exact gate-crossing nodes (not the whole buffer) — hand these to
   *  `applyAccessibilityPass`'s own `mustBeReachable` param so a decorative
   *  wall obstacle elsewhere can never get nudged onto one by mistake. */
  gateNodes: Set<number>
}

// A gate is exactly its crossing tiles: the guard stands in a one-tile corridor, so a hero cannot walk round it. (A radius of 2 left a
// 5-wide opening around every gate with one guard in it.)
const GATE_BUFFER_RADIUS = 0

// Olden Era lets a hero step diagonally between two blocked tiles that only touch at a corner, so a wall one or two tiles thick leaks wherever
// its objects meet at a corner. Every tile within this many tiles of the zone border (either side) is walled: a band 2 + 2 * radius tiles thick.
export const WALL_BAND_RADIUS = 1

/** Zones with fewer tiles are not walled (see fortifyZoneBoundaries). */
const MIN_ZONE_SIZE_TO_WALL = 40

/** The tiles walled between zones: both sides of every border, `WALL_BAND_RADIUS` tiles further out. */
export function boundaryBand(zoneIdByNode: number[], sizeX: number, sizeZ: number): Set<number> {
  return thicken(computeAllBoundaryTiles(zoneIdByNode, sizeX, sizeZ), WALL_BAND_RADIUS, sizeX, sizeZ)
}

export interface BorderBandOptions {
  sizeX: number
  sizeZ: number
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  mapObjects: CatalogMapObject[]
  catalogById: Map<string, CatalogMapObject>
  state: PlacementState
  rng: () => number
  /** Tiles that stay clear: gates, roads, rivers. */
  keepOpen: ReadonlySet<number>
  waterNodes?: ReadonlySet<number>
  islandZoneIds?: ReadonlySet<number>
  /** The sorted decoration pools; built from `mapObjects` when a caller placing several layers does not share them. */
  bands?: BorderBands
}

/** Tiles that get no border object: kept open, water, an island zone (see fortifyZoneBoundaries) or a zone too small to wall. */
function borderSkip(options: BorderBandOptions): (node: number) => boolean {
  const { zoneIdByNode, keepOpen, waterNodes, islandZoneIds } = options
  const zoneTileCounts = new Map<number, number>()
  for (const zoneId of zoneIdByNode) zoneTileCounts.set(zoneId, (zoneTileCounts.get(zoneId) ?? 0) + 1)
  return (node) => {
    const zoneId = zoneIdByNode[node]
    return keepOpen.has(node) || !!waterNodes?.has(node) || !!islandZoneIds?.has(zoneId) || (zoneTileCounts.get(zoneId) ?? 0) < MIN_ZONE_SIZE_TO_WALL
  }
}

/** Runs a border pass with the open tiles (gates, roads, rivers) reserved, so no wall object's solid cells land on them: skipping the anchor alone let a large mountain's footprint close a gate. */
function keepingOpen<T>(state: PlacementState, keepOpen: ReadonlySet<number>, place: () => T): T {
  const before = state.terrainReserved
  state.terrainReserved = new Set([...(before ?? []), ...keepOpen])
  try { return place() } finally { state.terrainReserved = before }
}

/** The centre of every zone border: mostly large mountains mixed with small ones (zone-border-bands.ts). Gaps are plugged later by sealBoundaryBand. */
export function placeBorderCoreWall(options: BorderBandOptions): ZonePlacement[] {
  const { sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects, catalogById, state, rng } = options
  return keepingOpen(state, options.keepOpen, () => placeBorderCore({
    sizeX, sizeZ, zoneIdByNode, zoneBiome, catalogById, bands: options.bands ?? buildBorderBands(mapObjects, catalogById), state, rng,
    coreTiles: boundaryBand(zoneIdByNode, sizeX, sizeZ), skip: borderSkip(options),
  }))
}

/** The rings around the sealed core, outward: a blend of small mountains, hills and rocks into trees, logs and a few pools; then walkables with the smallest obstacles. */
export function placeBorderScenery(options: BorderBandOptions): ZonePlacement[] {
  const { sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects, catalogById, state, rng } = options
  const { blend, fringe } = ringWidths(sizeX, sizeZ)
  const depth = borderDepthField(computeAllBoundaryTiles(zoneIdByNode, sizeX, sizeZ), sizeX, sizeZ, WALL_BAND_RADIUS + blend + fringe)
  return keepingOpen(state, options.keepOpen, () => placeBorderRings({
    sizeX, sizeZ, zoneIdByNode, zoneBiome, catalogById, bands: options.bands ?? buildBorderBands(mapObjects, catalogById), state, rng,
    depth, coreRadius: WALL_BAND_RADIUS, skip: borderSkip(options),
  }))
}

/** `nodes` plus every tile within Chebyshev `radius` of one. */
function thicken(nodes: Set<number>, radius: number, sizeX: number, sizeZ: number): Set<number> {
  const out = new Set(nodes)
  for (const node of nodes) {
    const cx = node % sizeX
    const cz = Math.floor(node / sizeX)
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx
        const z = cz + dz
        if (x >= 0 && x < sizeX && z >= 0 && z < sizeZ) out.add(z * sizeX + x)
      }
    }
  }
  return out
}

/**
 * Walls every zone-to-zone boundary tile no real road/river ever crosses,
 * and places one value-budgeted guard at every real crossing any of them
 * make — see this file's own header comment for the full design. Returns
 * empty results immediately if `strength === 'none'` (the default), so a
 * caller doesn't need its own separate opt-out branch.
 */
export function fortifyZoneBoundaries(options: FortifyZoneBoundariesOptions): FortifyZoneBoundariesResult {
  const empty: FortifyZoneBoundariesResult = { wallPlacements: [], guardPlacements: [], concreteSquads: [], gateNodes: new Set() }
  if (options.strength === 'none') return empty

  const {
    sizeX, sizeZ, zones, zoneIdByNode, zoneBiome, roadPaths, zoneDistances,
    catalogById, mapObjects, catalog, objectVariety, strength, state, rng,
    islandZoneIds, waterNodes, symmetricZones = false, difficulty,
  } = options
  const playerKindSeed = Math.floor(rng() * 0x7fffffff)
  const neutralKindSeed = Math.floor(rng() * 0x7fffffff)
  const kindOf = new Map(zones.map((z) => [z.id, z.kind]))
  // A FRESH seeded stream per crossing (not one stream per zone): the number
  // and order of crossings a zone gets depends on road geometry, so a shared
  // sequence handed equivalent entrances different values (issue #255).
  const rollsFor = (zoneId: number): (() => number) => {
    if (!symmetricZones) return rng
    return createSeededRng(kindOf.get(zoneId) === 'player' ? playerKindSeed : neutralKindSeed)
  }

  const playerZoneIds = zones.filter((z) => z.kind === 'player').map((z) => z.id)
  const depthByZone = new Map<number, number>()
  for (const zone of zones) {
    let best = Infinity
    for (const playerId of playerZoneIds) best = Math.min(best, zoneDistances[zone.id][playerId])
    depthByZone.set(zone.id, Number.isFinite(best) ? best : 0)
  }

  const gateNodes = new Set<number>()
  const gateBufferAll = new Set<number>()
  const guardPlacements: ZonePlacement[] = []
  const concreteSquads: ConcreteSquadPlacement[] = []
  const multiplier = DIFFICULTY_MULTIPLIER[strength]
  const guardedNodes = new Set<number>()

  for (const [pathIndex, path] of roadPaths.entries()) {
    for (const crossing of findCrossings(path, zoneIdByNode)) {
      for (const n of gateBuffer([crossing.enteringNode, crossing.exitingNode], sizeX, sizeZ, GATE_BUFFER_RADIUS)) gateBufferAll.add(n)
      gateNodes.add(crossing.enteringNode)
      gateNodes.add(crossing.exitingNode)

      // One guard per distinct crossing TILE — a zone with two real
      // connections (the common case in this generator's own ring
      // topology) gets guarded at both, and a zone a road merely passes
      // through on the way elsewhere gets its own entrance guarded too,
      // exactly as real a chokepoint as any other.
      const guardNode = pickGuardNode(path, crossing, zoneIdByNode, sizeX)
      gateNodes.add(guardNode)
      if (guardedNodes.has(guardNode)) continue
      guardedNodes.add(guardNode)

      const roll = rollsFor(crossing.enteringZone)
      const depth = depthByZone.get(crossing.enteringZone) ?? 0
      const difficultyLabel = depthToDifficultyLabel(depth)
      const range = pickSquadRange([difficultyLabel], RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS, roll)
      const requestedValue = Math.round(randomInRange(range.min, range.max, roll) * multiplier * (difficulty?.borderGuardMultiplier ?? 1) * (options.pathScale?.[pathIndex] ?? 1) * (options.zoneScale?.[crossing.enteringZone] ?? 1))

      const biome = zoneBiome.get(crossing.enteringZone) ?? ZONE_BIOMES[0]
      const fraction = sampleFraction(biome, 0.7, roll)

      if (catalog && objectVariety !== undefined && roll() < objectVariety * GUARD_CONCRETE_SQUAD_CHANCE_SCALE) {
        const template = pickSquadTemplate(catalog, fraction, requestedValue, roll)
        if (template && !state.usedAnchors.has(guardNode)) {
          state.usedAnchors.add(guardNode)
          concreteSquads.push({ tempId: state.nextTempId++, sid: template.id, node: guardNode })
          continue
        }
      }
      if (tryPlaceAt('random-squad', guardNode, sizeX, sizeZ, catalogById, state)) {
        // A mandatory chokepoint should get harder if a player dawdles
        // rather than rushing it — real Olden Era RMG templates' own
        // `guardWeeklyIncrement` (0.10-0.20, seen repeatedly on treasure/
        // center zone connections) and a real `.map` survey this session
        // (`propRandomSquads.weeklyIncrementBonus` across `maps/*.map`,
        // 1339 rows: mostly 0, but a real ~7.5% minority uses 0.05-0.30)
        // both confirm this is real, shipped behavior this generator never
        // wrote before. A flat 50% roll (not every gate guard) — gate
        // guards are already a comparatively small slice of a map's total
        // guards, but a real regeneration/stats pass this session found
        // "every gate guard" still pushed the map-wide nonzero rate to
        // 45-75%, nowhere near the real minority — this roll brings it back
        // toward a genuine minority without losing the mechanic entirely.
        // With a Classic difficulty, the game's own per-level zone guard
        // growth replaces this roll (the roll still runs, keeping seeded
        // sequences unchanged).
        const rolledBonus = roll() < 0.5 ? 0.15 : undefined
        const weeklyIncrementBonus = difficulty ? difficulty.zoneGuardWeeklyIncrement : rolledBonus
        guardPlacements.push({ tempId: state.nextTempId++, sid: 'random-squad', node: guardNode, randomSquadOverrides: { requestedValue, fraction, weeklyIncrementBonus } })
      }
    }
  }

  // Wall pass — every zone-boundary tile on the WHOLE map (issue #210's own
  // Milestone 6 design note: this isn't scoped to graph edges, since a
  // zone's only intended entrances are its own road connections regardless
  // of which other zones it happens to be geometrically adjacent to) that
  // isn't inside a gate's own buffer and isn't already claimed by anything
  // else this generation pass placed. Never walls a zone smaller than
  // `MIN_ZONE_SIZE_TO_WALL` tiles at all — real testing on a genuinely
  // tiny 16×16/2-player map found a zone that small can be almost entirely
  // consumed by its own mine+dwelling+guard footprints, leaving so little
  // free boundary that walling it risks sealing it in with nothing
  // removable left for `repairSealedZones` (zone-validation.ts) to fix
  // afterward — cheaper to just not wall a zone that fragile in the first
  // place than to rely on repair catching every such case.

  // The centre of the border: mostly large mountains, mixed with small ones (zone-border-bands.ts). The islands' real security already comes
  // from the water around them and they are reached only by portal: walling their notional boundary could seal that portal in with no gate,
  // which the accessibility pass would then "fix" by moving the portal into an unrelated zone.
  const wallPlacements = placeBorderCoreWall({
    sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects, catalogById, state, rng, keepOpen: gateBufferAll, waterNodes, islandZoneIds,
  })

  return { wallPlacements, guardPlacements, concreteSquads, gateNodes }
}

export interface SealBoundaryBandOptions {
  sizeX: number
  sizeZ: number
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  mapObjects: CatalogMapObject[]
  catalogById: Map<string, CatalogMapObject>
  /** What a hero cannot walk onto right now (water, cliffs, the solid cells of every object placed so far). */
  isBlocked: (node: number) => boolean
  /** Tiles that must stay open: the gates and the roads and rivers through them. */
  keepOpen: Set<number>
  /** Anchor tiles of the objects that matter (mines, treasure, guards...), which a plug never shares a tile with. Decoration anchors are fine. */
  importantNodes: Set<number>
  islandZoneIds?: Set<number>
  state: PlacementState
  rng: () => number
  bands?: BorderBands
}

/**
 * Last step of the zone walls: plugs every tile of the wall band a hero could still walk on. The wall pass cannot see these, because
 * `state.blocked` also holds the free ring `tryPlaceAt` keeps around each object, and every gap it leaves is a way through (a hero steps
 * diagonally between two blocked tiles). Plugs are one-tile obstacles; the caller marks them decorative, so one that shuts in a
 * target is removed again by the accessibility pass.
 */
export function sealBoundaryBand(options: SealBoundaryBandOptions): ZonePlacement[] {
  const { sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects, catalogById, isBlocked, keepOpen, importantNodes, islandZoneIds, state, rng } = options
  const zoneTileCounts = new Map<number, number>()
  for (const zoneId of zoneIdByNode) zoneTileCounts.set(zoneId, (zoneTileCounts.get(zoneId) ?? 0) + 1)
  const bands = options.bands ?? buildBorderBands(mapObjects, catalogById)
  const plugsByBiome = new Map<number, string[]>()
  const plugsFor = (biome: BiomeId): string[] => {
    let plugs = plugsByBiome.get(biome)
    if (!plugs) { plugs = plugCandidates(bands, catalogById, biome); plugsByBiome.set(biome, plugs) }
    return plugs
  }
  const placements: ZonePlacement[] = []
  for (const node of boundaryBand(zoneIdByNode, sizeX, sizeZ)) {
    if (keepOpen.has(node) || isBlocked(node) || importantNodes.has(node) || state.reservedGuardTiles.has(node)) continue
    const zoneId = zoneIdByNode[node]
    if (islandZoneIds?.has(zoneId) || (zoneTileCounts.get(zoneId) ?? 0) < MIN_ZONE_SIZE_TO_WALL) continue
    const plugs = plugsFor(zoneBiome.get(zoneId) ?? ZONE_BIOMES[0])
    if (plugs.length === 0) continue
    const sid = plugs[Math.floor(rng() * plugs.length)]
    // Not tryPlaceAt: its blocked set is the very ring that hid this tile.
    state.usedAnchors.add(node)
    state.blocked.add(node)
    placements.push({ tempId: state.nextTempId++, sid, node, rotation: decorRotation(sid, catalogById, rng) })
  }
  return placements
}

export interface CloseBorderLeaksOptions {
  sizeX: number
  sizeZ: number
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  mapObjects: CatalogMapObject[]
  catalogById: Map<string, CatalogMapObject>
  /** What a hero cannot walk onto (water, cliffs, solid object cells). Copied; the caller's set is not changed. */
  blocked: Set<number>
  /** Tiles with a guard on them: a hero cannot pass them either, but they are not terrain. */
  guardNodes: Set<number>
  keepOpen: Set<number>
  importantNodes: Set<number>
  islandZoneIds?: Set<number>
  /** The gate guards already placed, to copy the nearest one's strength for an extra guard. */
  guardTemplates: { node: number; overrides: NonNullable<ZonePlacement['randomSquadOverrides']> }[]
  state: PlacementState
  rng: () => number
  bands?: BorderBands
}

export interface CloseBorderLeaksResult {
  plugs: ZonePlacement[]
  guards: ZonePlacement[]
  /** Leaks that could not be closed (every tile of the crossing is a gate, an object or a road with nothing to copy). */
  unclosed: number
}

// A zone counts as reachable through a component when it has this many tiles in it: a two-tile pocket between walls is not a way through.
const LEAK_MIN_ZONE_TILES = 12
const LEAK_MAX_ROUNDS = 400

/**
 * Last word on the zone walls. Whatever the earlier passes did (the accessibility pass deletes a wall to reach a stranded pickup, two
 * roads run side by side through one gate, a guard stands where the road bends...), this walks the finished map the way a hero does, 8
 * neighbours with guards in the way, and while one walkable area still spans two zones it closes a crossing: a plug on a free tile, or an
 * extra guard (strength copied from the nearest gate guard) on a road or gate tile. Each fix blocks one more tile, so it terminates.
 */
export function closeBorderLeaks(options: CloseBorderLeaksOptions): CloseBorderLeaksResult {
  const { sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects, catalogById, keepOpen, importantNodes, islandZoneIds, guardTemplates, state, rng } = options
  const result: CloseBorderLeaksResult = { plugs: [], guards: [], unclosed: 0 }
  if (guardTemplates.length === 0) return result
  const tileCount = sizeX * sizeZ
  const blocked = new Set(options.blocked)
  const guards = new Set(options.guardNodes)
  const zoneTileCounts = new Map<number, number>()
  for (const zoneId of zoneIdByNode) zoneTileCounts.set(zoneId, (zoneTileCounts.get(zoneId) ?? 0) + 1)
  const bands = options.bands ?? buildBorderBands(mapObjects, catalogById)
  const plugsByBiome = new Map<number, string[]>()
  const plugsFor = (biome: BiomeId): string[] => {
    let plugs = plugsByBiome.get(biome)
    if (!plugs) { plugs = plugCandidates(bands, catalogById, biome); plugsByBiome.set(biome, plugs) }
    return plugs
  }
  const walkable = (node: number): boolean => !blocked.has(node) && !guards.has(node)
  const taken = (node: number): boolean => importantNodes.has(node) || guards.has(node) || state.reservedGuardTiles.has(node)
  const canPlug = (node: number): boolean => {
    const zoneId = zoneIdByNode[node]
    return !keepOpen.has(node) && !taken(node) && !islandZoneIds?.has(zoneId) && (zoneTileCounts.get(zoneId) ?? 0) >= MIN_ZONE_SIZE_TO_WALL
      && plugsFor(zoneBiome.get(zoneId) ?? ZONE_BIOMES[0]).length > 0
  }
  const nearestGuard = (node: number) => {
    let best = guardTemplates[0]
    let bestD = Infinity
    for (const g of guardTemplates) {
      const d = (g.node % sizeX - node % sizeX) ** 2 + (Math.floor(g.node / sizeX) - Math.floor(node / sizeX)) ** 2
      if (d < bestD) { bestD = d; best = g }
    }
    return best
  }
  const skipped = new Set<number>()
  const component = new Int32Array(tileCount)
  for (let round = 0; round < LEAK_MAX_ROUNDS; round++) {
    component.fill(-1)
    const zonesIn: Map<number, number>[] = []
    for (let start = 0; start < tileCount; start++) {
      if (component[start] !== -1 || !walkable(start)) continue
      const id = zonesIn.length
      const zoneCount = new Map<number, number>()
      zonesIn.push(zoneCount)
      const stack = [start]
      component[start] = id
      while (stack.length > 0) {
        const cur = stack.pop() as number
        const zone = zoneIdByNode[cur]
        zoneCount.set(zone, (zoneCount.get(zone) ?? 0) + 1)
        const cx = cur % sizeX
        const cz = Math.floor(cur / sizeX)
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = cx + dx
            const z = cz + dz
            if ((dx === 0 && dz === 0) || x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
            const q = z * sizeX + x
            if (component[q] === -1 && walkable(q)) { component[q] = id; stack.push(q) }
          }
        }
      }
    }
    const leaking = new Set<number>()
    zonesIn.forEach((zoneCount, id) => { if ([...zoneCount.values()].filter((c) => c >= LEAK_MIN_ZONE_TILES).length >= 2) leaking.add(id) })
    if (leaking.size === 0) break
    const fixedComponents = new Set<number>()
    let fixedAny = false
    for (let a = 0; a < tileCount && fixedComponents.size < leaking.size; a++) {
      const id = component[a]
      if (id === -1 || !leaking.has(id) || fixedComponents.has(id) || skipped.has(a)) continue
      const ax = a % sizeX
      const az = Math.floor(a / sizeX)
      for (let dz = -1; dz <= 1 && !fixedComponents.has(id); dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = ax + dx
          const z = az + dz
          if ((dx === 0 && dz === 0) || x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
          const b = z * sizeX + x
          if (component[b] !== id || zoneIdByNode[b] === zoneIdByNode[a]) continue
          // Prefer closing the tile of a zone that is not the smaller side of a gate; any free one will do.
          const pick = canPlug(b) ? b : canPlug(a) ? a : null
          if (pick !== null) {
            const sid = plugsFor(zoneBiome.get(zoneIdByNode[pick]) ?? ZONE_BIOMES[0])[Math.floor(rng() * plugsFor(zoneBiome.get(zoneIdByNode[pick]) ?? ZONE_BIOMES[0]).length)]
            state.usedAnchors.add(pick)
            state.blocked.add(pick)
            blocked.add(pick)
            result.plugs.push({ tempId: state.nextTempId++, sid, node: pick, rotation: decorRotation(sid, catalogById, rng) })
          } else {
            const guardAt = !taken(b) ? b : !taken(a) ? a : null
            if (guardAt === null) { skipped.add(a); result.unclosed++; continue }
            state.usedAnchors.add(guardAt)
            guards.add(guardAt)
            result.guards.push({ tempId: state.nextTempId++, sid: 'random-squad', node: guardAt, randomSquadOverrides: { ...nearestGuard(guardAt).overrides } })
          }
          fixedComponents.add(id)
          fixedAny = true
          break
        }
      }
    }
    if (!fixedAny) break
  }
  return result
}
