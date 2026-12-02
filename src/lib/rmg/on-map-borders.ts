// ─── Border obstacles between zones, on a map somebody already started ───────
// Walls every zone border with the generator's own wall plugs (zone-boundary.ts sealBoundaryBand) and leaves gates open: wherever a road already
// crosses a border, and at least one gate on every border that has none, so no zone is shut in. Existing objects, water, roads and rivers are never covered.
// A gate is one tile wide (the two tiles of the crossing), so a guard standing on it cannot be walked around; the caller puts the guards on `gates`.
// Two steps: `planBorderGates` runs before the treasure and decoration layers (so they keep off the gate corridors), `wallZoneBorders` after them.

import type { CatalogMapObject } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { WALL_BAND_RADIUS, computeAllBoundaryTiles, placeBorderCoreWall, placeBorderScenery, sealBoundaryBand } from './zone-boundary'
import { borderDepthField, buildBorderBands, ringWidths } from './zone-border-bands'
import type { PlacementState, ZonePlacement } from './zone-population'

/** Borders longer than this get a second gate, at the far end. */
const SECOND_GATE_BORDER_TILES = 80
/** Zones that only touch at a corner are not connected by a border worth a gate. */
export const MIN_BORDER_TILES = 6
/** Road tiles of one border closer than this share a guard. */
const ROAD_GATE_SPACING = 4

export interface BorderGatePlan {
  /** The one-tile-wide corridor of every gate this plan opens: nothing is built on these tiles. */
  corridors: Set<number>
  /** One entry per gate (opened ones and road crossings), each the tiles a guard can stand on, best first: the crossing's two tiles, then the corridor tile behind each. */
  gates: number[][]
}

export function planBorderGates(options: {
  sizeX: number
  sizeZ: number
  zoneIdByNode: readonly number[]
  state: PlacementState
  roadNodes: ReadonlySet<number>
}): BorderGatePlan {
  const { sizeX, sizeZ, zoneIdByNode, state, roadNodes } = options
  const tileCount = sizeX * sizeZ

  // Per border: the tile on one side and its neighbour across (the crossing a hero walks over).
  const pairs = new Map<string, { n: number; m: number }[]>()
  const addBorder = (n: number, m: number): void => {
    if (zoneIdByNode[n] === zoneIdByNode[m]) return
    const key = `${Math.min(zoneIdByNode[n], zoneIdByNode[m])}:${Math.max(zoneIdByNode[n], zoneIdByNode[m])}`
    const list = pairs.get(key)
    if (list) list.push({ n, m })
    else pairs.set(key, [{ n, m }])
  }
  for (let n = 0; n < tileCount; n++) {
    if (n % sizeX < sizeX - 1) addBorder(n, n + 1)
    if (n + sizeX < tileCount) addBorder(n, n + sizeX)
  }

  const distance = (a: number, b: number): number => Math.hypot((a % sizeX) - (b % sizeX), Math.floor(a / sizeX) - Math.floor(b / sizeX))

  const corridors = new Set<number>()
  const gates: number[][] = []
  // The border is the sealed core and, outside it, the scenery rings (zone-border-bands.ts): a gate is one tile wide and has to run through all of it, or the
  // rings close its far end and the guard stands in a dead end.
  const { blend, fringe } = ringWidths(sizeX, sizeZ)
  const reach = WALL_BAND_RADIUS + blend + fringe
  /** The straight line of tiles through a crossing, `reach` tiles out on each side; tiles off the map (or past a row end) are left out. */
  const corridorOf = (n: number, m: number): number[] => {
    const d = m - n
    const row = (node: number): number => Math.floor(node / sizeX)
    const tiles: number[] = []
    for (let k = 0; k <= reach; k++) {
      for (const node of k === 0 ? [n, m] : [n - k * d, m + k * d]) {
        if (node < 0 || node >= tileCount) continue
        if (d === 1 && row(node) !== row(n)) continue
        tiles.push(node)
      }
    }
    return tiles
  }
  const openGate = ({ n, m }: { n: number; m: number }): void => {
    const d = m - n
    for (const node of corridorOf(n, m)) corridors.add(node)
    gates.push([n, m, n - d, m + d].filter((node) => node >= 0 && node < tileCount))
  }
  for (const crossings of pairs.values()) {
    if (crossings.length < MIN_BORDER_TILES) continue
    // Roads already cross this border: they are the gates, and each gets a guard (parallel road tiles count as one crossing).
    const guarded: number[] = []
    for (const c of crossings) {
      if (!roadNodes.has(c.n) || !roadNodes.has(c.m) || guarded.some((g) => distance(g, c.n) < ROAD_GATE_SPACING)) continue
      guarded.push(c.n)
      gates.push([c.n, c.m])
    }
    // Only a road that really crosses is the gate; one that runs alongside the border does not let anybody through.
    if (guarded.length > 0) continue
    // The whole one-wide corridor has to be free, from the zone's own ground on one side to the other, or the guard would stand in a wall with no way through.
    const corridorFree = ({ n, m }: { n: number; m: number }): boolean => corridorOf(n, m).every((node) => !state.blocked.has(node))
    const open = crossings.filter(({ n, m }) => !state.blocked.has(n) && !state.blocked.has(m))
    const free = open.filter(corridorFree).length > 0 ? open.filter(corridorFree) : open
    if (free.length === 0) continue
    const mx = crossings.reduce((s, c) => s + (c.n % sizeX), 0) / crossings.length
    const mz = crossings.reduce((s, c) => s + Math.floor(c.n / sizeX), 0) / crossings.length
    const centre = [...free].sort((a, b) => Math.hypot((a.n % sizeX) - mx, Math.floor(a.n / sizeX) - mz) - Math.hypot((b.n % sizeX) - mx, Math.floor(b.n / sizeX) - mz))[0]
    openGate(centre)
    if (crossings.length > SECOND_GATE_BORDER_TILES) openGate(free.reduce((far, c) => (distance(c.n, centre.n) > distance(far.n, centre.n) ? c : far), centre))
  }

  return { corridors, gates }
}

export function wallZoneBorders(options: {
  sizeX: number
  sizeZ: number
  zoneIdByNode: readonly number[]
  zoneBiome: Map<number, BiomeId>
  mapObjects: CatalogMapObject[]
  catalogById: Map<string, CatalogMapObject>
  state: PlacementState
  rng: () => number
  /** Road, river and water tiles: always left open. */
  openNodes: ReadonlySet<number>
  plan: BorderGatePlan
}): ZonePlacement[] {
  const { sizeX, sizeZ, zoneIdByNode, state } = options
  const ids = [...zoneIdByNode]
  const keepOpen = new Set([...options.openNodes, ...options.plan.corridors])
  const bands = buildBorderBands(options.mapObjects, options.catalogById)
  const common = { sizeX, sizeZ, zoneIdByNode: ids, zoneBiome: options.zoneBiome, mapObjects: options.mapObjects, catalogById: options.catalogById, state, rng: options.rng, keepOpen, bands }
  // The border as bands (zone-border-bands.ts): the sealed core of mountains, the gaps in it plugged, then the scenery rings around it.
  const core = placeBorderCoreWall(common)
  const plugs = sealBoundaryBand({
    sizeX, sizeZ, zoneIdByNode: ids, zoneBiome: options.zoneBiome, mapObjects: options.mapObjects, catalogById: options.catalogById,
    isBlocked: (node) => state.blocked.has(node), keepOpen, importantNodes: new Set(state.usedAnchors), state, rng: options.rng, bands,
  })
  return [...core, ...plugs, ...placeBorderScenery(common)]
}

/** How many tiles on each side of a crossing the border reaches (sealed core plus scenery rings): a gate has to run at least this far. */
export function gateReach(sizeX: number, sizeZ: number): number {
  const { blend, fringe } = ringWidths(sizeX, sizeZ)
  return WALL_BAND_RADIUS + blend + fringe
}

/**
 * Last check on every gate, on the finished map: walk from its guard to each of the two zones the way a hero does (8 directions) and, where the way
 * is shut by the border's own wall objects, take out the fewest of them that opens it. The planned corridor is straight, so a border that bends,
 * or the corner of another border's wall, can still close its far end; this finds that on the real objects instead of guessing at it beforehand.
 */
export function carveGates(options: {
  sizeX: number
  sizeZ: number
  zoneIdByNode: readonly number[]
  gates: readonly number[][]
  /** Tiles with a guard: the gate guard stands on one tile of each gate, and a hero walks past the others. */
  guardNodes: ReadonlySet<number>
  /** Tiles a hero cannot walk on now. */
  blocked: ReadonlySet<number>
  /** Tiles blocked by something other than this run's wall objects (water, cliffs, the user's objects): never carved. */
  hard: ReadonlySet<number>
  /** For each tile covered by a wall object, the ids of the wall objects covering it. */
  wallsAt: ReadonlyMap<number, readonly number[]>
}): { removeIds: Set<number>; opened: Set<number>; shut: number } {
  const { sizeX, sizeZ, zoneIdByNode, gates, guardNodes, blocked, hard, wallsAt } = options
  const tileCount = sizeX * sizeZ
  const reach = gateReach(sizeX, sizeZ)
  const depth = borderDepthField(computeAllBoundaryTiles(zoneIdByNode as number[], sizeX, sizeZ), sizeX, sizeZ, reach + 1)
  const removeIds = new Set<number>()
  const opened = new Set<number>()
  let shut = 0
  const radius = reach * 3 + 8

  for (const gate of gates) {
    const guard = gate.find((node) => guardNodes.has(node))
    if (guard === undefined) continue
    const zones = [...new Set(gate.map((node) => zoneIdByNode[node]))]
    const gx = guard % sizeX
    const gz = Math.floor(guard / sizeX)
    for (const zone of zones) {
      // 0-1 search: a free tile costs nothing, a tile held only by wall objects costs one, anything else is a wall.
      const cost = new Map<number, number>([[guard, 0]])
      const parent = new Map<number, number>()
      const queue: number[] = [guard]
      let head = 0
      let target = -1
      const push = (node: number, c: number, from: number): void => {
        if ((cost.get(node) ?? Infinity) <= c) return
        cost.set(node, c)
        parent.set(node, from)
        if (c === (cost.get(from) ?? 0)) queue.splice(head, 0, node) // free step: before the dearer ones
        else queue.push(node)
      }
      while (head < queue.length) {
        const cur = queue[head++]
        const c = cost.get(cur) ?? 0
        if (zoneIdByNode[cur] === zone && depth[cur] === -1 && !blocked.has(cur)) { target = cur; break }
        const cx = cur % sizeX
        const cz = Math.floor(cur / sizeX)
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = cx + dx
            const z = cz + dz
            if ((dx === 0 && dz === 0) || x < 0 || x >= sizeX || z < 0 || z >= sizeZ || Math.hypot(x - gx, z - gz) > radius) continue
            const next = z * sizeX + x
            if (next >= tileCount) continue
            if (!blocked.has(next)) push(next, c, cur)
            else if (!hard.has(next) && wallsAt.has(next)) push(next, c + 1, cur)
          }
        }
      }
      if (target === -1) { shut++; continue }
      for (let node = target; node !== guard; node = parent.get(node) as number) {
        if (!blocked.has(node)) continue
        for (const id of wallsAt.get(node) ?? []) removeIds.add(id)
        opened.add(node)
      }
    }
  }
  return { removeIds, opened, shut }
}
