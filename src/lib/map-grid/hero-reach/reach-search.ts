// ─── Hero reach search ────────────────────────────────────────────────────────
// Dijkstra from one start over labels (day, points spent that day). A label is `day * 1024 + spent`, so comparing labels as numbers is
// "fewer days first, then fewer points used on that day", which is monotone along a path: plain Dijkstra is exact.
// A step that does not fit into what is left of the day starts the next day (a hero cannot split a step; the game's exact rule for a
// partial step is unknown). Days count from 1.

import { MinHeap } from '@/lib/rmg/zone-connections'
import { buildStepCosts, type MovementParams } from './movement-model'

const DAY_SHIFT = 1024
const UNREACHED = 0x7fffffff

export interface ReachInput {
  sizeX: number
  sizeZ: number
  /** Biome id per tile (tilesMap). */
  tiles: ArrayLike<number>
  /** Road id per tile (roadsMap), 0 = none. */
  roads: ArrayLike<number>
  /** 1 = a hero cannot enter the tile. */
  blocked: Uint8Array
  /** Portal links (entrance node to linked entrance nodes), walked at no cost. */
  portalEdges: [number, number[]][]
  params: MovementParams
  /** The search stops expanding past this day. */
  maxDays: number
}

export interface ReachResult {
  /** Day the tile is reached on (1-based); 0 = not reached. */
  day: Uint8Array
  /** Points spent that day on arrival. */
  spent: Uint16Array
  /** The tile the hero came from, -1 for the start and for tiles not reached. */
  parent: Int32Array
}

export function searchReach(input: ReachInput, start: number, native: number | null): ReachResult {
  const { sizeX, sizeZ, tiles, roads, blocked, params, maxDays } = input
  const count = sizeX * sizeZ
  const costs = buildStepCosts(params, native)
  const portal = new Map(input.portalEdges)
  const label = new Int32Array(count).fill(UNREACHED)
  const parent = new Int32Array(count).fill(-1)
  const heap = new MinHeap()
  const startLabel = DAY_SHIFT
  label[start] = startLabel
  heap.push(startLabel, start)
  const mp = params.mpPerDay

  const relax = (from: number, to: number, cost: number, fromLabel: number): void => {
    const day = fromLabel >> 10
    const spent = fromLabel & (DAY_SHIFT - 1)
    let next: number
    if (spent + cost <= mp) next = day * DAY_SHIFT + spent + cost
    else if (day + 1 > maxDays) return
    else next = (day + 1) * DAY_SHIFT + cost
    if (next < label[to]) {
      label[to] = next
      parent[to] = from
      heap.push(next, to)
    }
  }

  for (let top = heap.pop(); top !== undefined; top = heap.pop()) {
    const [priority, node] = top
    if (priority !== label[node]) continue
    const x = node % sizeX
    const z = (node - x) / sizeX
    for (let dz = -1; dz <= 1; dz++) {
      const nz = z + dz
      if (nz < 0 || nz >= sizeZ) continue
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue
        const diagonal = dx !== 0 && dz !== 0
        if (diagonal && !params.allowDiagonal) continue
        const nx = x + dx
        if (nx < 0 || nx >= sizeX) continue
        const to = nz * sizeX + nx
        if (blocked[to]) continue
        // No check of the two tiles beside a diagonal step: in the game a hero passes between two blocked tiles (seen on the test map testDiagonal, from
        // (31,25) to (32,26) with (31,26) and (32,25) blocked, while a chest with all eight neighbours blocked stays out of reach).
        const slot = (tiles[to] & 7) * 3 + (roads[to] > 2 ? 2 : roads[to])
        relax(node, to, diagonal ? costs.diagonal[slot] : costs.straight[slot], priority)
      }
    }
    const links = portal.get(node)
    if (links) {
      for (const to of links) {
        if (blocked[to] || priority >= label[to]) continue
        label[to] = priority
        parent[to] = node
        heap.push(priority, to)
      }
    }
  }

  const day = new Uint8Array(count)
  const spent = new Uint16Array(count)
  for (let i = 0; i < count; i++) {
    if (label[i] === UNREACHED) continue
    day[i] = label[i] >> 10
    spent[i] = label[i] & (DAY_SHIFT - 1)
  }
  return { day, spent, parent }
}
