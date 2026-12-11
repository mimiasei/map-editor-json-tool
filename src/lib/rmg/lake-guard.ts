// ─── A lake must not cut a finished map in two ────────────────────────────────
// On a map somebody already built, "the zone anchors still reach each other" is too weak: any pickup, building or guard that a hero can walk to now has
// to stay reachable once the lake is there. This is the test the validator applies (8 directions, from the start cities' entrances), run for each
// candidate lake; objects that were not reachable before are left out, since the lake cannot make those worse.
// Portal pairs count as the validator counts them: a hero who steps on a linked portal's entrance arrives at the partner's entrance. Without that, everything
// behind a portal (an island joined to the rest only by a pair) looks unreachable "before", so a lake could cut it off or close the portal itself.

/** Ground a lake may cut off from the start cities (a pocket between the lake and the coast). More than this and the land behind the lake would be filled
 *  with objects nobody can reach: the layers that run after the lakes place on every land tile, not only on the ones a hero can walk to. */
const MAX_STRANDED_TILES = 6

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
  /** Directed warps: entrance tile of an active portal to the entrances of the portal it is linked to (`buildPortalEdges`). */
  portalEdges?: ReadonlyMap<number, number[]>
}): (blob: ReadonlySet<number>, water: ReadonlySet<number>) => boolean {
  const { sizeX, sizeZ, blocked, walkable, seeds, targets, portalEdges } = options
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
      for (const n of portalEdges?.get(node) ?? []) {
        if (n < 0 || n >= tileCount || seen[n] || wall[n] || extra(n)) continue
        seen[n] = 1
        stack.push(n)
      }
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
    const covered = (n: number) => blob.has(n) || water.has(n)
    const after = reach(covered)
    if (!mustStay.every((t) => t.some((n) => after[n]))) return false
    let stranded = 0
    for (let n = 0; n < tileCount; n++) if (before[n] && !after[n] && !covered(n) && ++stranded > MAX_STRANDED_TILES) return false
    return true
  }
}
