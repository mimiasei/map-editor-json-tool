// ─── Roads and rivers on a map somebody already started ──────────────────────
// The generator routes roads between zone anchors along its zone graph. A hand-made map has no graph, so roads here join what is actually on the map:
// the cities form the main (stone) network and mines and dwellings get dirt spurs to the nearest road. Rivers reuse the generator's own river carver
// with a terrain built from the map. Existing roads and rivers stay as they are; new ones may join them.

import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { buildFuzzyObstaclePools } from '@/lib/map-grid/fuzzy-obstacle'
import { classifyRiverNode, deriveRealShapeCode } from '@/lib/map-grid/river-shape'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { sidBiome, violatesIsolation } from './biome-isolation'
import { createWindingCost, nearestNode, shortestPath, smoothPath } from './zone-connections'
import { carveRivers, waterfallShapeCode, type RiverRoute, type RiverTerrain } from './zone-rivers'
import { decorRotation, tryPlaceAt, type PlacementState, type ZonePlacement } from './zone-population'
import { DEFAULT_RIVER_CLIFF_CLEARANCE, DEFAULT_RIVER_CONFLUENCE_CHANCE, DEFAULT_RIVER_MEANDER, DEFAULT_RIVER_MOUTH_WIDENING } from './rmg-tuning'

const STONE_ROAD = 2
const DIRT_ROAD = 1
/** A spur longer than this to reach a mine or dwelling is not worth a road. */
const MAX_SPUR_LENGTH = 35
/** Share of spurs laid as stone instead of dirt, like the generator's stoneRoadChance. */
const SPUR_STONE_CHANCE = 0.35
const ROAD_SMOOTH_WINDOW = 12
/** A road end facing into the fill area joins a road inside it when that is at most this many tiles away. */
const STUB_REACH = 14

export interface RoadPoint {
  sid: string
  node: number
  rotation?: number
}

export interface RoadOptions {
  sizeX: number
  sizeZ: number
  rng: () => number
  catalogById: Map<string, CatalogMapObject>
  /** Everything a road cannot cross, existing road tiles included (they are lifted out of it here). */
  blocked: ReadonlySet<number>
  existingRoads: ReadonlyMap<number, number>
  /** Cities: joined into one stone network. */
  cities: RoadPoint[]
  /** Mines and dwellings: each gets a spur with `spurChance`. */
  spurPoints: RoadPoint[]
  spurChance: number
  /** Beautify: a shorter reach than the generator's and no stone spurs (default: MAX_SPUR_LENGTH, SPUR_STONE_CHANCE). */
  maxSpurLength?: number
  spurStoneChance?: number
  /** Fill area: road ends just outside the area that face into it (see `findStubs`); each is joined to the best other one through the free ground (see `stubPairs`). */
  stubs?: Stub[]
  /** The road tiles already inside the area: a stub that has no partner joins the nearest of these when one is close. */
  stubGoals?: ReadonlySet<number>
}

/** A free tile to start a road from: an entrance cell of the object (the game's own roads end there), else its own tile. */
function entranceOf(point: RoadPoint, options: Pick<RoadOptions, 'sizeX' | 'sizeZ' | 'catalogById'>, blocked: ReadonlySet<number>): number {
  const { sizeX, sizeZ, catalogById } = options
  const cells = computeFootprintTiles(catalogById.get(point.sid), point.node % sizeX, Math.floor(point.node / sizeX), point.rotation)
  for (const cell of cells) {
    if (cell.value !== 2 || cell.x < 0 || cell.x >= sizeX || cell.z < 0 || cell.z >= sizeZ) continue
    const node = cell.z * sizeX + cell.x
    if (!blocked.has(node)) return node
  }
  return point.node
}

const DIRS4: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]

/** A line end that points into the area: the tile, and the direction (one step) the line would go on in. `inside`: the end is itself in the area. */
export interface Stub { node: number; dx: number; dz: number; inside: boolean }

/**
 * The loose ends of a road or river at a selected area, of two kinds:
 *  - a `line` tile outside the area, next to an area tile that carries no line, where the line either ends (one neighbour) or heads straight on into the area
 *    (the tile opposite the area is part of it too); a line running along the border is not one;
 *  - a `line` tile inside the area that has exactly one neighbour: a road or river that comes in from outside and stops somewhere in the area.
 */
export function findStubs(line: ReadonlySet<number>, mask: Uint8Array, sizeX: number, sizeZ: number): Stub[] {
  const stubs: Stub[] = []
  const inGrid = (x: number, z: number): boolean => x >= 0 && x < sizeX && z >= 0 && z < sizeZ
  for (const node of line) {
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    const joined = DIRS4.filter(([dx, dz]) => inGrid(x + dx, z + dz) && line.has(node + dz * sizeX + dx))
    if (mask[node]) {
      if (joined.length === 1) stubs.push({ node, dx: -joined[0][0], dz: -joined[0][1], inside: true })
      continue
    }
    const heading = DIRS4.find(([dx, dz]) => {
      if (!inGrid(x + dx, z + dz)) return false
      const into = node + dz * sizeX + dx
      if (!mask[into] || line.has(into)) return false
      return joined.length === 1 || line.has(node - dz * sizeX - dx)
    })
    if (heading) stubs.push({ node, dx: heading[0], dz: heading[1], inside: false })
  }
  return stubs
}

/**
 * What it costs to join two stubs into one line, or Infinity when they cannot be two halves of one. A line is continuous when it goes straight on, so the cost is
 * the distance made longer by how far each end has to turn from the straight line between them. Two ends that face the same way (both coming in from one side)
 * are never a pair, and neither are two ends on the same tile or the next (one wide line).
 */
function joinCost(a: Stub, b: Stub, sizeX: number): number {
  if (a.dx * b.dx + a.dz * b.dz > 0) return Infinity
  const vx = (b.node % sizeX) - (a.node % sizeX)
  const vz = Math.floor(b.node / sizeX) - Math.floor(a.node / sizeX)
  const d = Math.hypot(vx, vz)
  if (d < 2) return Infinity
  return d * (1 + (1 - (a.dx * vx + a.dz * vz) / d) + (1 - (-b.dx * vx - b.dz * vz) / d))
}

/** Leaving a stub without a partner costs more than any pair, so as many stubs as possible are joined. */
const UNPAIRED_COST = 1000
/** Up to this many stubs are matched exactly; beyond it the cheapest pairs are taken one by one. */
const EXACT_MATCH_LIMIT = 16
/** At most this many routes are tried per set of stubs; each try is a search over the map. */
const MAX_STUB_TRIES = 40

/** The cheapest way to split the stubs into pairs (some may stay single): parallel lines pair straight across, not with their neighbour or the nearest corner. */
function bestMatching(stubs: Stub[], sizeX: number, banned: ReadonlySet<string>): [Stub, Stub][] {
  const n = stubs.length
  const cost = (i: number, j: number): number => banned.has(`${stubs[i].node}-${stubs[j].node}`) ? Infinity : joinCost(stubs[i], stubs[j], sizeX)
  if (n > EXACT_MATCH_LIMIT) {
    const all: { i: number; j: number; c: number }[] = []
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const c = cost(i, j); if (c < Infinity) all.push({ i, j, c }) }
    const used = new Set<number>()
    const out: [Stub, Stub][] = []
    for (const { i, j } of all.sort((p, q) => p.c - q.c)) if (!used.has(i) && !used.has(j)) { used.add(i); used.add(j); out.push([stubs[i], stubs[j]]) }
    return out
  }
  const full = (1 << n) - 1
  const best = new Float64Array(full + 1).fill(-1)
  const pick = new Int8Array(full + 1)
  const solve = (done: number): number => {
    if (done === full) return 0
    if (best[done] >= 0) return best[done]
    let i = 0
    while (done & (1 << i)) i++
    let bestCost = UNPAIRED_COST + solve(done | (1 << i))
    let choice = -1
    for (let j = i + 1; j < n; j++) {
      if (done & (1 << j)) continue
      const c = cost(i, j)
      if (c === Infinity) continue
      const total = c + solve(done | (1 << i) | (1 << j))
      if (total < bestCost) { bestCost = total; choice = j }
    }
    best[done] = bestCost
    pick[done] = choice
    return bestCost
  }
  solve(0)
  const out: [Stub, Stub][] = []
  for (let done = 0; done !== full;) {
    let i = 0
    while (done & (1 << i)) i++
    const j = pick[done]
    if (j >= 0) { out.push([stubs[i], stubs[j]]); done |= (1 << i) | (1 << j) } else done |= 1 << i
  }
  return out
}

/**
 * Joins the stubs in pairs: the best matching first; a route that turns out blocked is struck from the matching and the stubs still open are matched again, until
 * every stub that can reach a partner has one. `join` tries one route and says whether it was laid.
 */
function joinStubs(stubs: Stub[], sizeX: number, join: (a: number, b: number) => boolean): Set<number> {
  const paired = new Set<number>()
  const banned = new Set<string>()
  let open = [...stubs]
  let tries = 0
  while (open.length > 1 && tries < MAX_STUB_TRIES) {
    const plan = bestMatching(open, sizeX, banned)
    let failed = false
    for (const [a, b] of plan) {
      if (++tries > MAX_STUB_TRIES) break
      if (join(a.node, b.node)) { paired.add(a.node); paired.add(b.node) } else { banned.add(`${a.node}-${b.node}`); failed = true }
    }
    open = open.filter((st) => !paired.has(st.node))
    if (!failed) break
  }
  return paired
}

/** The new road tiles (id per node); tiles that already carry a road are left out. */
export function layRoads(options: RoadOptions): Map<number, number> {
  const { sizeX, sizeZ, rng, existingRoads, cities, spurPoints, spurChance } = options
  const blocked = new Set(options.blocked)
  for (const node of existingRoads.keys()) blocked.delete(node)

  const added = new Map<number, number>()
  const network = new Set<number>(existingRoads.keys())

  const lay = (from: number, goals: ReadonlySet<number>, roadId: number, maxLength: number): boolean => {
    if (goals.has(from)) return true
    const goalNode = nearestNode(goals, from, sizeX)
    if (goalNode === null) return false
    const path = shortestPath(sizeX, sizeZ, from, goals, blocked, createWindingCost(sizeX, from, goalNode, rng))
    if (!path || path.length > maxLength) return false
    // The junction tile already carries the road it joins (it is in `network`, so it is not repainted); the new stretch keeps its own material.
    for (const node of smoothPath(path, sizeX, blocked, ROAD_SMOOTH_WINDOW)) {
      if (!network.has(node)) added.set(node, roadId)
      network.add(node)
    }
    return true
  }

  const towns = cities.map((c) => entranceOf(c, options, blocked))
  if (towns.length > 0) {
    // Nearest-first: each city joins the road laid so far (the first one only has to exist).
    const joined = new Set<number>(network)
    if (joined.size === 0) joined.add(towns[0])
    const remaining = towns.slice(joined.has(towns[0]) && network.size === 0 ? 1 : 0)
    while (remaining.length > 0) {
      let best = 0
      let bestDistance = Infinity
      remaining.forEach((town, i) => {
        const near = nearestNode(joined, town, sizeX)
        const d = near === null ? 0 : (near % sizeX - town % sizeX) ** 2 + (Math.floor(near / sizeX) - Math.floor(town / sizeX)) ** 2
        if (d < bestDistance) { bestDistance = d; best = i }
      })
      const town = remaining.splice(best, 1)[0]
      if (lay(town, joined, STONE_ROAD, Infinity)) for (const node of network) joined.add(node)
      joined.add(town)
    }
  }

  // Road ends facing into the area run through it to each other, over free ground only (the roads outside are walls here, or the path would just follow them).
  // Roads may cross: a crossing is a junction.
  let paired = new Set<number>()
  if (options.stubs && options.stubs.length > 1) {
    const walls = new Set(blocked)
    for (const node of existingRoads.keys()) walls.add(node)
    paired = joinStubs(options.stubs, sizeX, (a, b) => {
      walls.delete(a)
      walls.delete(b)
      const path = shortestPath(sizeX, sizeZ, a, new Set([b]), walls, createWindingCost(sizeX, a, b, rng))
      walls.add(a)
      walls.add(b)
      if (!path) return false
      const roadId = existingRoads.get(a) ?? DIRT_ROAD
      for (const node of smoothPath(path, sizeX, walls, ROAD_SMOOTH_WINDOW)) {
        if (!network.has(node)) added.set(node, roadId)
        network.add(node)
      }
      return true
    })
  }

  // A road end outside the area without a partner reaches for a road inside it, when one is close.
  if (options.stubs && options.stubGoals && options.stubGoals.size > 0) {
    for (const a of options.stubs) if (!paired.has(a.node) && !a.inside) lay(a.node, options.stubGoals, existingRoads.get(a.node) ?? DIRT_ROAD, STUB_REACH)
  }

  const spurs = spurPoints.filter(() => rng() < spurChance)
  for (const point of spurs) {
    if (network.size === 0) break
    lay(entranceOf(point, options, blocked), network, rng() < (options.spurStoneChance ?? SPUR_STONE_CHANCE) ? STONE_ROAD : DIRT_ROAD, options.maxSpurLength ?? MAX_SPUR_LENGTH)
  }
  return added
}

export interface RiverOptions {
  sizeX: number
  sizeZ: number
  rng: () => number
  catalog: GameCatalog
  catalogById: Map<string, CatalogMapObject>
  state: PlacementState
  /** Biome of each tile (the map's tilesMap). */
  tileBiome: number[]
  levels: number[]
  climbs: number[]
  waterNodes: Set<number>
  wallNodes: Set<number>
  roadNodes: Set<number>
  /** Existing river tiles; the new ones are added to it. */
  riverNodes: Set<number>
  count: number
}

export interface RiverResult {
  changes: { node: number; s: number; isWaterfall?: boolean }[]
  placements: ZonePlacement[]
  tiles: number
}

export function carveRiversOnMap(options: RiverOptions): RiverResult {
  const { sizeX, sizeZ, rng, catalog, catalogById, state, tileBiome, levels, climbs, waterNodes, wallNodes, roadNodes, riverNodes, count } = options
  const pools = buildFuzzyObstaclePools(catalog.mapObjects)
  const poolsBySize = (biome: BiomeId, size: 2 | 3): string[] => pools[biome].pools.filter((sid) => catalogById.get(sid)?.sizeX === size && catalogById.get(sid)?.sizeZ === size)
  const result: RiverResult = { changes: [], placements: [], tiles: 0 }

  // The ground around a spot allows an object only if its biome is not isolated from the tiles under and next to it.
  const groundAllows = (sid: string | undefined, node: number): boolean => {
    if (!sid) return false
    const objectBiome = sidBiome(sid, catalogById)
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) if (violatesIsolation(objectBiome, tileBiome[node + oz * sizeX + ox])) return false
    return true
  }
  const terrain: RiverTerrain = {
    sizeX, sizeZ, levels, climbs, water: waterNodes, wallNodes, roadNodes, riverNodes, usedAnchors: state.usedAnchors,
    // Roads can be crossed, everything else that blocks cannot.
    blocked: { has: (n: number) => state.blocked.has(n) && !roadNodes.has(n) },
    sourceOk: (node) => groundAllows(pools[tileBiome[node] as BiomeId]?.mountains[0], node),
    poolMouth: (anchor, size) => groundAllows(poolsBySize(tileBiome[anchor] as BiomeId, size)[0], anchor),
  }

  const paint = (route: RiverRoute): void => {
    for (const node of route.path) riverNodes.add(node)
    for (const node of route.widening ?? []) riverNodes.add(node)
    for (const { node } of route.mouthWater ?? []) riverNodes.add(node)
    const changes = [...route.path, ...(route.widening ?? []), ...(route.joinsAt !== undefined ? [route.joinsAt] : [])].map((node, i) => {
      if (i === route.waterfallIndex) return { node, s: waterfallShapeCode(node, route.path[i - 1], sizeX), isWaterfall: true }
      return { node, s: deriveRealShapeCode(classifyRiverNode(node, riverNodes, sizeX, sizeZ).dirs) }
    })
    for (const { node, upstream } of route.mouthWater ?? []) changes.push({ node, s: waterfallShapeCode(node, upstream, sizeX), isWaterfall: true })
    result.changes.push(...changes)
    result.tiles += route.path.length + (route.widening?.length ?? 0)
  }

  // A mountain (cluster) at the source, as in the generator: the river has to come from somewhere.
  const placeMountains = (node: number, cluster: number): void => {
    const biome = tileBiome[node] as BiomeId
    const sids = pools[biome]?.mountains ?? []
    if (sids.length === 0) return
    let placed = 0
    for (let ring = 0; ring <= 3 && placed < cluster; ring++) {
      for (let dz = -ring; dz <= ring && placed < cluster; dz++) {
        for (let dx = -ring; dx <= ring && placed < cluster; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue
          const x = (node % sizeX) + dx
          const z = Math.floor(node / sizeX) + dz
          if (x < 1 || z < 1 || x >= sizeX - 1 || z >= sizeZ - 1) continue
          const sid = sids[Math.floor(rng() * sids.length)]
          const at = z * sizeX + x
          if (riverNodes.has(at) || !tryPlaceAt(sid, at, sizeX, sizeZ, catalogById, state)) continue
          result.placements.push({ tempId: state.nextTempId++, sid, node: at, rotation: decorRotation(sid, catalogById, rng) })
          placed++
        }
      }
    }
  }

  carveRivers(terrain, count, rng, DEFAULT_RIVER_MEANDER, (route) => {
    if (route.poolAnchor !== undefined && route.poolSize !== undefined) {
      const sids = poolsBySize(tileBiome[route.poolAnchor] as BiomeId, route.poolSize)
      const sid = sids[Math.floor(rng() * sids.length)]
      if (sid && tryPlaceAt(sid, route.poolAnchor, sizeX, sizeZ, catalogById, state)) result.placements.push({ tempId: state.nextTempId++, sid, node: route.poolAnchor, rotation: decorRotation(sid, catalogById, rng) })
    }
    paint(route)
    if (route.waterfallIndex !== null || route.mountainSource) placeMountains(route.path[0], route.mountainSource ? 2 + Math.floor(rng() * 2) : 1)
  }, () => true, DEFAULT_RIVER_CLIFF_CLEARANCE, DEFAULT_RIVER_MOUTH_WIDENING, DEFAULT_RIVER_CONFLUENCE_CHANCE)
  return result
}

/**
 * Fill area: rivers that run up to the area from outside are joined to each other through it. Each pair's path avoids water, cliffs, objects and the other
 * river tiles; the stub tiles themselves are repainted (their shape now has a neighbour inside). Which end is the source and which the mouth is not known,
 * so no waterfall is made. Returns the tile changes and the new river tiles (added to `riverNodes`).
 */
export function continueRivers(o: {
  sizeX: number; sizeZ: number; rng: () => number; stubs: Stub[]; blocked: ReadonlySet<number>; riverNodes: Set<number>; waterNodes: ReadonlySet<number>; wallNodes: ReadonlySet<number>
}): { changes: { node: number; s: number }[]; tiles: number } {
  const { sizeX, sizeZ, rng, riverNodes } = o
  const walls = new Set<number>([...o.blocked, ...o.waterNodes, ...o.wallNodes, ...riverNodes])
  const changes: { node: number; s: number }[] = []
  let tiles = 0
  joinStubs(o.stubs, sizeX, (a, b) => {
    walls.delete(a)
    walls.delete(b)
    const path = shortestPath(sizeX, sizeZ, a, new Set([b]), walls, createWindingCost(sizeX, a, b, rng))
    walls.add(a)
    walls.add(b)
    if (!path) return false
    // A river that has to wander far to meet its other end is not a continuation of it.
    const crow = Math.max(Math.abs((a % sizeX) - (b % sizeX)), Math.abs(Math.floor(a / sizeX) - Math.floor(b / sizeX)))
    if (path.length > crow * 3 + 20) return false
    for (const node of path) { if (!riverNodes.has(node)) tiles++; riverNodes.add(node); walls.add(node) }
    for (const node of path) changes.push({ node, s: deriveRealShapeCode(classifyRiverNode(node, riverNodes, sizeX, sizeZ).dirs) })
    return true
  })
  return { changes, tiles }
}
