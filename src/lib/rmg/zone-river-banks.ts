// ─── RMG river banks ─────────────────────────────────────────────────────────
// A river with bare ground right up to its edge looks cut out with a ruler.
// This pass scatters walkable ground clutter on the land next to every river
// tile: stones and biome-matching tufts or flowers. Objects in
// nature collect where the terrain changes, so the clutter comes in clumps —
// each 4×4-tile block gets its own random density, so some stretches of bank
// are crowded and others bare.
//
// A river that ends in a lake or the sea gets a marshy mouth too: reeds and
// water weed in the water, thickest at the last tile and thinning out over four
// tiles (the game has no river-delta object, so this stands in for one). They
// are water plants, so they go on water tiles only (zone-coast-marsh.ts).
//
// Runs late (after beaches, before the guard pass): the clutter is walkable
// (no solid footprint), so it never blocks a road, an entrance or a guard
// tile. Tiles that hold roads, rivers, water or a reserved guard tile are
// skipped.

import { computeRoadDistanceField } from './zone-connections'
import { DEFAULT_RIVER_BANK_DENSITY } from './rmg-tuning'
import { tryPlaceAt, isRotationallySymmetricFootprint, type PlacementState, type ZonePlacement } from './zone-population'
import { randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import type { CatalogMapObject } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { sidBiome, violatesIsolation } from './biome-isolation'
import { placeWaterPlant, touchesLand, WEED_SIDS, REED_SIDS } from './zone-coast-marsh'

/** Walkable stones per biome (the game's own `*_stones_1` ground clutter). */
const STONE_SIDS: Partial<Record<BiomeId, string[]>> = {
  1: ['grass_stones_1'], 2: ['desert_stones_1'], 3: ['dead_stones_1'], 4: ['snow_stones_1'],
  5: ['grass_stones_1'], 6: ['lava_stones_1'], 7: ['dirt_stones_1'],
}
/** Walkable tufts and flowers per biome (the mapping's own "shrub" picks). */
const TUFT_SIDS: Partial<Record<BiomeId, string[]>> = {
  1: ['grass_1'], 2: ['grass_desert_1', 'grass_desert_2'], 3: ['grass_death_1'], 4: ['grass_snow_1'],
  5: ['grass_1'], 7: ['dirt_strange_flower'],
}
/** How far (steps) from the mouth tile the marsh reaches, and its chance per
 *  tile at 1 to 4 steps (at the default bank density; the tuning's bank
 *  density scales it, 0 turns it off). */
const MOUTH_REACH = 4
const MOUTH_CHANCE = [0, 0.9, 0.75, 0.55, 0.35]

/** Of the bank clutter, the share that is stones (the rest is tufts). */
const STONE_SHARE = 0.5
/** How far from a river tile (4-neighbour steps) clutter may go. */
const BANK_REACH = 2
/** Side of the blocks that share one random density. */
const CLUMP_BLOCK = 4

export interface ScatterRiverBanksOptions {
  sizeX: number
  sizeZ: number
  riverNodes: Set<number>
  /** Tiles that must stay clear (roads, water). */
  excludedNodes: Set<number>
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  catalogById: Map<string, CatalogMapObject>
  state: PlacementState
  rng: () => number
  /** Average chance per bank tile (0 = none); clumping moves it between 0 and ~2×. */
  density: number
  /** Last tile of every river; the ones touching `waterNodes` get a marsh. */
  mouthNodes?: number[]
  waterNodes?: Set<number>
  /** Water tiles already holding an object or a plant; the marsh avoids them and adds its own. */
  waterTaken?: Set<number>
}

export function scatterRiverBanks(options: ScatterRiverBanksOptions): ZonePlacement[] {
  const { sizeX, sizeZ, riverNodes, excludedNodes, zoneIdByNode, zoneBiome, catalogById, state, rng, density } = options
  const placements: ZonePlacement[] = []
  if (density <= 0 || riverNodes.size === 0) return placements

  const dist = computeRoadDistanceField(riverNodes, sizeX, sizeZ, BANK_REACH)
  const blockWeight = new Map<number, number>()
  const weightAt = (node: number): number => {
    const key = Math.floor(Math.floor(node / sizeX) / CLUMP_BLOCK) * 4096 + Math.floor((node % sizeX) / CLUMP_BLOCK)
    let w = blockWeight.get(key)
    if (w === undefined) { w = rng() * 2; blockWeight.set(key, w) }
    return w
  }
  const usable = (sids: string[] | undefined): string[] => (sids ?? []).filter((sid) => catalogById.has(sid))
  const pick = (list: string[]): string => list[Math.floor(rng() * list.length)]

  // Marsh at the mouths first, so it isn't thinned out by the bank clutter.
  const water = options.waterNodes
  const marshReeds = usable(REED_SIDS)
  const marshWeeds = usable(WEED_SIDS)
  const marshScale = density / DEFAULT_RIVER_BANK_DENSITY
  const taken = options.waterTaken ?? new Set<number>()
  if (water && (marshReeds.length > 0 || marshWeeds.length > 0)) {
    const touchesWater = (node: number): boolean => [-1, 1, -sizeX, sizeX].some((d) => {
      const m = node + d
      // Stay on the same row for the sideways steps.
      return m >= 0 && m < sizeX * sizeZ && Math.abs((m % sizeX) - (node % sizeX)) <= 1 && water.has(m)
    })
    for (const mouth of options.mouthNodes ?? []) {
      if (!touchesWater(mouth)) continue
      const mx = mouth % sizeX
      const mz = Math.floor(mouth / sizeX)
      for (let dz = -MOUTH_REACH; dz <= MOUTH_REACH; dz++) {
        for (let dx = -MOUTH_REACH; dx <= MOUTH_REACH; dx++) {
          const steps = Math.abs(dx) + Math.abs(dz)
          if (steps < 1 || steps > MOUTH_REACH) continue
          const x = mx + dx
          const z = mz + dz
          if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
          const node = z * sizeX + x
          // Water plants: water tiles only, never the river itself or land.
          if (!water.has(node) || riverNodes.has(node)) continue
          if (rng() >= marshScale * MOUTH_CHANCE[steps]) continue
          // Weed at the shore, reeds a little further out.
          const preferred = touchesLand(node, sizeX, sizeZ, water) ? marshWeeds : marshReeds
          const list = preferred.length > 0 ? preferred : [...marshReeds, ...marshWeeds]
          const placed = placeWaterPlant(pick(list), node, { sizeX, zoneBiome, zoneIdByNode, catalogById, taken, nextTempId: () => state.nextTempId++, rng })
          if (placed) placements.push(placed)
        }
      }
    }
  }

  for (let node = 0; node < dist.length; node++) {
    if (dist[node] < 1 || dist[node] > BANK_REACH || riverNodes.has(node) || excludedNodes.has(node)) continue
    // The second row is sparser than the first.
    const reach = dist[node] === 1 ? 1 : 0.5
    if (rng() >= density * weightAt(node) * reach) continue
    const biome = zoneBiome.get(zoneIdByNode[node])
    if (biome === undefined) continue
    const roll = rng()
    const stones = usable(STONE_SIDS[biome])
    const tufts = usable(TUFT_SIDS[biome])
    const list = roll < STONE_SHARE && stones.length > 0 ? stones : tufts.length > 0 ? tufts : stones
    if (list.length === 0) continue
    const sid = pick(list)
    if (violatesIsolation(sidBiome(sid, catalogById), biome)) continue
    if (tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) {
      const rotation = isRotationallySymmetricFootprint(sid, catalogById) ? randomDecorRotation(rng) : undefined
      placements.push({ tempId: state.nextTempId++, sid, node, rotation })
    }
  }
  return placements
}
