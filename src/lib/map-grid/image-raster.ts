// ─── Pixel-grid helpers shared by the image readers ──────────────────────────────────────────────────────────────────────────────────────────
// Both the colour-legend reader (image-legend.ts) and the land/water reducer (image-reduce.ts) work on a grid of class indices (one byte per image pixel): they remove specks, fill
// pixels that matched nothing, and shrink the grid to the map size by majority vote (the Map Grid's own image import smooths when it shrinks, which mixes colours that were never
// in the image). Tiles use the map's node order: node = z * size + x, z counted from the bottom, so image row 0 is the top.

/** The class value of a pixel that matched nothing yet. */
export const UNSET = 255
export const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

/** Connected blobs (4 directions) of the pixels `pick` accepts. */
export function blobs(width: number, height: number, pick: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(width * height)
  const out: number[][] = []
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !pick(start)) continue
    const pixels: number[] = []
    const stack = [start]
    seen[start] = 1
    while (stack.length > 0) {
      const n = stack.pop() as number
      pixels.push(n)
      const x = n % width
      const y = (n - x) / width
      for (const [dx, dy] of N4) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const m = ny * width + nx
        if (!seen[m] && pick(m)) { seen[m] = 1; stack.push(m) }
      }
    }
    out.push(pixels)
  }
  return out
}

/** Gives every `UNSET` pixel the class of the nearest set one (breadth first). */
export function fillUnset(entry: Uint8Array, width: number, height: number): void {
  let frontier: number[] = []
  for (let i = 0; i < entry.length; i++) if (entry[i] !== UNSET) frontier.push(i)
  while (frontier.length > 0) {
    const next: number[] = []
    for (const n of frontier) {
      const x = n % width
      const y = (n - x) / width
      for (const [dx, dy] of N4) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const m = ny * width + nx
        if (entry[m] === UNSET) { entry[m] = entry[n]; next.push(m) }
      }
    }
    frontier = next
  }
}

/** A blob of fewer pixels than this is a speck (anti-aliasing, a drawn digit). */
export function speckThreshold(width: number, height: number): number {
  return Math.max(8, Math.round(width * height / 5000))
}

/** Every blob of class `e` (for each class `e` that `skip` does not exclude) smaller than `threshold` takes the class that surrounds it most. Returns how many blobs it merged. */
export function mergeSpecks(entry: Uint8Array, width: number, height: number, classes: number, threshold: number, skip: (e: number) => boolean = () => false): number {
  let merged = 0
  for (let e = 0; e < classes; e++) {
    if (skip(e)) continue
    for (const pixels of blobs(width, height, (i) => entry[i] === e)) {
      if (pixels.length >= threshold) continue
      const votes = new Map<number, number>()
      for (const n of pixels) {
        const x = n % width
        const y = (n - x) / width
        for (const [dx, dy] of N4) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const v = entry[ny * width + nx]
          if (v !== e) votes.set(v, (votes.get(v) ?? 0) + 1)
        }
      }
      const top = [...votes].sort((a, b) => b[1] - a[1])[0]
      if (top) { for (const n of pixels) entry[n] = top[0]; merged++ }
    }
  }
  return merged
}

/** Shrinks (or stretches) the class grid to `sizeX` x `sizeZ` tiles in node order (node = z * sizeX + x), each tile taking the class most of its pixels have (the lowest class wins a tie). */
export function downscaleMajority(entry: Uint8Array, width: number, height: number, sizeX: number, sizeZ: number, classes: number): Uint8Array {
  const out = new Uint8Array(sizeX * sizeZ)
  const tally = new Uint16Array(classes)
  for (let row = 0; row < sizeZ; row++) {
    for (let x = 0; x < sizeX; x++) {
      const x0 = Math.floor(x * width / sizeX)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / sizeX))
      const y0 = Math.floor(row * height / sizeZ)
      const y1 = Math.max(y0 + 1, Math.floor((row + 1) * height / sizeZ))
      tally.fill(0)
      for (let y = y0; y < y1; y++) for (let xx = x0; xx < x1; xx++) tally[entry[y * width + xx]]++
      let top = 0
      for (let e = 1; e < classes; e++) if (tally[e] > tally[top]) top = e
      out[(sizeZ - 1 - row) * sizeX + x] = top
    }
  }
  return out
}
