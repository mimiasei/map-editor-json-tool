// ─── Beautify: road shape (rules 29 and 31 of the generator, "tidy only") ────
// Nothing is routed between far-apart places. Two small jobs on roads that are already there, both limited to the selected area:
//  - a long dead-straight stretch of road is bent into a gentle curve with the same two ends, using the generator's winding cost and path smoothing;
//  - a mine or dwelling (barracks_) that has no road within a few tiles gets a short dirt spur to the nearest road, the generator's own spur rule.

import type { GameCatalog } from '@/lib/catalog/types'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import { extractMapContext } from '@/lib/map-extract'
import { computeFootprintTiles, entranceGroups } from '@/lib/map-grid/footprint'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { applyMapEdit } from '@/lib/map-save'
import type { MapContainer } from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { layRoads } from './on-map-linework'

/** Interior tiles of a straight stretch before it is worth bending. */
const MIN_STRAIGHT = 10
/** How far sideways a bend may go (tiles). */
const AMPLITUDE = 2
/** Tiles of road per S-bend. */
const WINDOW = 14
const TRIES = 12
/** A mine or dwelling with a road this close (any tile of its footprint, in tiles) is already connected. */
const NEAR_ROAD = 3
const MAX_SPUR = 14

export interface RoadShapeResult {
  container: MapContainer
  stretchesBent: number
  spursAdded: number
  /** Road tiles written (both kinds). */
  tilesChanged: number
}

export function shapeRoads(container: MapContainer, catalog: GameCatalog, mask: Uint8Array, rng: () => number): RoadShapeResult {
  const out: RoadShapeResult = { container, stretchesBent: 0, spursAdded: 0, tilesChanged: 0 }
  let current = container
  const ctx = extractMapContext(containerToRawBlocks(current))
  const { sizeX, sizeZ } = ctx
  const total = sizeX * sizeZ
  if (mask.length !== total) return out
  const inside = (n: number): boolean => mask[n] === 1

  const road = Int32Array.from(ctx.roadsMap as ArrayLike<number>)
  const solid = buildBlockedTileSet(ctx, catalog)
  // Anything a new road tile must not take: objects' own tiles and anchors (spawner placeholders have no solid cells), water, rivers, and the ground outside the area.
  const hard = new Set<number>(solid)
  for (const o of ctx.placedObjects) if (o.type === 0) hard.add(o.node)
  for (let n = 0; n < total; n++) if (ctx.waterMap[n] || ctx.riverNodes.has(n) || !inside(n)) hard.add(n)
  // Road tiles under or at an object stay as they are: that is where the road is needed.
  const keep = new Set<number>()
  for (const o of ctx.placedObjects) {
    if (o.type !== 0) continue
    const cells = computeFootprintTiles(findMapObject(catalog, o.sid), o.x, o.z, o.rotation)
    for (const c of cells) if (c.x >= 0 && c.z >= 0 && c.x < sizeX && c.z < sizeZ) keep.add(c.z * sizeX + c.x)
    for (const g of entranceGroups(cells, sizeX, sizeZ)) for (const n of g.protectedNodes) keep.add(n)
  }
  const at = (x: number, z: number): number => (x < 0 || z < 0 || x >= sizeX || z >= sizeZ ? -1 : z * sizeX + x)
  const roadAt = (x: number, z: number): number => { const n = at(x, z); return n < 0 ? 0 : road[n] }
  const write: Map<number, number> = new Map()

  // 1. Straight stretches. A tile is part of one when it has exactly two road neighbours on opposite sides, the same road type all three.
  const straight = (n: number, horizontal: boolean): boolean => {
    if (road[n] === 0 || !inside(n) || keep.has(n) || ctx.waterMap[n] || ctx.riverNodes.has(n) || solid.has(n)) return false
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    const a = roadAt(x - 1, z), b = roadAt(x + 1, z), c = roadAt(x, z - 1), d = roadAt(x, z + 1)
    const id = road[n]
    return horizontal ? a === id && b === id && c === 0 && d === 0 : c === id && d === id && a === 0 && b === 0
  }
  const seen = new Set<number>()
  for (const horizontal of [true, false]) {
    for (let n = 0; n < total; n++) {
      if (seen.has(n) || !straight(n, horizontal)) continue
      const step = horizontal ? 1 : sizeX
      // The run of straight tiles through n.
      let first = n
      while (first - step >= 0 && straight(first - step, horizontal)) first -= step
      let last = n
      while (last + step < total && straight(last + step, horizontal)) last += step
      const run: number[] = []
      for (let m = first; m <= last; m += step) { run.push(m); seen.add(m) }
            if (run.length < MIN_STRAIGHT) continue
      const start = first - step
      const goal = last + step
      if (start < 0 || goal >= total || road[start] === 0 || road[goal] === 0) continue
            const id = road[first]
      const runSet = new Set(run)
      // Other roads stay where they are and are not merged with: their tiles and the tiles beside them are closed to the new stretch.
      const blocked = new Set<number>(hard)
      for (let m = 0; m < total; m++) {
        if (road[m] === 0 || runSet.has(m) || m === start || m === goal) continue
        blocked.add(m)
        const mx = m % sizeX
        const mz = Math.floor(m / sizeX)
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const k = at(mx + dx, mz + dz); if (k >= 0 && k !== start && k !== goal && !runSet.has(k)) blocked.add(k) }
      }
      for (const m of run) blocked.delete(m)
      // A gentle S-bend per stretch of up to WINDOW tiles: out by 1-2 tiles at one point and back at another, four turns in all. Tried at random places until
      // the tiles are free. (The generator's winding cost zig-zags on open ground, and smoothPath straightens a bump whose straight line is clear, so neither fits.)
      const length = run.length + 1
      const sx = start % sizeX
      const sz = Math.floor(start / sizeX)
      let best: number[] | null = null
      for (let attempt = 0; attempt < TRIES && !best; attempt++) {
        const bends = Math.max(1, Math.floor(length / WINDOW))
        const path: number[] = [start]
        let ok = true
        for (let k = 0; k < bends && ok; k++) {
          const t0 = Math.round((k * length) / bends)
          const t1 = Math.round(((k + 1) * length) / bends)
          const span = t1 - t0
          const a1 = t0 + 2 + Math.floor(rng() * Math.max(1, span / 2 - 3))
          const a2 = Math.min(t1 - 2, a1 + 3 + Math.floor(rng() * Math.max(1, span / 2 - 2)))
          const side = rng() < 0.5 ? -1 : 1
          const depth = 1 + Math.floor(rng() * AMPLITUDE)
          // t is the tile along the old line (0 = start, length = goal), o the sideways offset.
          const at2 = (t: number, o: number): number => (horizontal ? at(sx + t, sz + side * o) : at(sx + side * o, sz + t))
          const tiles: number[] = []
          for (let t = t0 + 1; t <= a1; t++) tiles.push(at2(t, 0))
          for (let o = 1; o <= depth; o++) tiles.push(at2(a1, o))
          for (let t = a1 + 1; t <= a2; t++) tiles.push(at2(t, depth))
          for (let o = depth - 1; o >= 0; o--) tiles.push(at2(a2, o))
          for (let t = a2 + 1; t <= t1; t++) tiles.push(at2(t, 0))
          for (const n2 of tiles) {
            // Off the grid, or taken (the stretch's own old tiles were opened up above).
            if (n2 < 0 || (n2 !== goal && blocked.has(n2))) { ok = false; break }
            path.push(n2)
          }
        }
        if (ok && path[path.length - 1] === goal) best = path
      }
      if (!best) continue
      const onPath = new Set(best)
      for (const m of run) if (!onPath.has(m)) { write.set(m, 0); road[m] = 0 }
      for (const p of best) if (p !== start && p !== goal && road[p] === 0) { write.set(p, id); road[p] = id }
      out.stretchesBent++
    }
  }

  // 2. Spurs for mines and dwellings with no road close by.
  const needs = ctx.placedObjects.filter((o) => {
    if (o.type !== 0 || !(o.sid.startsWith('mine_') || o.sid.startsWith('barracks_')) || !inside(o.node)) return false
    const cells = computeFootprintTiles(findMapObject(catalog, o.sid), o.x, o.z, o.rotation)
    for (const c of cells) {
      for (let dz = -NEAR_ROAD; dz <= NEAR_ROAD; dz++) for (let dx = -NEAR_ROAD; dx <= NEAR_ROAD; dx++) if (roadAt(c.x + dx, c.z + dz) !== 0) return false
    }
    return true
  })
  if (needs.length > 0 && road.some((r) => r !== 0)) {
    const existingRoads = new Map<number, number>()
    road.forEach((r, n) => { if (r !== 0) existingRoads.set(n, r) })
    const added = layRoads({
      blocked: hard, sizeX, sizeZ, rng,
      catalogById: new Map(catalog.mapObjects.map((o) => [o.id, o])),
      existingRoads, spurChance: 1, cities: [],
      spurPoints: needs.map((o) => ({ sid: o.sid, node: o.node, rotation: o.rotation })),
      maxSpurLength: MAX_SPUR, spurStoneChance: 0,
    })
    for (const [node, roadId] of added) {
      if (!inside(node)) continue
      write.set(node, roadId); road[node] = roadId
    }
    out.spursAdded = new Set(needs.filter((o) => {
      const cells = computeFootprintTiles(findMapObject(catalog, o.sid), o.x, o.z, o.rotation)
      return cells.some((c) => [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([dx, dz]) => { const k = at(c.x + dx, c.z + dz); return k >= 0 && added.has(k) }))
    }).map((o) => o.key)).size
  }

  const changes = [...write].map(([node, roadId]) => ({ node, roadId })).filter((c) => (ctx.roadsMap[c.node] ?? 0) !== c.roadId)
  if (changes.length > 0) {
    current = applyMapEdit(current, { kind: 'paintRoad', changes }).container
    out.tilesChanged = changes.length
  }
  out.container = current
  return out
}
