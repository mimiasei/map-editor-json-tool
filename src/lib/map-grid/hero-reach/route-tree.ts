// ─── Route tree ───────────────────────────────────────────────────────────────
// The paths from one start to a set of targets, merged: every tile-to-tile step is kept once however many targets use it. Output is plain
// numbers (tile centres, x right, z up) so the overlay can turn it into one SVG path per player.

export interface RouteTree {
  /** Flat [x1, z1, x2, z2, ...] for each step, travelling from (x1, z1) to (x2, z2). */
  segments: Float32Array
  /** Flat [x, z, angle, ...]: a chevron every few steps, angle in radians (atan2 of dz, dx), pointing the way travelled. */
  chevrons: Float32Array
}

/** `parent` is ReachResult.parent; `targets` are tiles to route to (tiles not reached are skipped). */
export function buildRouteTree(parent: Int32Array, sizeX: number, targets: Iterable<number>, chevronEvery = 6): RouteTree {
  const used = new Set<number>()
  const order: number[] = []
  for (const target of targets) {
    let node = target
    // Walk to the start (or to a step another route already used).
    while (parent[node] >= 0 && !used.has(node)) {
      used.add(node)
      order.push(node)
      node = parent[node]
    }
  }
  // Steps from the start, for placing chevrons: memoised walk up the parents.
  const depth = new Map<number, number>()
  const depthOf = (n: number): number => {
    const known = depth.get(n)
    if (known !== undefined) return known
    const chain: number[] = []
    let cur = n
    let base = 0
    while (true) {
      const d = depth.get(cur)
      if (d !== undefined) { base = d; break }
      if (parent[cur] < 0) { base = 0; depth.set(cur, 0); break }
      chain.push(cur)
      cur = parent[cur]
    }
    for (let i = chain.length - 1; i >= 0; i--) depth.set(chain[i], ++base)
    return depth.get(n) as number
  }
  const segments = new Float32Array(order.length * 4)
  const chevrons: number[] = []
  order.forEach((node, i) => {
    const from = parent[node]
    const x2 = (node % sizeX) + 0.5
    const z2 = Math.floor(node / sizeX) + 0.5
    const x1 = (from % sizeX) + 0.5
    const z1 = Math.floor(from / sizeX) + 0.5
    segments.set([x1, z1, x2, z2], i * 4)
    if (depthOf(node) % chevronEvery === Math.floor(chevronEvery / 2)) chevrons.push((x1 + x2) / 2, (z1 + z2) / 2, Math.atan2(z2 - z1, x2 - x1))
  })
  return { segments, chevrons: Float32Array.from(chevrons) }
}
