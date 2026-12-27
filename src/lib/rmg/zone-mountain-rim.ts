// ─── The rim of a mountain range ─────────────────────────────────────────────
// In the game's own maps a mountain is not a bare wall: its foot is broken up by small mountains, rocks, hills and trees, and the dents and notches of
// the range are filled. Measured on Tale_of_Two_Lands, The_Mysterious_Island, Beltway, Dead_City and Thirst_for_Power (land tiles that are not road, river or
// water): 74 to 83 % of the tiles right beside a mountain have some blocking object on them (37 to 62 % of them decorations, the rest mines, treasure, guards and
// so on), and 65 to 86 % of the tiles two steps out. This tops an existing range up to that, with the generator's own blend-ring pools
// (zone-border-bands.ts): a rim of rock closest to the mountain, trees a tile further out.
// Only one-tile objects are used and no tile is taken that a hero needs to get past, so the rim is scenery, never a wall.

import type { CatalogMapObject } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import { buildBorderBands, plugCandidates } from './zone-border-bands'
import { shuffledByWeight } from './biome-decoration-mix'
import { isRotationallySymmetricFootprint, tryPlaceAt, type PlacementState, type ZonePlacement } from './zone-population'

/** Share of the land tiles right beside a mountain that hold a blocking object of any kind, which the rim is topped up to; and two steps out.
 *  The shipped maps measure 78 % and 65 % (see the top), but the rim read as a wall of obstacles, so it is topped up to less and the rest of the foot
 *  is walkable ground (grass, flowers, ground stones: WALKABLE_NEAR and WALKABLE_FAR). User preference, Dec 2026, not measured data. */
const RIM_FILL_NEAR = 0.55
const RIM_FILL_FAR = 0.4
/** Chance a rim tile takes a walkable (a hero walks over it) before it is considered for an obstacle, right beside a mountain and two steps out. */
const WALKABLE_NEAR = 0.5
const WALKABLE_FAR = 0.5
/** Chance a notch (mountain or objects on three of four sides) is filled. */
const NOTCH_CHANCE = 0.9
/** Of the objects at the foot of the mountain, the share that is rock (small mountains, rocks, hills); the rest are trees. Further out trees take over. */
const NEAR_ROCKY_SHARE = 0.2
const FAR_ROCKY_SHARE = 0.05
/** A notch has to be plugged so no dead-end pocket is left, but with rock only this often (trees otherwise). */
const NOTCH_ROCKY_SHARE = 0.3

export interface ScatterMountainRimOptions {
  sizeX: number
  sizeZ: number
  /** Every tile a mountain stands on. */
  mountainTiles: ReadonlySet<number>
  /** Every tile under a solid cell of an object on the map (mountains included): what counts as "filled" when the rim is topped up. */
  occupied: ReadonlySet<number>
  /** Tiles whose only objects are ones a hero walks over (grass, flowers, ground stones): a rim object may stand on them too, as in the game's maps. */
  walkableAnchors: ReadonlySet<number>
  catalogById: Map<string, CatalogMapObject>
  mapObjects: CatalogMapObject[]
  state: PlacementState
  /** Tiles the rim may use: inside the area, not a road, river, water or gate. */
  allowed: (node: number) => boolean
  /** Tiles a hero cannot cross apart from objects: water. */
  isWater: (node: number) => boolean
  rng: () => number
}

const oneSolidTile = (catalogById: Map<string, CatalogMapObject>, sid: string): boolean => {
  const solid = computeFootprintTiles(catalogById.get(sid), 0, 0).filter((c) => c.value === 1 || c.value === 2)
  return solid.length === 1 && solid[0].x === 0 && solid[0].z === 0
}

export function scatterMountainRim(options: ScatterMountainRimOptions): ZonePlacement[] {
  const { sizeX, sizeZ, mountainTiles, occupied, walkableAnchors, catalogById, mapObjects, state, allowed, isWater, rng } = options
  const bands = buildBorderBands(mapObjects, catalogById)
  const placements: ZonePlacement[] = []
  const inBounds = (x: number, z: number): boolean => x >= 0 && x < sizeX && z >= 0 && z < sizeZ
  const free = (n: number): boolean => !state.blocked.has(n) && !isWater(n)

  // Distance (8 directions) from the nearest mountain tile, 1 and 2 only.
  const depth = new Map<number, 1 | 2>()
  let frontier: number[] = [...mountainTiles]
  for (const d of [1, 2] as const) {
    const next: number[] = []
    for (const node of frontier) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, z + dz)) continue
        const n = (z + dz) * sizeX + x + dx
        if (mountainTiles.has(n) || depth.has(n)) continue
        depth.set(n, d)
        next.push(n)
      }
    }
    frontier = next
  }

  // The fill already there, per distance, over the land tiles of the area.
  const total = { 1: 0, 2: 0 }
  const filled = { 1: 0, 2: 0 }
  for (const [n, d] of depth) {
    if (isWater(n) || (!allowed(n) && !occupied.has(n))) continue
    total[d]++
    if (occupied.has(n)) filled[d]++
  }
  const chance = (d: 1 | 2): number => {
    const target = d === 1 ? RIM_FILL_NEAR : RIM_FILL_FAR
    const fill = total[d] > 0 ? filled[d] / total[d] : 1
    return Math.max(0, Math.min(1, (target - fill) / (1 - fill)))
  }
  const chances = { 1: chance(1), 2: chance(2) }

  const wallAround = (n: number): number => {
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    let walls = 0
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!inBounds(x + dx, z + dz) || !free((z + dz) * sizeX + x + dx)) walls++
    }
    return walls
  }

  /** Taking the tile leaves the free tiles around it still joined (4 directions), so no corridor or room is cut off. */
  const keepsPassage = (n: number): boolean => {
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    const ring: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]
    const open = ring.map(([dx, dz]) => inBounds(x + dx, z + dz) && free((z + dz) * sizeX + x + dx))
    // The four side cells are the even ring positions 1, 3, 5, 7; the walk goes round the ring through free cells only.
    const sides = [1, 3, 5, 7].filter((i) => open[i])
    if (sides.length <= 1) return true
    const seen = new Set<number>([sides[0]])
    const stack = [sides[0]]
    while (stack.length > 0) {
      const i = stack.pop()!
      for (const j of [(i + 1) % 8, (i + 7) % 8]) {
        // A corner cell links its two sides; a side cell links to the corners either side of it.
        if (open[j] && !seen.has(j)) { seen.add(j); stack.push(j) }
      }
    }
    return sides.every((i) => seen.has(i))
  }

  const nodes = [...depth.keys()].filter((n) => allowed(n) && free(n))
  for (let i = nodes.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[nodes[i], nodes[j]] = [nodes[j], nodes[i]]
  }
  const nodeBiome = (n: number): BiomeId | undefined => state.tileBiome?.[n] as BiomeId | undefined
  const treeWeights = bands.weights

  /** A walkable (grass, flowers, ground stones) on the tile, if the biome has any and one fits. */
  const placeWalkable = (node: number, biome: BiomeId): boolean => {
    const walkables = bands.pools[biome]?.walkables
    if (!walkables || walkables.length === 0) return false
    for (const sid of shuffledByWeight(walkables, rng, treeWeights?.[biome]).slice(0, 3)) {
      if (!tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) continue
      placements.push({ tempId: state.nextTempId++, sid, node, rotation: isRotationallySymmetricFootprint(sid, catalogById) ? randomDecorRotation(rng) : undefined })
      return true
    }
    return false
  }

  for (const node of nodes) {
    if (!free(node)) continue
    const d = depth.get(node)!
    const biome = nodeBiome(node)
    if (biome === undefined || !bands.pools[biome]) continue
    const notch = wallAround(node) >= 3
    // Walkable ground first: most of the foot of a mountain is grass and flowers, and what is left over gets the obstacles.
    // A tile that already has grass or flowers on it counts as walkable ground and is left as it is.
    if (!notch && rng() < (d === 1 ? WALKABLE_NEAR : WALKABLE_FAR) && (walkableAnchors.has(node) || placeWalkable(node, biome))) continue
    if (!notch && rng() >= chances[d]) continue
    if (notch && rng() >= NOTCH_CHANCE) continue
    if (!notch && !keepsPassage(node)) continue
    const pools = bands.pools[biome]
    let candidates: string[]
    if (rng() < (notch ? NOTCH_ROCKY_SHARE : d === 1 ? NEAR_ROCKY_SHARE : FAR_ROCKY_SHARE)) {
      candidates = plugCandidates(bands, catalogById, biome)
    } else {
      candidates = pools.trees.filter((sid) => oneSolidTile(catalogById, sid))
      if (candidates.length === 0) candidates = plugCandidates(bands, catalogById, biome)
    }
    // Grass and the like already has the tile as its anchor; a rim object is stacked on it.
    const stacked = state.usedAnchors.has(node) && walkableAnchors.has(node)
    if (stacked) state.usedAnchors.delete(node)
    let done = false
    for (const sid of shuffledByWeight(candidates, rng, treeWeights?.[biome]).slice(0, 4)) {
      if (!tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) continue
      done = true
      placements.push({ tempId: state.nextTempId++, sid, node, rotation: isRotationallySymmetricFootprint(sid, catalogById) ? randomDecorRotation(rng) : undefined })
      break
    }
    if (!done && stacked) state.usedAnchors.add(node)
  }

  return placements
}
