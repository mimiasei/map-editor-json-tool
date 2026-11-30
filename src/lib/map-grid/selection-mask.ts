// ─── Map Grid selection area ──────────────────────────────────────────────────
// The tile area painting is limited to (marquee or lasso), as in photo editors. A mask is one byte per tile (`z * sizeX + x`), 1 = selected.
// Everything here is pure; the Select tool builds the mask and every paint tool asks `isAllowed`.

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
