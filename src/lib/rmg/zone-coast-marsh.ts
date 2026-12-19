// ─── RMG coast marsh ─────────────────────────────────────────────────────────
// Water weed on the land tile right at a lake or sea shore, reeds one step
// further in. Rivers already get this at their mouths (zone-river-banks.ts);
// this covers every other shoreline. The chances (15% at the edge, 7% one step
// in) are a user design request, not measured data. Like the river banks they
// are clumped: each 4×4-tile block gets its own random weight (mean 1), so
// stretches of shore are thick with plants and others bare.
//
// Runs after beaches and river banks. The plants are walkable 1×1 decorations,
// and `tryPlaceAt` skips Sand, Snow and Lava ground (Grass-tagged objects) and
// anything already occupied, so a beach or a river mouth keeps its tiles.

import { computeRoadDistanceField } from './zone-connections'
import { tryPlaceAt, isRotationallySymmetricFootprint, type PlacementState, type ZonePlacement } from './zone-population'
import { randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import type { CatalogMapObject } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { sidBiome, violatesIsolation } from './biome-isolation'

const WEED_SIDS = ['water_weed_1', 'water_weed_2']
const REED_SIDS = ['water_reed_1', 'water_reed_2']
/** Chance per land tile 1 and 2 steps (4-neighbour) from the water, before clumping. */
const EDGE_CHANCE = 0.15
const INNER_CHANCE = 0.07
const CLUMP_BLOCK = 4

export interface ScatterCoastMarshOptions {
  sizeX: number
  sizeZ: number
  waterNodes: Set<number>
  /** Tiles that must stay clear (roads, rivers). */
  excludedNodes: Set<number>
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  catalogById: Map<string, CatalogMapObject>
  state: PlacementState
  rng: () => number
}

export function scatterCoastMarsh(options: ScatterCoastMarshOptions): ZonePlacement[] {
  const { sizeX, sizeZ, waterNodes, excludedNodes, zoneIdByNode, zoneBiome, catalogById, state, rng } = options
  const placements: ZonePlacement[] = []
  const weeds = WEED_SIDS.filter((sid) => catalogById.has(sid))
  const reeds = REED_SIDS.filter((sid) => catalogById.has(sid))
  if (waterNodes.size === 0 || (weeds.length === 0 && reeds.length === 0)) return placements

  const dist = computeRoadDistanceField(waterNodes, sizeX, sizeZ, 2)
  const blockWeight = new Map<number, number>()
  const weightAt = (node: number): number => {
    const key = Math.floor(Math.floor(node / sizeX) / CLUMP_BLOCK) * 4096 + Math.floor((node % sizeX) / CLUMP_BLOCK)
    let w = blockWeight.get(key)
    if (w === undefined) { w = rng() * 2; blockWeight.set(key, w) }
    return w
  }

  for (let node = 0; node < dist.length; node++) {
    if (dist[node] < 1 || dist[node] > 2 || waterNodes.has(node) || excludedNodes.has(node)) continue
    const chance = dist[node] === 1 ? EDGE_CHANCE : INNER_CHANCE
    if (rng() >= chance * weightAt(node)) continue
    const biome = zoneBiome.get(zoneIdByNode[node])
    if (biome === undefined) continue
    // Weed at the water's edge, reeds one step in.
    const preferred = dist[node] === 1 ? weeds : reeds
    const list = preferred.length > 0 ? preferred : [...weeds, ...reeds]
    const sid = list[Math.floor(rng() * list.length)]
    if (violatesIsolation(sidBiome(sid, catalogById), biome)) continue
    if (tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) {
      const rotation = isRotationallySymmetricFootprint(sid, catalogById) ? randomDecorRotation(rng) : undefined
      placements.push({ tempId: state.nextTempId++, sid, node, rotation })
    }
  }
  return placements
}
