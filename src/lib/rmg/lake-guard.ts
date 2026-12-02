// ─── A lake must not cut a finished map in two ────────────────────────────────
// On a map somebody already built, "the zone anchors still reach each other" is too weak: any pickup, building or guard that a hero can walk to now has
// to stay reachable once the lake is there. This is the test the validator applies (8 directions, from the start cities' entrances), run for each
// candidate lake; objects that were not reachable before are left out, since the lake cannot make those worse.

export function createLakeGuard(options: {
  sizeX: number
  sizeZ: number
  /** What a hero cannot walk onto now (the placers' blocked set). */
  blocked: ReadonlySet<number>
  /** Roads and rivers: in `blocked` so nothing is built on them, but walkable. */
  walkable: ReadonlySet<number>
  /** The tiles heroes start from (the start cities' entrances). */
  seeds: number[]
  /** For each object, the tiles a hero can use it from. */
  targets: number[][]
}): (blob: ReadonlySet<number>, water: ReadonlySet<number>) => boolean {
  const { sizeX, sizeZ, blocked, walkable, seeds, targets } = options
  const tileCount = sizeX * sizeZ
  const wall = new Uint8Array(tileCount)
  for (const node of blocked) if (node >= 0 && node < tileCount && !walkable.has(node)) wall[node] = 1

  const reach = (extra: (node: number) => boolean): Uint8Array => {
    const seen = new Uint8Array(tileCount)
    const stack: number[] = []
    for (const s of seeds) if (!seen[s]) { seen[s] = 1; stack.push(s) }
    while (stack.length > 0) {
      const node = stack.pop() as number
      const x = node % sizeX
      const z = (node - x) / sizeX
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const nz = z + dz
          if ((!dx && !dz) || nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
          const n = nz * sizeX + nx
          if (seen[n] || wall[n] || extra(n)) continue
          seen[n] = 1
          stack.push(n)
        }
      }
    }
    return seen
  }

  const before = reach(() => false)
  const mustStay = targets.filter((t) => t.some((n) => before[n]))
  return (blob, water) => {
    const after = reach((n) => blob.has(n) || water.has(n))
    return mustStay.every((t) => t.some((n) => after[n]))
  }
}
