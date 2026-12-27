// ─── What the Select tool's copy takes besides objects, and what pasting it writes ─────────────────────────────────────────────────────────────
// Each layer is switched on in the Select row's copy settings. A layer that was not copied is absent from the clip's tiles and a paste leaves it
// alone; a layer that was copied is written over the pasted area, empty tiles included (a road-free tile erases the road under it), like water.
// Rivers are copied as which tiles hold one: their shape codes come from the neighbours (river-shape.ts), so a flipped or turned copy gets right shapes.

import type { GroundTile } from '@/lib/map-grid/clipboard'
import { computeShapeChanges } from '@/lib/map-grid/river-shape'
import type { MapSaveEdit } from '@/lib/map-save'

export interface CopyLayers {
  objects: boolean
  /** Water, elevation and ramps. */
  ground: boolean
  terrain: boolean
  roads: boolean
  rivers: boolean
  zones: boolean
}

/** What copy took before layers existed: objects, and the water and elevation of the selection area. */
export const DEFAULT_COPY_LAYERS: CopyLayers = { objects: true, ground: true, terrain: false, roads: false, rivers: false, zones: false }

/** The dot colour of each layer wherever the layers are listed (the chips under the Select row, the library cards and filters). */
export const COPY_LAYER_COLORS: Record<keyof CopyLayers, string> = {
  objects: '#f59e0b', ground: '#38bdf8', terrain: '#84cc16', roads: '#d6a55c', rivers: '#60a5fa', zones: '#c084fc',
}

export const COPY_LAYER_KEYS = ['objects', 'ground', 'terrain', 'roads', 'rivers', 'zones'] as const

/** The per-tile layers that need the selection area (objects come from the selection itself). */
export function copiesTiles(layers: CopyLayers): boolean {
  return layers.ground || layers.terrain || layers.roads || layers.rivers || layers.zones
}

export interface TileMaps {
  sizeX: number
  waterMap: readonly number[]
  levelsMap: readonly number[]
  climbsMap: readonly number[]
  tilesMap: readonly number[]
  roadsMap: readonly number[]
  customAreasPainting: readonly number[]
  riverNodes: ReadonlyMap<number, { s: number; isWaterfall: boolean }>
}

/** The tiles of the area with the switched-on layers. Water, elevation and ramps are left out when the area has none (nothing to paste), as before. */
export function collectAreaTiles(area: ArrayLike<boolean | number>, layers: CopyLayers, m: TileMaps): (GroundTile & { x: number; z: number })[] {
  const tiles: (GroundTile & { x: number; z: number })[] = []
  for (let node = 0; node < area.length; node++) {
    if (!area[node]) continue
    const tile: GroundTile & { x: number; z: number } = { x: node % m.sizeX, z: Math.floor(node / m.sizeX), dx: 0, dz: 0 }
    if (layers.ground) { tile.water = m.waterMap[node] ?? 0; tile.level = m.levelsMap[node] ?? 0; tile.climb = m.climbsMap[node] ? 1 : 0 }
    if (layers.terrain) tile.biome = m.tilesMap[node] ?? 0
    if (layers.roads) tile.road = m.roadsMap[node] ?? 0
    if (layers.rivers) { const r = m.riverNodes.get(node); tile.river = r ? (r.isWaterfall ? 2 : 1) : 0 }
    if (layers.zones) tile.zone = m.customAreasPainting[node] ?? 0
    tiles.push(tile)
  }
  const onlyGround = layers.ground && !layers.terrain && !layers.roads && !layers.rivers && !layers.zones
  if (onlyGround && !tiles.some((g) => g.water !== 0 || g.level !== 0 || g.climb !== 0)) return []
  return tiles
}

/**
 * The edits that write a clip's tiles with its origin at (originX, originZ), in the order that keeps them valid: elevation first (raising a tile
 * clears its water), then water, ramps, terrain, roads, rivers, zones. Only tiles that differ from the map are written.
 */
export function planTileEdits(tiles: readonly GroundTile[], originX: number, originZ: number, sizeZ: number, m: TileMaps): MapSaveEdit[] {
  const { sizeX } = m
  const level: { node: number; level: number }[] = []
  const water: { node: number; waterId: number }[] = []
  const climb: { node: number; climb: 0 | 1 }[] = []
  const terrain: { node: number; biomeId: number }[] = []
  const road: { node: number; roadId: number }[] = []
  const zone: { node: number; zoneId: number }[] = []
  const riverAdd = new Map<number, boolean>()
  const riverRemove: number[] = []
  for (const g of tiles) {
    const x = originX + g.dx
    const z = originZ + g.dz
    if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
    const node = z * sizeX + x
    if (g.level !== undefined && (m.levelsMap[node] ?? 0) !== g.level) level.push({ node, level: g.level })
    if (g.water !== undefined && (m.waterMap[node] ?? 0) !== g.water) water.push({ node, waterId: g.water })
    if (g.climb !== undefined && (m.climbsMap[node] ? 1 : 0) !== g.climb) climb.push({ node, climb: g.climb })
    if (g.biome !== undefined && g.biome > 0 && (m.tilesMap[node] ?? 0) !== g.biome) terrain.push({ node, biomeId: g.biome })
    if (g.road !== undefined && (m.roadsMap[node] ?? 0) !== g.road) road.push({ node, roadId: g.road })
    if (g.zone !== undefined && (m.customAreasPainting[node] ?? 0) !== g.zone) zone.push({ node, zoneId: g.zone })
    if (g.river !== undefined) {
      if (g.river > 0) riverAdd.set(node, g.river === 2)
      else if (m.riverNodes.has(node)) riverRemove.push(node)
    }
  }
  const edits: MapSaveEdit[] = []
  if (level.length > 0) edits.push({ kind: 'paintLevel', changes: level })
  if (water.length > 0) edits.push({ kind: 'paintWater', changes: water })
  if (climb.length > 0) edits.push({ kind: 'paintClimb', changes: climb })
  if (terrain.length > 0) edits.push({ kind: 'paintTerrain', changes: terrain })
  if (road.length > 0) edits.push({ kind: 'paintRoad', changes: road })
  if (riverAdd.size > 0 || riverRemove.length > 0) {
    // Shapes are rebuilt from the neighbours, for the new tiles and for every old river tile beside a change.
    const after = new Set<number>(m.riverNodes.keys())
    for (const n of riverRemove) after.delete(n)
    for (const n of riverAdd.keys()) after.add(n)
    const touched = new Set<number>([...riverAdd.keys(), ...riverRemove])
    for (const n of [...touched]) {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (x + dx >= 0 && x + dx < sizeX && z + dz >= 0 && z + dz < sizeZ) touched.add((z + dz) * sizeX + x + dx)
      }
    }
    const changes = computeShapeChanges(touched, after, sizeX, sizeZ).map((c) => ({ node: c.node, s: c.s, isWaterfall: riverAdd.has(c.node) ? riverAdd.get(c.node) : m.riverNodes.get(c.node)?.isWaterfall }))
    edits.push({ kind: 'paintRiver', changes, ...(riverRemove.length > 0 ? { deletions: riverRemove } : {}) })
  }
  if (zone.length > 0) edits.push({ kind: 'paintZone', changes: zone })
  return edits
}
