// ─── RMG natural rivers ──────────────────────────────────────────────────────
// A river starts at a mountain on a hill, runs off the hill once (a
// waterfall), then follows level ground to a lake, the sea or the map edge —
// preferably a real body of water (MIN_MOUTH_WATER_TILES), not a puddle.
// It never climbs and never crosses another hill or a ramp. Without a hill
// big enough to hold a source, a lowland river runs from a lake shore or
// the map edge to another lake or edge. A third kind starts on level ground at
// a spot where a cluster of mountains is placed (VCMI lets any mountain obstacle
// be a source): it runs to the map edge or a big lake like a hill river, minus
// the waterfall.
//
// As in hand-drawn maps, a river rises from UNDER its mountain (the first mountain
// covers the source tile) and ends IN its mouth: on a water tile (one tile, or a
// three-tile delta along a straight shore) or on a cell of a decorative 3×3 pool.
//
// Waterfall format, from the game's official maps: `isWaterfall` sits on the
// LOWER tile right after the drop, and its `s` is the direction toward the
// higher (upstream) tile — z+1 → 2, z−1 → 1, x−1 → 3, x+1 → 4 — instead of
// the usual connectivity bitmask (river-shape.ts).

import { MinHeap } from './zone-connections'
import { DEFAULT_RIVER_CLIFF_CLEARANCE, DEFAULT_RIVER_CONFLUENCE_CHANCE, DEFAULT_RIVER_MOUTH_WIDENING } from './rmg-tuning'

export interface RiverTerrain {
  sizeX: number
  sizeZ: number
  /** Per-tile level: 1 hill, 0 ground, −1 valley/water. */
  levels: number[]
  /** Per-tile ramp marker (> 0 = ramp). */
  climbs: number[]
  water: Set<number>
  /** Tiles nothing may cross (objects, elevation walls, water). */
  blocked: { has(node: number): boolean }
  usedAnchors: Set<number>
  /** Elevation wall tiles — blocked, but a river may leave its own source
   *  hill over one (that's the waterfall's top). */
  wallNodes: Set<number>
  /** Crossable, but avoided (a river shouldn't run along a road). */
  roadNodes: Set<number>
  /** Tiles already carrying a river — a new river never enters or touches
   *  them (touching rivers would merge their shape codes). */
  riverNodes: Set<number>
  /** Level-0 tiles closer than this (4-neighbour steps) to a hill or elevation
   *  wall are off limits — a river along a cliff foot gets a waterfall on
   *  every wall tile. Only the first steps after the source hill's drop may
   *  stay closer, and only while moving away. 0/unset: no rule. */
  cliffClearance?: number
  /** Set while routing a tributary: a tile that may touch an existing river
   *  as this river's LAST tile (a confluence). Such a tile ends the river. */
  joinTile?: (node: number) => boolean
  /** Whether a decorative pool of this size (2 = 2×2, anchored at its top-left
   *  cell; 3 = 3×3, anchored at its centre) may be placed with this anchor: the
   *  zone's biome has one and the ground around allows it. Unset: rivers never
   *  end in a pool. */
  poolMouth?: (anchor: number, size: 2 | 3) => boolean
  /** Whether a river may start on this tile: its source mountain can stand on
   *  the ground around it (biome isolation). Unset: any free tile. */
  sourceOk?: (node: number) => boolean
}

export interface RiverRoute {
  path: number[]
  /** Index in `path` of the first tile below the hill, or null. */
  waterfallIndex: number | null
  /** Extra side tiles that make the lower course wider (see `widenMouth`);
   *  each touches exactly one tile of `path`. */
  widening?: number[]
  /** Tile of an existing river this one flows into (a confluence): it gains a
   *  third neighbour, so the caller must repaint its shape code. */
  joinsAt?: number
  /** The river starts at a free spot on level ground: the caller places a
   *  cluster of mountains there. */
  mountainSource?: boolean
  /** Water tiles the river runs into after its last land tile, each with the
   *  tile it flows in from. They are painted like a waterfall tile pointing
   *  upstream — the way the map editor draws a river entering water. */
  mouthWater?: { node: number; upstream: number }[]
  /** Anchor and size (2 or 3) of the pool the river ends in: its last tile is a
   *  cell of that pool, the caller places the pool. */
  poolAnchor?: number
  poolSize?: 2 | 3
}

const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
/** Entering a road tile from a non-road one: a crossing, cheap. */
const ROAD_COST = 4
/** Stepping from one road tile to the next: running ALONG a road, so a river
 *  crosses a road at a right angle instead (VCMI charges the same, +1000). */
const ROAD_ALONG_COST = 40
const EDGE_COST = 2
const WALL_COST = 2
/** Extra cost per hill tile, so the river leaves its hill soon and most of
 *  it runs on level ground. */
const HILL_COST = 1.5

const rampGapCache = new WeakMap<number[], Uint8Array>()

/** Tiles on or next to a ramp (8 neighbours): a river keeps a one-tile gap around every ramp. */
function nearRamp(t: RiverTerrain): Uint8Array {
  const cached = rampGapCache.get(t.climbs)
  if (cached) return cached
  const { sizeX, sizeZ, climbs } = t
  const near = new Uint8Array(sizeX * sizeZ)
  for (let n = 0; n < climbs.length; n++) {
    if (!(climbs[n] > 0)) continue
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (x + dx >= 0 && x + dx < sizeX && z + dz >= 0 && z + dz < sizeZ) near[(z + dz) * sizeX + x + dx] = 1
      }
    }
  }
  rampGapCache.set(t.climbs, near)
  return near
}

const cliffDistCache = new WeakMap<number[], Map<number, Uint8Array>>()

/** Per-tile 4-neighbour distance to the nearest hill (level ≥ 1) or elevation
 *  wall tile, capped at `cap` (hill/wall tiles themselves are 0). */
function cliffDistances(t: RiverTerrain, cap: number): Uint8Array {
  let byCap = cliffDistCache.get(t.levels)
  if (!byCap) { byCap = new Map(); cliffDistCache.set(t.levels, byCap) }
  const cached = byCap.get(cap)
  if (cached) return cached
  const { sizeX, sizeZ, levels } = t
  const dist = new Uint8Array(sizeX * sizeZ).fill(cap)
  let frontier: number[] = []
  for (let n = 0; n < levels.length; n++) {
    if (levels[n] >= 1 || t.wallNodes.has(n)) { dist[n] = 0; frontier.push(n) }
  }
  for (let d = 1; d < cap && frontier.length > 0; d++) {
    const next: number[] = []
    for (const n of frontier) {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (const [dx, dz] of DIRS) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
        const m = nz * sizeX + nx
        if (dist[m] > d) { dist[m] = d; next.push(m) }
      }
    }
    frontier = next
  }
  byCap.set(cap, dist)
  return dist
}

/** Smooth 2D value noise in 0..1: random values on a grid of `cell` tiles, smoothstep-interpolated between them. Returns the value at a tile; only the grid is
 *  drawn up front (a river search visits a small part of a big map, so the rest is never computed). */
function valueNoise(sizeX: number, sizeZ: number, cell: number, rng: () => number): (x: number, z: number) => number {
  const gx = Math.ceil(sizeX / cell) + 2
  const gz = Math.ceil(sizeZ / cell) + 2
  const grid = Array.from({ length: gx * gz }, () => rng())
  const smooth = (t: number): number => t * t * (3 - 2 * t)
  return (x, z) => {
    const fz = z / cell
    const iz = Math.floor(fz)
    const tz = smooth(fz - iz)
    const fx = x / cell
    const ix = Math.floor(fx)
    const tx = smooth(fx - ix)
    const top = grid[iz * gx + ix] + (grid[iz * gx + ix + 1] - grid[iz * gx + ix]) * tx
    const bottom = grid[(iz + 1) * gx + ix] + (grid[(iz + 1) * gx + ix + 1] - grid[(iz + 1) * gx + ix]) * tx
    // Float32 like the table it replaces, so the river costs (and so the rivers) are exactly what they were.
    return Math.fround(top + (bottom - top) * tz)
  }
}

/** The per-tile extra cost that makes rivers wind: two octaves of smooth
 *  noise (bends every ~5-12 tiles). The cheapest route follows the noise's
 *  valleys around its ridges, so a stronger `meander` (0-1) means taller
 *  ridges and bigger detours. */
function meanderField(sizeX: number, sizeZ: number, meander: number, rng: () => number): (node: number) => number {
  const coarse = valueNoise(sizeX, sizeZ, 12, rng)
  const fine = valueNoise(sizeX, sizeZ, 5, rng)
  const amplitude = 0.3 + 6 * meander
  // One random draw per tile, in tile order, as before (the rest of the generation continues from the same random stream).
  const jitter = new Float64Array(sizeX * sizeZ)
  for (let i = 0; i < jitter.length; i++) jitter[i] = 0.1 * rng()
  return (node) => Math.fround(amplitude * (0.65 * coarse(node % sizeX, Math.floor(node / sizeX)) + 0.35 * fine(node % sizeX, Math.floor(node / sizeX))) + jitter[node])
}

interface SearchScratch {
  stamp: number
  dist: Float64Array
  prev: Int32Array
  steps: Int32Array
  lowSteps: Int32Array
  /** `seen[state] === stamp`: the state has a distance in this search. */
  seen: Uint32Array
  /** `closed[state] === stamp`: the state is settled in this search. */
  closed: Uint32Array
}
let searchScratchTables: SearchScratch | null = null

/** The state tables of `routeRiver`, grown when a bigger map needs more. Reusing them saves allocating and clearing tens of megabytes per search on a big map. */
function searchScratch(size: number): SearchScratch {
  if (!searchScratchTables || searchScratchTables.dist.length < size) {
    searchScratchTables = { stamp: 0, dist: new Float64Array(size), prev: new Int32Array(size), steps: new Int32Array(size), lowSteps: new Int32Array(size), seen: new Uint32Array(size), closed: new Uint32Array(size) }
  }
  return searchScratchTables
}

/** Lowest-cost river from `start` to the first tile satisfying `isGoal` at
 *  least `minLength` tiles long. Steps never go up a level; level ≥ 1 tiles
 *  are only allowed inside `sourceHill` (null: none at all); valleys, water,
 *  ramps, anchors and blocked tiles are never entered (except the source
 *  hill's own walls). A turn costs extra, so the path doesn't zig-zag. */
export function routeRiver(
  t: RiverTerrain, start: number, sourceHill: Set<number> | null,
  isGoal: (node: number, arrivalDir?: number) => boolean, minLength: number, rng: () => number, minLowLength = 0, meander = 0.6,
  /** Overrides for a meander leg: its own turn cost, and an extra per-tile cost. */
  leg?: { turnCost: number; extraCost: (node: number) => number },
): RiverRoute | null {
  const { sizeX, sizeZ, levels } = t
  const noiseAt = meanderField(sizeX, sizeZ, meander, rng)
  const clearance = t.cliffClearance ?? 0
  const cliffDist = clearance > 0 ? cliffDistances(t, clearance) : null
  // A turn costs extra so the path doesn't zig-zag; less so when winding.
  const turnCost = leg?.turnCost ?? 0.4 - 0.3 * meander
  const nearRiver = (n: number): boolean => {
    if (t.riverNodes.has(n)) return true
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    for (const [dx, dz] of DIRS) {
      const nx = x + dx
      const nz = z + dz
      if (nx >= 0 && nx < sizeX && nz >= 0 && nz < sizeZ && t.riverNodes.has(nz * sizeX + nx)) return true
    }
    return false
  }
  const ramps = nearRamp(t)
  const anyRiver = t.riverNodes.size > 0
  const allowed = (from: number, to: number, lowSoFar: number): boolean => {
    const level = levels[to]
    if (level < 0 || level > levels[from] || ramps[to]) return false
    if (level >= 1 && !sourceHill?.has(to)) return false
    if (t.water.has(to) || t.usedAnchors.has(to) || (anyRiver && nearRiver(to) && !t.joinTile?.(to))) return false
    if (t.blocked.has(to) && !(sourceHill?.has(to) && t.wallNodes.has(to))) return false
    if (cliffDist && level === 0 && cliffDist[to] < clearance) {
      // Only the exit from the source hill may pass the cliff foot, and only
      // straight away from it.
      if (lowSoFar > clearance || cliffDist[to] <= cliffDist[from]) return false
    }
    return true
  }
  // State = node * 5 + arrival direction (4 = the start). The per-state tables are shared by every call (a stamp says whether an entry belongs to this one).
  const scratch = searchScratch(sizeX * sizeZ * 5)
  const stamp = ++scratch.stamp
  const { dist, prev, steps, lowSteps, seen, closed } = scratch
  const heap = new MinHeap()
  const startState = start * 5 + 4
  seen[startState] = stamp
  dist[startState] = 0
  prev[startState] = -1
  steps[startState] = 1
  lowSteps[startState] = 0
  heap.push(0, startState)
  let goalState: number | null = null
  while (heap.size > 0) {
    const [d, state] = heap.pop() as [number, number]
    if (closed[state] === stamp) continue
    closed[state] = stamp
    const node = Math.floor(state / 5)
    const dir = state % 5
    const len = steps[state]
    const low = lowSteps[state]
    if (node !== start && len >= minLength && low >= minLowLength && isGoal(node, dir)) { goalState = state; break }
    // A confluence tile ends its river; never route on through it.
    if (t.joinTile?.(node)) continue
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    for (let k = 0; k < 4; k++) {
      const nx = x + DIRS[k][0]
      const nz = z + DIRS[k][1]
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      const n = nz * sizeX + nx
      if (!allowed(node, n, low)) continue
      const next = n * 5 + k
      if (closed[next] === stamp) continue
      let cost = 1 + noiseAt(n) + (leg ? leg.extraCost(n) : 0)
      if (dir !== 4 && dir !== k) cost += turnCost
      if (t.roadNodes.has(n)) cost += t.roadNodes.has(node) ? ROAD_ALONG_COST : ROAD_COST
      if (t.wallNodes.has(n)) cost += WALL_COST
      if (levels[n] >= 1) cost += HILL_COST
      if (nx === 0 || nz === 0 || nx === sizeX - 1 || nz === sizeZ - 1) cost += EDGE_COST
      const nd = d + cost
      if (seen[next] !== stamp || nd < dist[next]) {
        seen[next] = stamp
        dist[next] = nd
        prev[next] = state
        steps[next] = len + 1
        lowSteps[next] = low + (levels[n] === 0 ? 1 : 0)
        heap.push(nd, next)
      }
    }
  }
  if (goalState === null) return null
  const path: number[] = []
  for (let s = goalState as number; s !== -1; s = prev[s]) path.push(Math.floor(s / 5))
  path.reverse()
  // A path that visits a tile twice (possible across directions) isn't a river.
  if (new Set(path).size !== path.length) return null
  const drop = path.findIndex((n, i) => i > 0 && levels[n] < levels[path[i - 1]])
  return { path, waterfallIndex: drop > 0 ? drop : null }
}

/** Average spacing (tiles along the river) of the meander waypoints; each gap
 *  is 0.6-1.5 times this. */
const MEANDER_SPACING = 8

/** Makes the level-ground part of `route` (after the waterfall, or all of a
 *  lowland river) snake: waypoints every MEANDER_SPACING tiles are pushed
 *  alternately left and right of the river's course (up to 1 + 5×meander
 *  tiles), and the river is re-routed through them. Any part that doesn't
 *  fit (blocked, would touch itself or another river) keeps the original
 *  route — it never fails. */
function meanderRoute(t: RiverTerrain, route: RiverRoute, meander: number, rng: () => number): RiverRoute {
  const { sizeX, sizeZ } = t
  const amplitude = Math.round(1 + 5 * meander)
  const from = route.waterfallIndex ?? 0
  const low = route.path.slice(from)
  if (amplitude < 2 || low.length < MEANDER_SPACING * 2) return route
  const xy = (n: number): [number, number] => [n % sizeX, Math.floor(n / sizeX)]
  const cliffDist = (t.cliffClearance ?? 0) > 0 ? cliffDistances(t, t.cliffClearance as number) : null
  const okTile = (n: number): boolean =>
    t.levels[n] === 0 && !t.water.has(n) && !nearRamp(t)[n] && !t.blocked.has(n) && !t.usedAnchors.has(n) &&
    (!cliffDist || cliffDist[n] >= (t.cliffClearance as number))

  // Waypoints: alternately left/right of the course, the end stays put.
  const waypoints: number[] = []
  let side = rng() < 0.5 ? 1 : -1
  // Irregular: the gap to the next waypoint, how far it swings and which side
  // vary, so the bends aren't evenly spaced like a sine wave.
  let i = Math.round(MEANDER_SPACING * (0.6 + 0.6 * rng()))
  for (; i < low.length - MEANDER_SPACING / 2; i += Math.round(MEANDER_SPACING * (0.6 + 0.9 * rng()))) {
    const [ax, az] = xy(low[Math.max(0, i - 3)])
    const [bx, bz] = xy(low[Math.min(low.length - 1, i + 3)])
    const len = Math.max(1, Math.hypot(bx - ax, bz - az))
    const [px, pz] = [-(bz - az) / len, (bx - ax) / len]
    const [cx, cz] = xy(low[i])
    let wp = low[i]
    for (let d = Math.round(amplitude * (0.5 + 0.7 * rng())); d >= 1; d--) {
      const x = Math.round(cx + px * d * side)
      const z = Math.round(cz + pz * d * side)
      if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
      if (okTile(z * sizeX + x)) { wp = z * sizeX + x; break }
    }
    waypoints.push(wp)
    // Mostly alternate, now and then swing the same way twice (a wide bend).
    if (rng() < 0.85) side = -side
  }
  waypoints.push(low[low.length - 1])

  // Route leg by leg; earlier tiles count as river so a leg never touches
  // them (the joint tile itself is the leg's start, which is allowed).
  const result = route.path.slice(0, from + 1)
  const taken = new Set(t.riverNodes)
  // Only the river's mouth (its last tile) may touch a lake.
  const mouth = route.path[route.path.length - 1]
  const legTerrain: RiverTerrain = {
    ...t, riverNodes: taken,
    blocked: { has: (n: number) => t.blocked.has(n) || (n !== mouth && touchesWater(n, t)) },
  }
  for (const n of result.slice(0, -1)) taken.add(n)
  let cur = result[result.length - 1]
  for (const wp of waypoints) {
    if (wp === cur) continue
    // Stay near the straight line to the waypoint, no turn cost: the leg
    // becomes a diagonal staircase rather than an L.
    const [ax, az] = xy(cur)
    const [bx, bz] = xy(wp)
    const segLen2 = Math.max(1, (bx - ax) ** 2 + (bz - az) ** 2)
    const offLine = (n: number): number => {
      const [x, z] = xy(n)
      const u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / segLen2))
      return 0.8 * Math.hypot(x - (ax + u * (bx - ax)), z - (az + u * (bz - az)))
    }
    const leg = routeRiver(legTerrain, cur, null, (n) => n === wp, 1, rng, 0, 0, { turnCost: 0, extraCost: offLine })
    if (!leg) return route
    for (const n of leg.path.slice(0, -1)) taken.add(n)
    // The previous joint tile only now becomes "taken" for later legs.
    result.push(...leg.path.slice(1))
    cur = wp
  }
  if (new Set(result).size !== result.length) return route
  // Never touching itself: every tile's river neighbours are its path neighbours only.
  const index = new Map(result.map((n, i) => [n, i]))
  for (let i = 0; i < result.length; i++) {
    const [x, z] = xy(result[i])
    for (const [dx, dz] of DIRS) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      const j = index.get(nz * sizeX + nx)
      if (j !== undefined && Math.abs(j - i) !== 1) return route
    }
  }
  return { path: result, waterfallIndex: route.waterfallIndex }
}

/** The waterfall tile's `s`: direction from `node` toward the higher tile. */
export function waterfallShapeCode(node: number, upstream: number, sizeX: number): number {
  const dx = (upstream % sizeX) - (node % sizeX)
  const dz = Math.floor(upstream / sizeX) - Math.floor(node / sizeX)
  if (dz === 1) return 2
  if (dz === -1) return 1
  if (dx === -1) return 3
  return 4
}

/** 4-connected components of hill tiles (level ≥ 1). */
function hillComponents(t: RiverTerrain): number[][] {
  const { sizeX, sizeZ, levels } = t
  const seen = new Uint8Array(sizeX * sizeZ)
  const out: number[][] = []
  for (let n = 0; n < levels.length; n++) {
    if (seen[n] || levels[n] < 1) continue
    const comp: number[] = []
    const stack = [n]
    seen[n] = 1
    while (stack.length > 0) {
      const cur = stack.pop() as number
      comp.push(cur)
      const x = cur % sizeX
      const z = Math.floor(cur / sizeX)
      for (const [dx, dz] of DIRS) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
        const m = nz * sizeX + nx
        if (!seen[m] && levels[m] >= 1) { seen[m] = 1; stack.push(m) }
      }
    }
    out.push(comp)
  }
  return out
}

const isEdge = (n: number, sizeX: number, sizeZ: number): boolean => {
  const x = n % sizeX
  const z = Math.floor(n / sizeX)
  return x === 0 || z === 0 || x === sizeX - 1 || z === sizeZ - 1
}

function touchesWater(n: number, t: RiverTerrain): boolean {
  const x = n % t.sizeX
  const z = Math.floor(n / t.sizeX)
  for (const [dx, dz] of DIRS) {
    const nx = x + dx
    const nz = z + dz
    if (nx >= 0 && nx < t.sizeX && nz >= 0 && nz < t.sizeZ && t.water.has(nz * t.sizeX + nx)) return true
  }
  return false
}

/** A lake or sea must have at least this many tiles to count as a river's
 *  mouth; a puddle isn't "the sea". Smaller ones are a last resort. */
export const MIN_MOUTH_WATER_TILES = 12

const waterSizeCache = new WeakMap<Set<number>, Map<number, number>>()

/** Size (tiles) of the 4-connected water body each water tile belongs to. */
function waterBodySizes(t: RiverTerrain): Map<number, number> {
  const cached = waterSizeCache.get(t.water)
  if (cached) return cached
  const sizes = new Map<number, number>()
  for (const start of t.water) {
    if (sizes.has(start)) continue
    const body = [start]
    sizes.set(start, 0)
    for (let i = 0; i < body.length; i++) {
      const x = body[i] % t.sizeX
      const z = Math.floor(body[i] / t.sizeX)
      for (const [dx, dz] of DIRS) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nx >= t.sizeX || nz < 0 || nz >= t.sizeZ) continue
        const m = nz * t.sizeX + nx
        if (t.water.has(m) && !sizes.has(m)) { sizes.set(m, 0); body.push(m) }
      }
    }
    for (const m of body) sizes.set(m, body.length)
  }
  waterSizeCache.set(t.water, sizes)
  return sizes
}

/** Like `touchesWater`, but only a water body of at least `minSize` tiles counts. */
function touchesBigWater(n: number, t: RiverTerrain, minSize: number): boolean {
  const sizes = waterBodySizes(t)
  const x = n % t.sizeX
  const z = Math.floor(n / t.sizeX)
  for (const [dx, dz] of DIRS) {
    const nx = x + dx
    const nz = z + dz
    if (nx >= 0 && nx < t.sizeX && nz >= 0 && nz < t.sizeZ && (sizes.get(nz * t.sizeX + nx) ?? 0) >= minSize) return true
  }
  return false
}

const shuffle = <T>(list: T[], rng: () => number): T[] => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

/** Makes the river wider toward its mouth: over the last `fraction` of the
 *  path, every other tile gets one side tile (a short stub the shape code
 *  turns into a T-join), more densely closer to the mouth. A stub only goes on
 *  free level ground that touches no other river, road or path tile but its
 *  own parent, and keeps the cliff clearance. Returns the stub tiles. */
function widenMouth(t: RiverTerrain, route: RiverRoute, fraction: number, rng: () => number): number[] {
  const { path } = route
  const { sizeX, sizeZ } = t
  const span = Math.max(4, Math.round(path.length * fraction))
  if (fraction <= 0 || path.length < span + 4) return []
  const clearance = t.cliffClearance ?? 0
  const cliffDist = clearance > 0 ? cliffDistances(t, clearance) : null
  const first = Math.max(path.length - span, (route.waterfallIndex ?? 0) + clearance + 2)
  const onPath = new Set(path)
  const extra: number[] = []
  const occupied = (n: number): boolean => t.riverNodes.has(n) || onPath.has(n) || extra.includes(n)
  for (let i = path.length - 2; i >= first; i -= 2) {
    // Fuller toward the mouth: skip a stub now and then further upstream.
    const closeness = (i - first) / Math.max(1, path.length - first)
    if (rng() > 0.4 + 0.6 * closeness) continue
    const x = path[i] % sizeX
    const z = Math.floor(path[i] / sizeX)
    for (const [dx, dz] of shuffle([...DIRS], rng)) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      const n = nz * sizeX + nx
      if (occupied(n) || t.levels[n] !== 0 || t.water.has(n) || t.blocked.has(n) || nearRamp(t)[n] ||
        t.usedAnchors.has(n) || t.roadNodes.has(n) || isEdge(n, sizeX, sizeZ) || (cliffDist && cliffDist[n] < clearance)) continue
      // Touches the river only through its parent tile.
      const touching = DIRS.filter(([ex, ez]) => {
        const mx = nx + ex
        const mz = nz + ez
        return mx >= 0 && mx < sizeX && mz >= 0 && mz < sizeZ && occupied(mz * sizeX + mx)
      }).length
      if (touching !== 1) continue
      extra.push(n)
      break
    }
  }
  return extra
}

export const MIN_SOURCE_HILL_TILES = 60
export const MIN_HILL_RIVER_LENGTH = 15
/** Tiles on level ground after the waterfall, at least. */
export const MIN_RIVER_LOWLAND_TILES = 10
export const MIN_LOWLAND_RIVER_DISTANCE = 30
const MAX_SOURCE_TRIES = 5
/** Chance that a river with a hill or plain source ends in a pool instead. */
const POOL_END_CHANCE = 0.25
/** Chance that such a pool is a small 2×2 one rather than a 3×3 one. */
const POOL_SMALL_CHANCE = 0.4

/** Cells of a pool: 3×3 around its anchor, or 2×2 with the anchor at its
 *  minimum-x, maximum-z corner (the footprint extends toward lower z). */
export function poolCells(size: 2 | 3, anchor: number, sizeX: number): number[] {
  const ax = anchor % sizeX
  const az = Math.floor(anchor / sizeX)
  const cells: number[] = []
  for (let k = 0; k < size; k++) {
    for (let j = 0; j < size; j++) {
      cells.push((size === 3 ? az - 1 + k : az - k) * sizeX + (size === 3 ? ax - 1 + j : ax + j))
    }
  }
  return cells
}
/** Chance that a river aims for a straight shore, to fan out in a three-tile delta. */
const DELTA_CHANCE = 0.5
/** A mountain-cluster source keeps this far (tiles) from the map edge. */
const PLAIN_SOURCE_EDGE_MARGIN = 8
/** Chance that a river tries a plain-ground source before a hill. */
const PLAIN_FIRST_CHANCE = 0.5

/** Land and water tests for a river mouth at `m`; land tiles are free, level,
 *  away from the edge and cliffs, and touch no river tile but `m`. */
function mouthTests(t: RiverTerrain, m: number, onPath: ReadonlySet<number>) {
  const { sizeX, sizeZ } = t
  const inBounds = (x: number, z: number): boolean => x >= 0 && x < sizeX && z >= 0 && z < sizeZ
  const at = (x: number, z: number): number => z * sizeX + x
  const clearance = t.cliffClearance ?? 0
  const cliffDist = clearance > 0 ? cliffDistances(t, clearance) : null
  const waterTile = (x: number, z: number): boolean => inBounds(x, z) && t.water.has(at(x, z)) && !t.riverNodes.has(at(x, z))
  const landTile = (x: number, z: number): boolean => {
    if (!inBounds(x, z) || x === 0 || z === 0 || x === sizeX - 1 || z === sizeZ - 1) return false
    const n = at(x, z)
    if (t.levels[n] !== 0 || t.water.has(n) || t.blocked.has(n) || t.usedAnchors.has(n) || nearRamp(t)[n] || t.riverNodes.has(n) || t.roadNodes.has(n) || onPath.has(n)) return false
    if (cliffDist && cliffDist[n] < clearance) return false
    return DIRS.every(([ex, ez]) => {
      const q = at(x + ex, z + ez)
      return !inBounds(x + ex, z + ez) || q === m || !(t.riverNodes.has(q) || onPath.has(q))
    })
  }
  return { inBounds, at, waterTile, landTile }
}

/** The tiles of a delta at `m` for a river arriving with step (dx, dz): a side
 *  tile each way across the flow, and the three water tiles in front of
 *  m and the side tiles. Null unless the shore is straight there. */
function deltaTiles(t: RiverTerrain, m: number, dx: number, dz: number, onPath: ReadonlySet<number>): { sides: [number, number]; water: [number, number, number] } | null {
  const { sizeX } = t
  const { at, waterTile, landTile } = mouthTests(t, m, onPath)
  const mx = m % sizeX
  const mz = Math.floor(m / sizeX)
  const px = -dz
  const pz = dx
  const sides: [number, number][] = [[mx + px, mz + pz], [mx - px, mz - pz]]
  if (!waterTile(mx + dx, mz + dz) || !sides.every(([sx, sz]) => landTile(sx, sz) && waterTile(sx + dx, sz + dz))) return null
  return {
    sides: [at(sides[0][0], sides[0][1]), at(sides[1][0], sides[1][1])],
    water: [at(mx + dx, mz + dz), at(sides[0][0] + dx, sides[0][1] + dz), at(sides[1][0] + dx, sides[1][1] + dz)],
  }
}

/** Lets a river end IN the water instead of next to it: one water tile after its
 *  last land tile or, along a straight shore, a three-tile delta (the last land
 *  tile becomes a four-way junction with a side tile each way, and the three
 *  tiles in front of them are water). Water tiles are painted as waterfall
 *  tiles pointing upstream. A river that doesn't end beside water is unchanged. */
function finishMouth(t: RiverTerrain, route: RiverRoute): RiverRoute {
  const { sizeX } = t
  const { path } = route
  if (path.length < 2 || route.joinsAt !== undefined || route.poolAnchor !== undefined) return route
  const m = path[path.length - 1]
  const prev = path[path.length - 2]
  if (!touchesWater(m, t)) return route
  const onPath = new Set(path)
  const { at, waterTile } = mouthTests(t, m, onPath)
  const mx = m % sizeX
  const mz = Math.floor(m / sizeX)
  const dx = mx - (prev % sizeX)
  const dz = mz - Math.floor(prev / sizeX)
  const delta = deltaTiles(t, m, dx, dz, onPath)
  if (delta) {
    return {
      ...route,
      widening: [...(route.widening ?? []), ...delta.sides],
      mouthWater: [
        { node: delta.water[0], upstream: m },
        { node: delta.water[1], upstream: delta.sides[0] },
        { node: delta.water[2], upstream: delta.sides[1] },
      ],
    }
  }
  // One water tile: straight ahead if it is water, else any neighbouring water.
  const around: [number, number][] = [[mx + dx, mz + dz], ...DIRS.map(([ex, ez]): [number, number] => [mx + ex, mz + ez])]
  const water = around.find(([x, z]) => waterTile(x, z) && at(x, z) !== prev)
  if (!water) return route
  return { ...route, mouthWater: [{ node: at(water[0], water[1]), upstream: m }] }
}

/** Up to `count` rivers, each from a mountain on a hill down to water or
 *  the map edge, else a lowland river. Every river uses its own hill and
 *  never touches another river. `preferNode` ranks hills (e.g. neutral-zone
 *  tiles) — hills where most tiles pass it are tried first. `onRoute` must
 *  add each route's tiles to `t.riverNodes` (it's called before the next
 *  river is routed). */
export function carveRivers(
  t: RiverTerrain, count: number, rng: () => number, meander: number,
  onRoute: (route: RiverRoute) => void, preferNode: (n: number) => boolean = () => true,
  cliffClearance = DEFAULT_RIVER_CLIFF_CLEARANCE, mouthWidening = DEFAULT_RIVER_MOUTH_WIDENING,
  confluenceChance = DEFAULT_RIVER_CONFLUENCE_CHANCE,
): void {
  const usedHills = new Set<number>()
  // Tiles of finished rivers that a later river may flow into: well clear of
  // the source, waterfall and mouth, and not a side-tile parent.
  const joinable = new Set<number>()
  for (let i = 0; i < count; i++) {
    // Hill river with the full clearance from cliffs, else a smaller one,
    // else a lowland river; no river beats one along a wall of waterfalls.
    // A river should end in a real lake, the sea or the map edge, not a
    // puddle, so a big-water mouth is tried before any water at all.
    // Sometimes the new river flows into an earlier one (a tributary).
    let route: RiverRoute | null = joinable.size > 0 && rng() < confluenceChance
      ? carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, 'hill', false, joinable)
      : null
    // Plain-ground source (mountain cluster) or hill source first, 50/50.
    const plainFirst = rng() < PLAIN_FIRST_CHANCE
    // Sometimes aim for a straight shore, arriving straight on, for a delta.
    if (!route && rng() < DELTA_CHANCE) {
      const modes: ('plain' | 'hill')[] = plainFirst ? ['plain', 'hill'] : ['hill', 'plain']
      for (const mode of modes) {
        route = carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, mode, 'only', undefined, 0, true)
        if (route) break
      }
    }
    // Now and then the river ends in a decorative pool instead of water.
    if (!route && t.poolMouth && rng() < POOL_END_CHANCE) {
      const modes: ('plain' | 'hill')[] = plainFirst ? ['plain', 'hill'] : ['hill', 'plain']
      for (const mode of modes) {
        route = carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, mode, false, undefined, rng() < POOL_SMALL_CHANCE ? 2 : 3)
        if (route) break
      }
    }
    const carvePlain = (): RiverRoute | null =>
      carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, 'plain', 'only') ?? carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, 'plain', true) ?? carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, 'plain', false)
    if (!route && plainFirst) route = carvePlain()
    for (let c = cliffClearance; c >= Math.min(1, cliffClearance) && !route; c--) {
      route = carveRiver(t, rng, meander, usedHills, preferNode, c, 'hill', 'only')
        ?? carveRiver(t, rng, meander, usedHills, preferNode, c, 'hill', true)
        ?? carveRiver(t, rng, meander, usedHills, preferNode, c, 'hill', false)
    }
    if (!route && !plainFirst) route = carvePlain()
    route ??= carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, 'lowland', true)
      ?? carveRiver(t, rng, meander, usedHills, preferNode, cliffClearance, 'lowland', false)
    if (!route) break
    const widening = route.poolAnchor === undefined ? widenMouth({ ...t, cliffClearance }, route, mouthWidening, rng) : []
    const widened = widening.length > 0 ? { ...route, widening } : route
    const finished = finishMouth({ ...t, cliffClearance }, widened)
    onRoute(finished)
    const parents = new Set(widening.flatMap((w) => finished.path.filter((p) => DIRS.some(([dx, dz]) => p === w + dz * t.sizeX + dx))))
    for (let k = (route.waterfallIndex ?? 0) + 3; k < route.path.length - 3; k++) {
      if (!parents.has(route.path[k])) joinable.add(route.path[k])
    }
  }
}

function carveRiver(
  base: RiverTerrain, rng: () => number, meander: number, usedHills: Set<number>, preferNode: (n: number) => boolean,
  cliffClearance: number, mode: 'hill' | 'plain' | 'lowland', bigMouth: boolean | 'only', join?: Set<number>,
  /** End in a decorative pool of this size (see `RiverRoute.poolAnchor`) rather than at water or the map edge. */
  poolEnd: 0 | 2 | 3 = 0,
  /** End at a straight shore the river arrives at head-on (see `deltaTiles`). */
  deltaEnd = false,
): RiverRoute | null {
  const { sizeX, sizeZ } = base
  const riverNeighbours = (n: number): number[] => DIRS.flatMap(([dx, dz]) => {
    const x = (n % sizeX) + dx
    const z = Math.floor(n / sizeX) + dz
    const m = z * sizeX + x
    return x >= 0 && x < sizeX && z >= 0 && z < base.sizeZ && base.riverNodes.has(m) ? [m] : []
  })
  // A confluence tile touches exactly one river tile, a plain stretch of an
  // earlier river (two neighbours, so it becomes a T-join, never a cross).
  const joinTile = join ? (n: number): boolean => {
    if (base.riverNodes.has(n)) return false
    const near = riverNeighbours(n)
    return near.length === 1 && join.has(near[0]) && riverNeighbours(near[0]).length === 2
  } : undefined
  const t: RiverTerrain = { ...base, cliffClearance, joinTile }
  // A new river never starts on or next to an existing one.
  const touchesRiver = (n: number): boolean => t.riverNodes.has(n) || DIRS.some(([dx, dz]) => {
    const x = (n % sizeX) + dx
    const z = Math.floor(n / sizeX) + dz
    return x >= 0 && x < sizeX && z >= 0 && z < sizeZ && t.riverNodes.has(z * sizeX + x)
  })
  // Longer rivers on bigger maps: a third of the map's side (at least 15),
  // a fifth of it on level ground after the waterfall (at least 10).
  const side = Math.min(sizeX, sizeZ)
  const minLength = Math.max(MIN_HILL_RIVER_LENGTH, Math.round(side / 3))
  const minLowLength = Math.max(MIN_RIVER_LOWLAND_TILES, Math.round(side / 5))
  const mouthWater = (n: number): boolean => bigMouth ? touchesBigWater(n, t, MIN_MOUTH_WATER_TILES) : touchesWater(n, t)
  // A pool needs a free block whose first cell is the tile right after the river's
  // last land tile (a 3×3 pool is centred two tiles on; a 2×2 one has four
  // possible positions around that cell).
  const ramps = nearRamp(t)
  const poolCliffDist = cliffClearance > 0 ? cliffDistances(t, cliffClearance) : null
  const poolBlockFree = (cells: number[]): boolean => {
    for (const q of cells) {
      const qx = q % sizeX
      const qz = Math.floor(q / sizeX)
      if (qx < 1 || qz < 1 || qx > sizeX - 2 || qz > sizeZ - 2) return false
      if (t.levels[q] !== 0 || t.water.has(q) || t.blocked.has(q) || t.usedAnchors.has(q) || ramps[q] || t.roadNodes.has(q) || touchesRiver(q)) return false
      if (poolCliffDist && poolCliffDist[q] < cliffClearance) return false
    }
    return true
  }
  /** Every way to end in a pool of `size` from land tile `n`: direction of the
   *  step into the pool and the pool's anchor. */
  const poolOptions = (n: number, size: 2 | 3): { dir: [number, number]; anchor: number }[] => {
    const nx = n % sizeX
    const nz = Math.floor(n / sizeX)
    const options: { dir: [number, number]; anchor: number }[] = []
    for (const [dx, dz] of DIRS) {
      const cx = nx + dx
      const cz = nz + dz
      const anchors = size === 3
        ? [(nz + 2 * dz) * sizeX + nx + 2 * dx]
        : [cx - 1, cx].flatMap((ax) => [cz, cz + 1].map((az) => az * sizeX + ax))
      for (const anchor of anchors) {
        const ax = anchor % sizeX
        const az = Math.floor(anchor / sizeX)
        if (ax < 0 || az < 0 || ax >= sizeX || az >= sizeZ) continue
        const cells = poolCells(size, anchor, sizeX)
        if (cells.includes(n) || !cells.includes(cz * sizeX + cx)) continue
        if (poolBlockFree(cells) && t.poolMouth?.(anchor, size)) options.push({ dir: [dx, dz], anchor })
      }
    }
    return options
  }
  const goal = poolEnd
    ? (n: number): boolean => t.levels[n] === 0 && poolOptions(n, poolEnd).length > 0
    : deltaEnd
      ? (n: number, arrival = 4): boolean => arrival < 4 && t.levels[n] === 0 && mouthWater(n) && deltaTiles(t, n, DIRS[arrival][0], DIRS[arrival][1], new Set()) !== null
      : (n: number): boolean => joinTile ? t.levels[n] === 0 && joinTile(n) : t.levels[n] === 0 && ((bigMouth !== 'only' && isEdge(n, sizeX, sizeZ)) || mouthWater(n))
  /** Adds the pool's first cell to a finished route (null: it doesn't fit). */
  const withPool = (route: RiverRoute): RiverRoute | null => {
    if (!poolEnd) return null
    const last = route.path[route.path.length - 1]
    const prev = route.path[route.path.length - 2]
    const options = poolOptions(last, poolEnd)
    if (options.length === 0) return null
    const lx = last % sizeX
    const lz = Math.floor(last / sizeX)
    const lastStep: [number, number] = [lx - (prev % sizeX), lz - Math.floor(prev / sizeX)]
    // Head-on if possible, else any option.
    const straight = options.filter((o) => o.dir[0] === lastStep[0] && o.dir[1] === lastStep[1])
    const pool = straight.length > 0 ? straight : options
    const { dir, anchor } = pool[Math.floor(rng() * pool.length)]
    const footprint = new Set(poolCells(poolEnd, anchor, sizeX))
    if (route.path.some((p) => footprint.has(p))) return null
    return { ...route, path: [...route.path, (lz + dir[1]) * sizeX + lx + dir[0]], poolAnchor: anchor, poolSize: poolEnd }
  }

  const hills = mode !== 'hill' ? [] : shuffle(hillComponents(t).filter((c) => c.length >= MIN_SOURCE_HILL_TILES && !usedHills.has(c[0])), rng)
    .map((c) => ({ c, preferred: c.filter(preferNode).length * 2 >= c.length }))
    .sort((a, b) => Number(b.preferred) - Number(a.preferred))
  let tries = 0
  for (const { c } of hills) {
    const hill = new Set(c)
    // A source at least 2 tiles inside the hill, on free ground.
    const interior = c.filter((n) => {
      if (ramps[n] || t.blocked.has(n) || t.usedAnchors.has(n) || touchesRiver(n) || (t.sourceOk && !t.sourceOk(n))) return false
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ || !hill.has(nz * sizeX + nx)) return false
        }
      }
      return true
    })
    if (interior.length === 0) continue
    const start = interior[Math.floor(rng() * interior.length)]
    const route = routeRiver(t, start, hill, goal, minLength, rng, minLowLength, meander)
    if (route && route.waterfallIndex !== null) {
      const meandered = meanderRoute(t, route, meander, rng)
      const done = poolEnd ? withPool(meandered) : meandered
      if (done) {
        usedHills.add(c[0])
        return join ? { ...done, joinsAt: riverNeighbours(done.path[done.path.length - 1])[0] } : done
      }
    }
    if (++tries >= MAX_SOURCE_TRIES) break
  }

  if (mode === 'hill' || join) return null

  if (mode === 'plain') {
    // Level ground away from the edge, cliffs and water, with free room
    // around it for the mountains. Neutral-zone spots first.
    const cliffDist = cliffClearance > 0 ? cliffDistances(t, cliffClearance + 2) : null
    const roomAround = (n: number): boolean => {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const m = (z + dz) * sizeX + x + dx
          if (t.blocked.has(m) || t.water.has(m) || t.usedAnchors.has(m) || t.levels[m] !== 0) return false
        }
      }
      return true
    }
    const plainSpots: number[] = []
    for (let n = 0; n < t.levels.length; n++) {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      if (x < PLAIN_SOURCE_EDGE_MARGIN || z < PLAIN_SOURCE_EDGE_MARGIN || x >= sizeX - PLAIN_SOURCE_EDGE_MARGIN || z >= sizeZ - PLAIN_SOURCE_EDGE_MARGIN) continue
      // The typed-array tests first, the neighbour scans last: all are plain predicates.
      if (t.levels[n] === 0 && !ramps[n] && (!cliffDist || cliffDist[n] >= cliffClearance + 2) && !touchesRiver(n) && roomAround(n) && (!t.sourceOk || t.sourceOk(n))) plainSpots.push(n)
    }
    const spots = shuffle(plainSpots, rng).sort((a, b) => Number(preferNode(b)) - Number(preferNode(a)))
    for (const start of spots.slice(0, MAX_SOURCE_TRIES)) {
      const route = routeRiver(t, start, null, goal, minLength, rng, 0, meander)
      if (!route) continue
      const meandered = meanderRoute(t, route, meander, rng)
      const done = poolEnd ? withPool(meandered) : meandered
      if (done) return { ...done, mountainSource: true }
    }
    return null
  }

  // Lowland river: lake shore or map edge → another lake or edge, far away.
  const lowlandSources: number[] = []
  for (let n = 0; n < t.levels.length; n++) {
    if (t.levels[n] === 0 && !ramps[n] && !t.blocked.has(n) && !t.usedAnchors.has(n) && !touchesRiver(n) && (touchesWater(n, t) || isEdge(n, sizeX, sizeZ))) lowlandSources.push(n)
  }
  const sources = shuffle(lowlandSources, rng)
  for (const start of sources.slice(0, MAX_SOURCE_TRIES)) {
    const sx = start % sizeX
    const sz = Math.floor(start / sizeX)
    const sides = (n: number): number => {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      return (x === 0 ? 1 : 0) | (x === sizeX - 1 ? 2 : 0) | (z === 0 ? 4 : 0) | (z === sizeZ - 1 ? 8 : 0)
    }
    const startSides = sides(start)
    const farGoal = (n: number): boolean => {
      if (Math.hypot((n % sizeX) - sx, Math.floor(n / sizeX) - sz) < MIN_LOWLAND_RIVER_DISTANCE) return false
      return mouthWater(n) || (sides(n) !== 0 && (sides(n) & startSides) === 0)
    }
    const route = routeRiver(t, start, null, farGoal, minLength, rng, 0, meander)
    if (route) return meanderRoute(t, route, meander, rng)
  }
  return null
}
