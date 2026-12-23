// ─── Tidy up double-painted roads ────────────────────────────────────────────
// Painting a road twice next to itself leaves bands two or three tiles wide, ladders (two lines joined by rungs) and small closed boxes where one
// road was meant. This turns such a stretch into a single one-tile line: (1) small enclosed holes between road tiles are filled, (2) the blob is
// thinned to its centre line. A road only continues through a tile's side (line-tiles.ts), so every test here is 4-connected.
// Nothing is allowed to come loose: a tile is removed only if the road tiles around it stay joined (a "simple point"), a road end is never
// shortened, and tiles listed in `keep` (beside an object entrance, a bridge) or where two road types meet, or at the edge of the area, stay.
// After the run every road stays in one piece or the whole run is dropped (`ok: false`). Pure: no catalog, no map object.

export interface RoadTidyInput {
  /** Road type per tile (0 = none), as `roadsMap`. */
  roadsMap: ArrayLike<number>
  sizeX: number
  sizeZ: number
  /** Only tiles in the area (1 = in) may change; null = the whole map. */
  mask: Uint8Array | null
  /** Road tiles that must stay (the ones an object's entrance or a bridge needs). */
  keep: ReadonlySet<number>
  /** Whether a road may be laid on this bare tile (no object, water or river under it). Used to fill holes. */
  fillable: (node: number) => boolean
  /** Bare tiles a road may not be laid on but that do not make a hole a deliberate feature (a tree standing in the gap of a lattice). A hole is still filled when its other tiles are fillable: the stand-in road is only there while thinning and is taken away again. Never water or river tiles. */
  standIn?: (node: number) => boolean
  /** Holes of at most this many tiles between road tiles are filled. Not measured on real maps yet. */
  maxHole?: number
}

export interface RoadTidyResult {
  /** Tiles to write: roadId 0 erases, another value paints. Only tiles that differ from the input. */
  changes: { node: number; roadId: number }[]
  filled: number
  removed: number
  /** False when the checks failed: `changes` is then empty and the roads are left as they were. */
  ok: boolean
}

/** Big enough for the cells of a lattice (a road painted over in a grid leaves 3x3 to 4x4 holes); a deliberate ring road round a bigger park is left alone. */
export const DEFAULT_MAX_HOLE = 16
/** Bands up to this many tiles wide are thinned; a solid block of this size each way is left alone. */
const PLAZA = 4
/** A solid square this big is a paved square even when it is part of a larger solid area. */
const BIG = 7

/** Ring around a tile, clockwise from north: even indexes are the four sides, odd ones the corners. */
const RING: readonly (readonly [number, number])[] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]
/** A tile is only thinned from a side that is bare, so the line ends up in the middle of a band instead of against one edge. */
const SIDES = [0, 4, 2, 6] as const

export function tidyRoads(input: RoadTidyInput): RoadTidyResult {
  // Holes with a tree in them are thinned too, but if the line then has to run over such a tile the roads would come apart: that run is redone without stand-ins (only the holes with nothing in them are filled).
  if (input.standIn) {
    const r = tidyRoadsOnce(input, input.standIn)
    if (r.ok) return r
  }
  return tidyRoadsOnce(input, undefined)
}

function tidyRoadsOnce(input: RoadTidyInput, standIn: ((node: number) => boolean) | undefined): RoadTidyResult {
  const { sizeX, sizeZ, mask, keep, fillable } = input
  const maxHole = input.maxHole ?? DEFAULT_MAX_HOLE
  const total = sizeX * sizeZ
  const road = new Int32Array(total)
  for (let n = 0; n < total; n++) road[n] = input.roadsMap[n] ?? 0
  const original = road.slice()
  const stood = new Uint8Array(total)
  const inside = (n: number): boolean => !mask || mask[n] === 1
  const at = (x: number, z: number): number => (x < 0 || z < 0 || x >= sizeX || z >= sizeZ ? -1 : z * sizeX + x)
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const

  // A solid block of road at least PLAZA tiles each way is a paved square somebody meant (the shipped maps have them: Dead_City, Tale_of_Two_Lands), not a band painted twice. Judged on the roads as painted, so a block made by filling lattice holes below is still thinned.
  // Measured on the 19 shipped maps: the biggest solid block is 4x4 (Dead_City, Fun_and_Graves, Tale_of_Two_Lands) except a 9x9 square on The_Mysterious_Island.
  // A block that is part of a 4x5 or bigger solid area but no square of BIG, is a fat band (5-6 tiles wide, as a big brush leaves), so it is thinned.
  const plaza = new Uint8Array(total)
  const solid = (x: number, z: number, w: number, h: number): boolean => {
    if (x < 0 || z < 0 || x + w > sizeX || z + h > sizeZ) return false
    for (let dz = 0; dz < h; dz++) for (let dx = 0; dx < w; dx++) if (original[(z + dz) * sizeX + x + dx] === 0) return false
    return true
  }
  for (let z = 0; z + PLAZA <= sizeZ; z++) for (let x = 0; x + PLAZA <= sizeX; x++) {
    if (!solid(x, z, PLAZA, PLAZA)) continue
    const big = solid(x, z, BIG, BIG)
    // Any 4x5 or 5x4 solid rectangle that contains this block makes it part of a band.
    let band = false
    for (let ox = -1; ox <= 0 && !band; ox++) if (solid(x + ox, z, PLAZA + 1, PLAZA)) band = true
    for (let oz = -1; oz <= 0 && !band; oz++) if (solid(x, z + oz, PLAZA, PLAZA + 1)) band = true
    if (band && !big) continue
    for (let dz = 0; dz < PLAZA; dz++) for (let dx = 0; dx < PLAZA; dx++) plaza[(z + dz) * sizeX + x + dx] = 1
  }

  // 1. Small enclosed holes between road tiles.
  const seen = new Uint8Array(total)
  let filled = 0
  for (let start = 0; start < total; start++) {
    if (road[start] !== 0 || seen[start]) continue
    // The whole region is walked even when it turns out to be too big, so none of its tiles starts a "hole" of its own later.
    const region: number[] = [start]
    seen[start] = 1
    const around = new Map<number, number>()
    let open = false
    for (let i = 0; i < region.length; i++) {
      const n = region[i]
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (const [dx, dz] of sides) {
        const m = at(x + dx, z + dz)
        if (m < 0) { open = true; continue }
        if (road[m] !== 0) { around.set(road[m], (around.get(road[m]) ?? 0) + 1); continue }
        if (seen[m]) continue
        seen[m] = 1
        region.push(m)
      }
    }
    if (region.length > maxHole) open = true
    if (open || around.size === 0 || !region.every((n) => inside(n) && (fillable(n) || standIn?.(n)))) continue
    const id = [...around.entries()].sort((a, b) => b[1] - a[1])[0][0]
    for (const n of region) { road[n] = id; if (!fillable(n)) stood[n] = 1 }
    filled += region.length
  }

  // 2. Thin: remove a tile from a bare side while its neighbours stay joined.
  const isRoad = (x: number, z: number): boolean => { const n = at(x, z); return n >= 0 && road[n] !== 0 }
  const fixed = (n: number): boolean => {
    if (!inside(n) || keep.has(n) || plaza[n]) return true
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    for (const [dx, dz] of sides) {
      const m = at(x + dx, z + dz)
      // Two road types meeting, or a road running on outside the area: the join stays.
      if (m >= 0 && road[m] !== 0 && (road[m] !== road[n] || !inside(m))) return true
    }
    return false
  }
  const removable = (n: number, side: number, wasRoad: Int32Array): boolean => {
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    // The bare side is judged as the pass found it, so one pass peels a single row instead of eating through the whole band.
    const sideNode = at(x + RING[side][0], z + RING[side][1])
    if (sideNode >= 0 && wasRoad[sideNode] !== 0) return false
    const ring = RING.map(([dx, dz]) => isRoad(x + dx, z + dz))
    // A road end (fewer than two sides at the start of this pass: the pass itself must not shorten a line it is thinning) is never shortened, and a tile with road all round is inside a band, not on its edge.
    const wasSides = RING.filter(([dx, dz], i) => i % 2 === 0 && at(x + dx, z + dz) >= 0 && wasRoad[at(x + dx, z + dz)] !== 0).length
    if (wasSides < 2 || ring.every(Boolean)) return false
    // Runs of road tiles around the ring that reach a side; exactly one means removing this tile leaves the neighbours joined.
    let runs = 0
    for (let i = 0; i < 8; i++) {
      if (!ring[i] || ring[(i + 7) % 8]) continue
      let reachesSide = false
      for (let j = i; ring[j % 8]; j++) if (j % 2 === 0) reachesSide = true
      if (reachesSide) runs++
    }
    return runs === 1
  }
  let removed = 0
  for (let pass = 0; pass < 200; pass++) {
    let changed = 0
    for (const side of SIDES) {
      const wasRoad = road.slice()
      for (let n = 0; n < total; n++) {
        if (road[n] === 0 || fixed(n) || !removable(n, side, wasRoad)) continue
        road[n] = 0
        changed++
      }
    }
    removed += changed
    if (changed === 0) break
  }

  // The stand-ins only let the band thin as one piece. A stand-in the line does not need (a spur, a blob) is cleared; one it runs over stays, as roads do under objects on the shipped maps (Dead_City has 133 road tiles on blocked tiles).
  for (let again = true; again;) {
    again = false
    for (let n = 0; n < total; n++) {
      if (!stood[n] || road[n] === 0) continue
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      const ring = RING.map(([dx, dz]) => isRoad(x + dx, z + dz))
      let runs = 0
      for (let i = 0; i < 8; i++) {
        if (!ring[i] || ring[(i + 7) % 8]) continue
        let reachesSide = false
        for (let j = i; ring[j % 8]; j++) if (j % 2 === 0) reachesSide = true
        if (reachesSide) runs++
      }
      if (runs > 1) continue
      road[n] = 0
      again = true
    }
  }

  // 3. Checks: nothing that was one road may now be two, and nothing that had to stay is gone.
  const before = label(original, sizeX, sizeZ)
  const after = label(road, sizeX, sizeZ)
  const partOf = new Map<number, number>()
  let ok = true
  for (let n = 0; n < total && ok; n++) {
    if (original[n] !== 0 && road[n] === 0 && keep.has(n)) ok = false
    if (before[n] > 0 && after[n] > 0) {
      const seenAfter = partOf.get(before[n])
      if (seenAfter === undefined) partOf.set(before[n], after[n])
      else if (seenAfter !== after[n]) ok = false
    }
  }
  // A road that vanished completely would also be a loss.
  const survivors = new Set(partOf.keys())
  for (let n = 0; n < total && ok; n++) if (before[n] > 0 && !survivors.has(before[n])) ok = false
  if (!ok) return { changes: [], filled: 0, removed: 0, ok: false }

  const changes: { node: number; roadId: number }[] = []
  for (let n = 0; n < total; n++) if (road[n] !== original[n]) changes.push({ node: n, roadId: road[n] })
  return { changes, filled, removed, ok: true }
}

/** 4-connected components of the road tiles, as 1, 2, ... per tile (0 = no road). */
function label(road: ArrayLike<number>, sizeX: number, sizeZ: number): Int32Array {
  const out = new Int32Array(sizeX * sizeZ)
  let next = 0
  for (let s = 0; s < out.length; s++) {
    if (road[s] === 0 || out[s]) continue
    out[s] = ++next
    const queue = [s]
    for (let i = 0; i < queue.length; i++) {
      const n = queue[i]
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (const [dx, dz] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
        const m = nz * sizeX + nx
        if (road[m] !== 0 && !out[m]) { out[m] = next; queue.push(m) }
      }
    }
  }
  return out
}
