// ─── RMG water plants ────────────────────────────────────────────────────────
// Water weed and reeds are water plants: they stand on water tiles (lowered
// terrain filled with water), never on land. This pass puts weed on the water
// tile right at a lake or sea shore and reeds one tile further out. Rivers get
// theirs at their mouths (zone-river-banks.ts), through the same helper. The
// chances (15% at the edge, 7% one step out) are a user design request, not
// measured data. Like the river banks they are clumped: each 4×4-tile block
// gets its own random weight (mean 1), so some stretches of shore are thick
// with plants and others bare.
//
// Water tiles are blocked and anchored in the placement state (so nothing else
// targets them), which makes `tryPlaceAt` refuse them. Fish and fx hit the same
// thing (zone-fauna.ts), so these plants use their own occupancy set instead
// and `reclaimWaterCollisions` is told to leave them alone (WATER_PLANT_SIDS).

import { isRotationallySymmetricFootprint, type ZonePlacement } from './zone-population'
import { randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import type { CatalogMapObject } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { sidBiome, violatesIsolation } from './biome-isolation'

export const WEED_SIDS = ['water_weed_1', 'water_weed_2']
export const REED_SIDS = ['water_reed_1', 'water_reed_2']
/** Every sid this module places on water; the water-collision sweep must not drain them. */
export const WATER_PLANT_SIDS = new Set<string>([...WEED_SIDS, ...REED_SIDS])
/** Chance per water tile 1 and 2 steps (4-neighbour) from land, before clumping. */
const EDGE_CHANCE = 0.15
const INNER_CHANCE = 0.07
const CLUMP_BLOCK = 4

/** Whether a water tile has land on one of its 4 sides (the map edge is not land). */
export function touchesLand(node: number, sizeX: number, sizeZ: number, waterNodes: Set<number>): boolean {
  const x = node % sizeX
  const z = Math.floor(node / sizeX)
  return (x > 0 && !waterNodes.has(node - 1)) || (x < sizeX - 1 && !waterNodes.has(node + 1))
    || (z > 0 && !waterNodes.has(node - sizeX)) || (z < sizeZ - 1 && !waterNodes.has(node + sizeX))
}

export interface PlaceWaterPlantOptions {
  sizeX: number
  zoneBiome: Map<number, BiomeId>
  zoneIdByNode: number[]
  catalogById: Map<string, CatalogMapObject>
  /** Water tiles that already hold a plant or an object; grows as plants are placed. */
  taken: Set<number>
  nextTempId: () => number
  rng: () => number
}

/** Puts `sid` on the water tile `node` unless it is taken or its biome refuses it (Grass-tagged plants never go to Sand, Snow or Lava zones). */
export function placeWaterPlant(sid: string, node: number, options: PlaceWaterPlantOptions): ZonePlacement | null {
  const { zoneBiome, zoneIdByNode, catalogById, taken, rng } = options
  if (taken.has(node)) return null
  const biome = zoneBiome.get(zoneIdByNode[node])
  if (biome === undefined || violatesIsolation(sidBiome(sid, catalogById), biome)) return null
  taken.add(node)
  const rotation = isRotationallySymmetricFootprint(sid, catalogById) ? randomDecorRotation(rng) : undefined
  return { tempId: options.nextTempId(), sid, node, rotation }
}

export interface ScatterCoastMarshOptions extends PlaceWaterPlantOptions {
  sizeZ: number
  waterNodes: Set<number>
  /** Tiles that must stay clear (roads, rivers). */
  excludedNodes: Set<number>
}

export function scatterCoastMarsh(options: ScatterCoastMarshOptions): ZonePlacement[] {
  const { sizeX, sizeZ, waterNodes, excludedNodes, catalogById, rng } = options
  const placements: ZonePlacement[] = []
  const weeds = WEED_SIDS.filter((sid) => catalogById.has(sid))
  const reeds = REED_SIDS.filter((sid) => catalogById.has(sid))
  if (waterNodes.size === 0 || (weeds.length === 0 && reeds.length === 0)) return placements

  const blockWeight = new Map<number, number>()
  const weightAt = (node: number): number => {
    const key = Math.floor(Math.floor(node / sizeX) / CLUMP_BLOCK) * 4096 + Math.floor((node % sizeX) / CLUMP_BLOCK)
    let w = blockWeight.get(key)
    if (w === undefined) { w = rng() * 2; blockWeight.set(key, w) }
    return w
  }
  const touches = (node: number): boolean => touchesLand(node, sizeX, sizeZ, waterNodes)
  const nextToShoreWater = (node: number): boolean => [-1, 1, -sizeX, sizeX].some((d) => {
    const m = node + d
    return m >= 0 && m < sizeX * sizeZ && Math.abs((m % sizeX) - (node % sizeX)) <= 1 && waterNodes.has(m) && touches(m)
  })

  for (const node of waterNodes) {
    if (excludedNodes.has(node)) continue
    const edge = touches(node)
    if (!edge && !nextToShoreWater(node)) continue
    if (rng() >= (edge ? EDGE_CHANCE : INNER_CHANCE) * weightAt(node)) continue
    // Weed at the shore, reeds one tile out.
    const preferred = edge ? weeds : reeds
    const list = preferred.length > 0 ? preferred : [...weeds, ...reeds]
    const placed = placeWaterPlant(list[Math.floor(rng() * list.length)], node, options)
    if (placed) placements.push(placed)
  }
  return placements
}
