// ─── Water mountains for the random map generator and Generate on map ────────
// The H3 importer turns a rock or reef standing in the sea into OE water mountains (`mountain_water_big_1..3`, 2x2, and `mountain_water_small_1..3`,
// 1x1): the blocked water cells are packed like a land range, biggest first with a random skip, from the water models only, never repeating the model
// beside it (`packMountainClusterVaried` with the water pool of h3-decoration-pools.ts). This does the same for generated maps: blobs of water cells
// are picked, then packed that way.
//
// Where: mostly on the water next to land. The odds fall with the distance from the nearest land tile, measured on the whole map (so a selection
// that is only the middle of a lake gets few). Measured on the shipped maps with water mountains (The_Mysterious_Island, h3_titans_winter,
// Thirst_for_Power): objects per water tile were about 1.7 % at 1 tile from land, 1.6 % at 2, 0.8 % at 3, 0.15 % at 4 and beyond, and the maps with
// the most water mountains kept them within 6 tiles of land. The seed chances below give a similar curve; they are not the game's own rule.

import type { GameCatalog } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { createH3DecorationPicker } from '@/lib/h3-import/h3-decoration-pools'
import { packMountainClusterVaried, randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import type { ZonePlacement } from './zone-population'

/** Chance that a free water tile at this distance from land (index) starts a blob. About 3 tiles per blob once grown. */
const SEED_CHANCE = [0, 0.03, 0.016, 0.008, 0.003, 0.001]
const MAX_DISTANCE = SEED_CHANCE.length - 1
const MAX_BLOB = 6

export interface WaterMountainOptions {
  sizeX: number
  sizeZ: number
  catalog: GameCatalog
  /** Every water tile on the map, also outside `allowed`: the distance to land is measured on all of it. */
  waterNodes: ReadonlySet<number>
  /** Tiles that hold something already (objects, roads, rivers): never covered. */
  occupied: ReadonlySet<number>
  /** Where a mountain may stand, for a run that is confined to an area. */
  allowed?: (node: number) => boolean
  rng: () => number
  /** Scales the seed chances; 1 is the measured curve, 0 places none. */
  density?: number
  nextTempId: () => number
}

/** Tiles from the nearest land tile (a tile that is not water) for the water tiles within `MAX_DISTANCE`; 8-neighbour steps. */
function distanceFromLand(sizeX: number, sizeZ: number, waterNodes: ReadonlySet<number>): Map<number, number> {
  const dist = new Map<number, number>()
  let frontier: number[] = []
  for (const node of waterNodes) {
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    let touchesLand = false
    for (let dz = -1; dz <= 1 && !touchesLand; dz++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx
      const nz = z + dz
      if (nx >= 0 && nx < sizeX && nz >= 0 && nz < sizeZ && !waterNodes.has(nz * sizeX + nx)) { touchesLand = true; break }
    }
    if (touchesLand) { dist.set(node, 1); frontier.push(node) }
  }
  for (let d = 2; d <= MAX_DISTANCE; d++) {
    const next: number[] = []
    for (const node of frontier) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
        const m = nz * sizeX + nx
        if (waterNodes.has(m) && !dist.has(m)) { dist.set(m, d); next.push(m) }
      }
    }
    frontier = next
  }
  return dist
}

export function scatterWaterMountains(o: WaterMountainOptions): ZonePlacement[] {
  const { sizeX, sizeZ, rng } = o
  const density = o.density ?? 1
  if (density <= 0 || o.waterNodes.size === 0) return []
  const picker = createH3DecorationPicker(o.catalog)
  if (picker.waterMountainSizes().length === 0) return []
  const dist = distanceFromLand(sizeX, sizeZ, o.waterNodes)
  const usable = (node: number): boolean => dist.has(node) && !o.occupied.has(node) && (o.allowed?.(node) ?? true)

  const field = new Map<number, { x: number; z: number }>()
  // Row by row, so the same seed gives the same map.
  for (const node of [...dist.keys()].sort((a, b) => a - b)) {
    if (field.has(node) || !usable(node) || rng() >= SEED_CHANCE[dist.get(node) as number] * density) continue
    // A blob grows along the coast: it only takes neighbours as close to land as a tile it already holds, or one step further out.
    const blob = [node]
    field.set(node, { x: node % sizeX, z: Math.floor(node / sizeX) })
    const size = 1 + Math.floor(rng() * MAX_BLOB)
    for (let tries = 0; blob.length < size && tries < size * 6; tries++) {
      const from = blob[Math.floor(rng() * blob.length)]
      const [dx, dz] = [[-1, 0], [1, 0], [0, -1], [0, 1]][Math.floor(rng() * 4)]
      const nx = (from % sizeX) + dx
      const nz = Math.floor(from / sizeX) + dz
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      const m = nz * sizeX + nx
      if (field.has(m) || !usable(m) || (dist.get(m) as number) > (dist.get(from) as number) + 1) continue
      blob.push(m)
      field.set(m, { x: nx, z: nz })
    }
  }
  if (field.size === 0) return []

  // The same packing as a land range, from the water models only.
  const waterPicker = {
    ...picker,
    mountainSizes: () => picker.waterMountainSizes(),
    pickMountain: (_biome: BiomeId, pieceSize: number, pickRng: () => number, avoid?: string[]) => picker.pickWaterMountain(pieceSize, pickRng, avoid),
  }
  const placements: ZonePlacement[] = []
  for (const p of packMountainClusterVaried([...field.values()], () => 1 as BiomeId, waterPicker, rng)) {
    // The packer names the corner cell of a 2x2, but the catalog footprint of a 2x2 (pivot 0,0) covers x..x+1 and z-1..z, so the anchor goes one row down
    // (checked with computeFootprintTiles). The 2x2 is turned like every other piece: in the shipped maps' rotated 2x2 mountains (~2750 pieces, rotations 1-3 in equal
    // shares) the rotation-0 footprint overlaps neighbours less than any footprint moved by a quarter turn, so a turn leaves the occupied cells where the packer chose them.
    const big = p.sid.includes('_big_')
    placements.push({ tempId: o.nextTempId(), sid: p.sid, node: (p.anchor.z + (big ? 1 : 0)) * sizeX + p.anchor.x, rotation: randomDecorRotation(rng) })
  }
  return placements
}
