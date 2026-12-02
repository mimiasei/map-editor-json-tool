// ─── Portals between landmasses ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Olden Era has no boats, so land that the sea cuts off from the rest is reached by a portal pair. The H3 importer already does this for the islands of a map that used ships
// (h3-import/water-portals.ts: one hub island, a pair from every other island to it, placement in six tiers from "room all round and off other objects' entrances" down to "anywhere
// free"). This is that placement, kept as it is, for a finished land mask without shipyards: islands are found with 8 directions (heroes and the validator move that way), and each
// landmass is paired with the nearest one already joined (a minimum spanning tree over the coasts) instead of every one with a hub. Pairs are linked explicitly by the caller
// (`targetIdx`), never by sid, so pairs that share a colour do not connect to each other (see zone-islands.ts `PORTAL_SIDS`).
// The H3 module is left as it is; its placement is repeated here rather than risk the H3 import, which has no test corpus in the repo.

import type { CatalogMapObject } from '@/lib/catalog/types'
import { computeFootprintTiles, entranceGroups } from '@/lib/map-grid/footprint'

/** Land pieces smaller than this need no portal, unless a start stands on them (as in water-portals.ts). */
const MIN_ISLAND_TILES = 16
const SEARCH_RADIUS = 8
const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const
const N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const

export interface IslandPortalEnv {
  width: number
  height: number
  catalogById: Map<string, CatalogMapObject>
  isLand: (node: number) => boolean
  /** Tiles a blocking object already stands on; grows as portals are placed. */
  solidClaimed: Set<number>
  /** Entrance tiles of the objects already placed: a portal never goes on one, or that object could not be used. */
  entranceNodes: ReadonlySet<number>
  /** The tiles around those entrances: avoided while there is room elsewhere. */
  avoidNodes: ReadonlySet<number>
  /** Anchors of the start cities: a landmass with one always gets a portal, however small, and the one with most starts is where the joining begins. */
  startNodes: number[]
  /** The portal sid of the n-th pair (colours cycle). */
  portalSid: (pairIndex: number) => string
  /** Places `sid` with its anchor on `node` and returns the new object's id. */
  place: (sid: string, node: number) => number
}

export interface IslandPortalResult {
  /** Two-way pairs of object ids. */
  links: [number, number][]
  /** Landmasses that needed a portal (the first one counts: it only receives). */
  landmasses: number
  /** Landmasses that found no room for one of their two portals and stay cut off. */
  unpaired: number
}

export function buildIslandPortals(env: IslandPortalEnv): IslandPortalResult {
  const { width, height, solidClaimed } = env
  const result: IslandPortalResult = { links: [], landmasses: 0, unpaired: 0 }
  const hasWaterNear = (n: number): boolean => {
    const x = n % width
    const z = Math.floor(n / width)
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const nz = z + dz
        if (nx >= 0 && nz >= 0 && nx < width && nz < height && !env.isLand(nz * width + nx)) return true
      }
    }
    return false
  }

  const islandOf = new Int32Array(width * height).fill(-1)
  const islands: { tiles: number[] }[] = []
  for (let start = 0; start < width * height; start++) {
    if (islandOf[start] !== -1 || !env.isLand(start)) continue
    const tiles: number[] = []
    const stack = [start]
    islandOf[start] = islands.length
    while (stack.length > 0) {
      const n = stack.pop() as number
      tiles.push(n)
      const x = n % width
      const z = Math.floor(n / width)
      for (const [dx, dz] of N8) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= width || nz >= height) continue
        const m = nz * width + nx
        if (islandOf[m] === -1 && env.isLand(m)) { islandOf[m] = islands.length; stack.push(m) }
      }
    }
    islands.push({ tiles })
  }
  const startsOn = new Map<number, number>()
  for (const n of env.startNodes) { const i = islandOf[n]; if (i >= 0) startsOn.set(i, (startsOn.get(i) ?? 0) + 1) }
  const qualifying = islands.map((island, id) => ({ id, island })).filter(({ id, island }) => (island.tiles.length >= MIN_ISLAND_TILES || startsOn.has(id)) && island.tiles.some(hasWaterNear))
  result.landmasses = qualifying.length
  if (qualifying.length < 2) return result

  // Strictest first. `ring`: the tiles around the entrance are free land too, as the entrance check (entrance-validation.ts) needs: a portal on the very shore has water beside its
  // entrance and is flagged, and the placement fixes then move it to the nearest free tile, which can lie across the water.
  const TIERS = [
    { margin: true, avoid: true, ring: true }, { margin: false, avoid: true, ring: true }, { margin: false, avoid: false, ring: true },
    { margin: true, avoid: true, ring: false }, { margin: false, avoid: true, ring: false }, { margin: false, avoid: false, ring: false },
  ]
  type Tier = (typeof TIERS)[number]
  const fitsAt = (sid: string, island: number, ax: number, az: number, { margin, avoid, ring }: Tier): boolean => {
    const cells = computeFootprintTiles(env.catalogById.get(sid), ax, az, 0)
    if (ring && !entranceGroups(cells, width, height).some((g) => env.isLand(g.entranceNode) && !solidClaimed.has(g.entranceNode) && islandOf[g.entranceNode] === island
      && [...g.protectedNodes].every((n) => env.isLand(n) && islandOf[n] === island && !solidClaimed.has(n)))) return false
    for (const c of cells) {
      if (c.value < 1) continue
      if (c.x < 0 || c.z < 0 || c.x >= width || c.z >= height) return false
      const n = c.z * width + c.x
      if (islandOf[n] !== island || solidClaimed.has(n) || env.entranceNodes.has(n) || (avoid && env.avoidNodes.has(n))) return false
      if (!margin) continue
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = c.x + dx
          const nz = c.z + dz
          if (nx >= 0 && nz >= 0 && nx < width && nz < height && solidClaimed.has(nz * width + nx)) return false
        }
      }
    }
    // The portal's own entrance must lead somewhere: a free land tile beside it that is not the portal itself.
    for (const c of cells) {
      if (c.value !== 2) continue
      const open = N4.some(([dx, dz]) => {
        const nx = c.x + dx
        const nz = c.z + dz
        if (nx < 0 || nz < 0 || nx >= width || nz >= height) return false
        const m = nz * width + nx
        return islandOf[m] === island && !solidClaimed.has(m) && !cells.some((q) => q.value === 1 && q.x === nx && q.z === nz)
      })
      if (!open) return false
    }
    return true
  }
  const placeAt = (sid: string, ax: number, az: number): number => {
    const id = env.place(sid, az * width + ax)
    for (const c of computeFootprintTiles(env.catalogById.get(sid), ax, az, 0)) if (c.value >= 1) solidClaimed.add(c.z * width + c.x)
    return id
  }
  /** The nearest fitting anchor to `node` on the island. */
  const placeNear = (sid: string, island: number, node: number): number | null => {
    const x0 = node % width
    const z0 = Math.floor(node / width)
    for (const tier of TIERS) {
      for (let r = 0; r <= SEARCH_RADIUS; r++) {
        for (let dz = -r; dz <= r; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) === r && fitsAt(sid, island, x0 + dx, z0 + dz, tier)) return placeAt(sid, x0 + dx, z0 + dz)
          }
        }
      }
    }
    return null
  }

  // Join from the landmass with most starts (then the largest): the nearest unjoined one is paired with a joined one each time.
  const shore = new Map(qualifying.map(({ id, island }) => [id, island.tiles.filter(hasWaterNear)]))
  const first = [...qualifying].sort((a, b) => ((startsOn.get(b.id) ?? 0) - (startsOn.get(a.id) ?? 0)) || (b.island.tiles.length - a.island.tiles.length))[0].id
  const joined = new Set<number>([first])
  const waiting = new Set(qualifying.map((q) => q.id).filter((id) => id !== first))
  let pairIndex = 0
  while (waiting.size > 0) {
    let best: { joined: number; waiting: number; nodeJoined: number; nodeWaiting: number; distance: number } | null = null
    for (const w of waiting) {
      const ws = shore.get(w) as number[]
      for (const j of joined) {
        const js = shore.get(j) as number[]
        // Every third coast tile is enough to find the nearest pair; the placement then searches around it.
        for (let a = 0; a < ws.length; a += 3) {
          for (let b = 0; b < js.length; b += 3) {
            const dx = (ws[a] % width) - (js[b] % width)
            const dz = Math.floor(ws[a] / width) - Math.floor(js[b] / width)
            const distance = dx * dx + dz * dz
            if (!best || distance < best.distance) best = { joined: j, waiting: w, nodeJoined: js[b], nodeWaiting: ws[a], distance }
          }
        }
      }
    }
    if (!best) break
    const sid = env.portalSid(pairIndex++)
    const idJoined = placeNear(sid, best.joined, best.nodeJoined)
    const idWaiting = placeNear(sid, best.waiting, best.nodeWaiting)
    waiting.delete(best.waiting)
    joined.add(best.waiting)
    if (idJoined === null || idWaiting === null) result.unpaired++
    else result.links.push([idJoined, idWaiting])
  }
  return result
}
