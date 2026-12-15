// ─── The tiles between two points of a stroke ────────────────────────────────
// A fast drag makes the pointer skip tiles between two samples, and a road or river with a missing tile is two lines. The tiles in between are filled in
// 4-connected (a diagonal step gets its corner tile too), because a road or river only continues through a side, never through a corner.

/** The tiles from `from` (left out) to `to` (included), each next to the one before it. Empty when the points are the same tile. */
export function lineTiles(from: number, to: number, sizeX: number): number[] {
  let x = from % sizeX
  let z = Math.floor(from / sizeX)
  const tx = to % sizeX
  const tz = Math.floor(to / sizeX)
  const out: number[] = []
  while (x !== tx || z !== tz) {
    // Each step goes along the axis with the longer way left, so the path stays close to the straight line between the points.
    const dx = tx - x
    const dz = tz - z
    if (Math.abs(dx) >= Math.abs(dz)) x += Math.sign(dx)
    else z += Math.sign(dz)
    out.push(z * sizeX + x)
  }
  return out
}
