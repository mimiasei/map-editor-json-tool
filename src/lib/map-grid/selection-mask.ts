// ─── Map Grid selection area ──────────────────────────────────────────────────
// The tile area painting is limited to (marquee or lasso), as in photo editors. A mask is one byte per tile (`z * sizeX + x`), 1 = selected.
// Everything here is pure; the Select tool builds the mask and every paint tool asks `isAllowed`.

import type { GameCatalog } from '@/lib/catalog/types'
import { objectBlockedCells } from './passability'

export type MaskMode = 'replace' | 'add' | 'subtract'

export function maskFromNodes(nodes: Iterable<number>, tileCount: number): Uint8Array {
  const mask = new Uint8Array(tileCount)
  for (const n of nodes) if (n >= 0 && n < tileCount) mask[n] = 1
  return mask
}

/** `next` is the area just dragged. Returns null when nothing is left selected. */
export function combineMask(prev: Uint8Array | null, next: Uint8Array, mode: MaskMode): Uint8Array | null {
  const out = mode === 'replace' || !prev ? new Uint8Array(next.length) : prev.slice()
  if (mode === 'subtract') {
    if (!prev) return null
    for (let i = 0; i < out.length; i++) if (next[i]) out[i] = 0
  } else {
    for (let i = 0; i < out.length; i++) if (next[i]) out[i] = 1
  }
  return maskCount(out) > 0 ? out : null
}

export function invertMask(mask: Uint8Array): Uint8Array | null {
  const out = new Uint8Array(mask.length)
  for (let i = 0; i < out.length; i++) out[i] = mask[i] ? 0 : 1
  return maskCount(out) > 0 ? out : null
}

export function maskCount(mask: Uint8Array): number {
  let n = 0
  for (let i = 0; i < mask.length; i++) n += mask[i]
  return n
}

/** No area = everything is allowed. */
export function isAllowed(mask: Uint8Array | null, node: number): boolean {
  return mask === null || mask[node] === 1
}

export function filterNodes(nodes: number[], mask: Uint8Array | null): number[] {
  return mask === null ? nodes : nodes.filter((n) => mask[n] === 1)
}

/**
 * The selected tiles within `width` tiles (8 directions) of a tile outside the area. The map's own border does not count as outside,
 * so a selection reaching the map edge has no fuzzy edge there.
 */
export function edgeBand(mask: Uint8Array, sizeX: number, sizeZ: number, width: number): Uint8Array {
  const dist = new Uint16Array(mask.length)
  const queue: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) { dist[i] = 0; queue.push(i) }
  }
  const band = new Uint8Array(mask.length)
  // Breadth-first from every unselected tile; a selected tile's distance is its steps to the nearest one.
  for (let head = 0; head < queue.length; head++) {
    const node = queue[head]
    const d = dist[node]
    if (d >= width) continue
    const x = node % sizeX
    const z = (node - x) / sizeX
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
        const n = nz * sizeX + nx
        if (!mask[n] || dist[n] !== 0) continue
        dist[n] = d + 1
        band[n] = 1
        queue.push(n)
      }
    }
  }
  return band
}

/** Boundary of the area as runs `[x1, z1, x2, z2]` in tile corners (x right, z up); a run is one straight stretch between a selected and an unselected tile. */
export function maskOutline(mask: Uint8Array, sizeX: number, sizeZ: number): [number, number, number, number][] {
  const sel = (x: number, z: number): boolean => x >= 0 && z >= 0 && x < sizeX && z < sizeZ && mask[z * sizeX + x] === 1
  const runs: [number, number, number, number][] = []
  // Horizontal runs along the bottom side (z) of row z.
  for (let z = 0; z <= sizeZ; z++) {
    let start = -1
    for (let x = 0; x <= sizeX; x++) {
      const edge = x < sizeX && sel(x, z) !== sel(x, z - 1)
      if (edge && start < 0) start = x
      if (!edge && start >= 0) { runs.push([start, z, x, z]); start = -1 }
    }
  }
  // Vertical runs along the left side (x) of column x.
  for (let x = 0; x <= sizeX; x++) {
    let start = -1
    for (let z = 0; z <= sizeZ; z++) {
      const edge = z < sizeZ && sel(x, z) !== sel(x - 1, z)
      if (edge && start < 0) start = z
      if (!edge && start >= 0) { runs.push([x, start, x, z]); start = -1 }
    }
  }
  return runs
}

/**
 * The boundary as SVG path data in screen pixels (z up in the mask, y down on screen), one closed loop per outline, every loop running clockwise on screen
 * (the selected tiles on its right). A dashed stroke animated along the path then runs round the area; separate unit segments (as `maskOutline` gives) each
 * run their own way, so their dashes went right on every horizontal side and up on every vertical one.
 */
export function maskOutlinePath(mask: Uint8Array, sizeX: number, sizeZ: number, cellPx: number): string {
  const sel = (x: number, r: number): boolean => x >= 0 && r >= 0 && x < sizeX && r < sizeZ && mask[(sizeZ - 1 - r) * sizeX + x] === 1
  const W = sizeX + 1
  const next = new Map<number, number[]>() // vertex (y * W + x) -> the vertices its edges lead to
  const add = (x1: number, y1: number, x2: number, y2: number): void => {
    const key = y1 * W + x1
    const list = next.get(key)
    if (list) list.push(y2 * W + x2); else next.set(key, [y2 * W + x2])
  }
  for (let r = 0; r < sizeZ; r++) for (let x = 0; x < sizeX; x++) {
    if (!sel(x, r)) continue
    if (!sel(x, r - 1)) add(x, r, x + 1, r)
    if (!sel(x + 1, r)) add(x + 1, r, x + 1, r + 1)
    if (!sel(x, r + 1)) add(x + 1, r + 1, x, r + 1)
    if (!sel(x - 1, r)) add(x, r + 1, x, r)
  }
  let d = ''
  for (const [start] of next) {
    while ((next.get(start)?.length ?? 0) > 0) {
      const corners: number[] = [start]
      let at = start
      for (;;) {
        const list = next.get(at) as number[]
        const to = list.pop() as number
        if (to === start && corners.length > 1) break
        corners.push(to)
        at = to
        if (!next.get(at)?.length) break
      }
      // Only the corners: a vertex between two collinear edges adds nothing.
      const pts = corners.map((v) => [v % W, Math.floor(v / W)])
      const keep = pts.filter((p, i) => {
        const a = pts[(i + pts.length - 1) % pts.length]
        const b = pts[(i + 1) % pts.length]
        return (p[0] - a[0]) * (b[1] - p[1]) !== (p[1] - a[1]) * (b[0] - p[0])
      })
      d += keep.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0] * cellPx} ${p[1] * cellPx}`).join('') + 'Z'
    }
  }
  return d
}

export interface PaintArea {
  mask: Uint8Array
  /** The fuzzy edge band (null when the fuzzy edge is off). */
  edge: Uint8Array | null
}

/**
 * Whether an object may be painted at `node`: its anchor and every solid footprint cell must lie inside the area, and on the fuzzy edge only a
 * non-blocking object (no solid cell) is allowed.
 */
export function placementAllowed(sid: string, node: number, rotation: number | undefined, area: PaintArea, sizeX: number, sizeZ: number, catalog: GameCatalog | null): boolean {
  if (!area.mask[node]) return false
  const x = node % sizeX
  const z = (node - x) / sizeX
  const solid = objectBlockedCells(sid, x, z, catalog, false, rotation)
  for (const cell of solid) {
    if (cell.x < 0 || cell.z < 0 || cell.x >= sizeX || cell.z >= sizeZ) continue
    const n = cell.z * sizeX + cell.x
    if (!area.mask[n] || area.edge?.[n]) return false
  }
  // A solid object's anchor can sit on the edge band while its solid cells do not; the band applies to what blocks, so the anchor of a blocking object counts too.
  if (solid.length > 0 && area.edge?.[node]) return false
  return true
}
