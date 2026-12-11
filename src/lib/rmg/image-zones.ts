// ─── Zones from a painted map ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// A map drawn as an image has landmasses, biomes and cities but no zones. This derives them: one zone per city, more neutral zones where the land is large, borders that
// prefer to follow the edges between biomes and mountain ranges, and no zone too narrow for the border band (zone-boundary.ts) to leave anything inside it.
// Pure; the builder that writes the map and the portals between landmasses come after this.
//
// Checked in scratch runs on a hand-painted 512x512 sample (7 cities, 5 landmasses) at 192 and 256 tiles, two synthetic masks (two discs joined by a 3-wide land bridge, a
// 9-island archipelago) and two strips. The numbers below (zone count, the size ratio, the +6 and +3 step costs, the width margin of 3) are starting values from those runs,
// not measured on the game.

import type { DetailMap } from '@/lib/map-grid/image-legend'
import { gateReach, MIN_BORDER_TILES } from './on-map-borders'
import { targetZoneCount } from './zone-archetypes'

export interface ZoneCity {
  node: number
  /** A player number, or `'neutral'` for a town nobody owns. */
  owner: number | 'neutral'
}

export interface ZoneInput {
  sizeX: number
  sizeZ: number
  /** 1 where there is land. */
  land: Uint8Array
  /** The biome id (1-7) of a land tile; 0 where the image only says "forest" or "mountain" (the ground under a hint is not known). */
  biome: Uint8Array
  /** 1 on a mountain-range hint tile. */
  mountain: Uint8Array
  cities: ZoneCity[]
}

export function zoneInputFromDetailMap(map: DetailMap): ZoneInput {
  const tiles = map.sizeX * map.sizeZ
  const land = new Uint8Array(tiles)
  const biome = new Uint8Array(tiles)
  const mountain = new Uint8Array(tiles)
  for (let n = 0; n < tiles; n++) {
    const meaning = map.legend[map.entryOfNode[n]].meaning
    land[n] = meaning.kind === 'water' ? 0 : 1
    if (meaning.kind === 'biome') biome[n] = meaning.biomeId
    if (meaning.kind === 'mountain') mountain[n] = 1
  }
  return { sizeX: map.sizeX, sizeZ: map.sizeZ, land, biome, mountain, cities: map.cities.map((c) => ({ node: c.node, owner: c.owner })) }
}

export type ZoneIssueCode =
  | 'cityInWater' | 'twoCitiesOnOneTile' | 'tooManyPlayers'
  | 'playerZoneTooThin' | 'playerZoneCramped' | 'playerTookNeutrals'
  | 'isletsUnpopulated' | 'sealedPair' | 'zoneTouchesNothing'

export interface ZoneIssue {
  code: ZoneIssueCode
  severity: 'error' | 'warning'
  owner?: number
  /** Measured value and the value wanted (inscribed half-width), or a count (tiles, zones). */
  value?: number
  need?: number
  zones?: [number, number]
}

export interface DerivedZone {
  /** Dense, 0..n-1. */
  id: number
  kind: 'player' | 'neutral'
  owner?: number
  landmass: number
  tiles: number
  /** Half-width of the largest square that fits inside the zone. */
  inscribed: number
  /** The cities (player's or neutral) that stand in the zone. */
  cityNodes: number[]
}

export interface DerivedZones {
  /** The zone of every tile; water and islets too (the nearest land zone), so a zone map covers the whole map. */
  zoneOfNode: Int32Array
  zones: DerivedZone[]
  /** Pairs of zones that share a land border, with its length in tiles. */
  edges: { a: number; b: number; tiles: number }[]
  /** Landmasses of 60 tiles or more (4-connected). A landmass without a city is not reachable but by portal. */
  landmasses: { id: number; tiles: number; cities: number; zones: number }[]
  issues: ZoneIssue[]
  /** The inscribed half-width every zone is asked to have. */
  wantedInscribed: number
  /** False when an error stops the map from being built. */
  ok: boolean
}

/** Land pieces smaller than this get no zone of their own (they would hold a few objects at most). */
const MIN_POPULATED_TILES = 60
/** A landmass this big gets a zone of its own even without a city. */
const MIN_ZONED_LANDMASS_TILES = 200
const MAX_PLAYERS = 8
/** A player zone is wanted this much bigger than a neutral one (zone-graph.ts: player 3, neutral 2). */
const PLAYER_SIZE_RATIO = 1.5
const WEIGHT_ROUNDS = 6
/** Extra step cost for crossing from one biome to another, and for walking over a mountain hint: borders settle on those edges. */
const BIOME_CHANGE_COST = 6
const MOUNTAIN_COST = 3
/** Half-width wanted on top of the border band's reach; a player zone below the reach itself is an error, between the two a warning. */
const INSCRIBED_MARGIN = 3

const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const

class MinHeap {
  private items: [number, number][] = []
  get size() { return this.items.length }
  push(item: [number, number]): void {
    const a = this.items
    a.push(item)
    let i = a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (a[p][0] <= a[i][0]) break
      ;[a[p], a[i]] = [a[i], a[p]]
      i = p
    }
  }
  pop(): [number, number] {
    const a = this.items
    const top = a[0]
    const last = a.pop() as [number, number]
    if (a.length > 0) {
      a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let s = i
        if (l < a.length && a[l][0] < a[s][0]) s = l
        if (r < a.length && a[r][0] < a[s][0]) s = r
        if (s === i) break
        ;[a[s], a[i]] = [a[i], a[s]]
        i = s
      }
    }
    return top
  }
}

interface Seed { node: number; kind: 'player' | 'neutral'; owner?: number; landmass: number }

export function deriveZones(input: ZoneInput): DerivedZones {
  const { sizeX: W, sizeZ: H, land, biome, mountain } = input
  const tileCount = W * H
  const issues: ZoneIssue[] = []
  const wanted = gateReach(W, H) + INSCRIBED_MARGIN

  // Landmasses, 4-connected (a land touch at a corner is not a crossing the zone borders can gate).
  const landmassOf = new Int32Array(tileCount).fill(-1)
  const landmassTiles: number[] = []
  for (let start = 0; start < tileCount; start++) {
    if (landmassOf[start] !== -1 || !land[start]) continue
    const id = landmassTiles.length
    let count = 0
    const stack = [start]
    landmassOf[start] = id
    while (stack.length > 0) {
      const a = stack.pop() as number
      count++
      const x = a % W
      const z = (a - x) / W
      for (const [dx, dz] of N4) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue
        const m = nz * W + nx
        if (landmassOf[m] === -1 && land[m]) { landmassOf[m] = id; stack.push(m) }
      }
    }
    landmassTiles.push(count)
  }
  const landTotal = landmassTiles.reduce((a, b) => a + b, 0)

  // Seeds: every city, then farthest-point seeds where a landmass is bigger than its cities need.
  const seeds: Seed[] = []
  const seenNodes = new Set<number>()
  let players = 0
  for (const city of input.cities) {
    if (seenNodes.has(city.node)) { issues.push({ code: 'twoCitiesOnOneTile', severity: 'error' }); continue }
    seenNodes.add(city.node)
    if (!land[city.node]) { issues.push({ code: 'cityInWater', severity: 'error', owner: city.owner === 'neutral' ? undefined : city.owner }); continue }
    if (city.owner !== 'neutral') players++
    seeds.push({ node: city.node, kind: city.owner === 'neutral' ? 'neutral' : 'player', owner: city.owner === 'neutral' ? undefined : city.owner, landmass: landmassOf[city.node] })
  }
  if (players > MAX_PLAYERS) issues.push({ code: 'tooManyPlayers', severity: 'error', value: players, need: MAX_PLAYERS })
  const citiesOn = new Array<number>(landmassTiles.length).fill(0)
  for (const s of seeds) citiesOn[s.landmass]++
  const zoneTarget = Math.max(seeds.length, targetZoneCount(landTotal, 1))
  for (let landmass = 0; landmass < landmassTiles.length; landmass++) {
    if (landmassTiles[landmass] < MIN_POPULATED_TILES) continue
    const want = Math.max(citiesOn[landmass], landmassTiles[landmass] >= MIN_ZONED_LANDMASS_TILES ? Math.max(1, Math.round(zoneTarget * landmassTiles[landmass] / landTotal)) : 0)
    while (seeds.filter((s) => s.landmass === landmass).length < want) addFarthestSeed(landmass)
  }
  function addFarthestSeed(landmass: number): void {
    const have = seeds.filter((s) => s.landmass === landmass)
    if (have.length === 0) {
      // The tile nearest the landmass's centroid.
      let sx = 0, sz = 0, count = 0
      for (let n = 0; n < tileCount; n++) if (landmassOf[n] === landmass) { sx += n % W; sz += Math.floor(n / W); count++ }
      const cx = sx / count, cz = sz / count
      let pick = -1, pickDistance = Infinity
      for (let n = 0; n < tileCount; n++) {
        if (landmassOf[n] !== landmass) continue
        const d = Math.hypot(n % W - cx, Math.floor(n / W) - cz)
        if (d < pickDistance) { pickDistance = d; pick = n }
      }
      seeds.push({ node: pick, kind: 'neutral', landmass })
      return
    }
    const distance = new Int32Array(tileCount).fill(-1)
    let frontier: number[] = []
    for (const s of have) { distance[s.node] = 0; frontier.push(s.node) }
    let last = have[0].node
    while (frontier.length > 0) {
      const next: number[] = []
      for (const a of frontier) {
        last = a
        const x = a % W
        const z = (a - x) / W
        for (const [dx, dz] of N8) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue
          const m = nz * W + nx
          if (distance[m] === -1 && landmassOf[m] === landmass) { distance[m] = distance[a] + 1; next.push(m) }
        }
      }
      frontier = next
    }
    seeds.push({ node: last, kind: 'neutral', landmass })
  }

  // Growth: all seeds spread at once over the land of their own landmass, cheapest step first. Each seed has a step-cost multiplier (below 1: it spreads further); a few
  // rounds nudge the multipliers until the zones of a landmass are near their share. Without that a player squeezed between two others ends up a sliver.
  const grow = (multiplier: number[]): Int32Array => {
    const zoneOf = new Int32Array(tileCount).fill(-1)
    const best = new Float64Array(tileCount).fill(Infinity)
    const heap = new MinHeap()
    seeds.forEach((s, i) => { zoneOf[s.node] = i; best[s.node] = 0; heap.push([0, s.node]) })
    while (heap.size > 0) {
      const [cost, a] = heap.pop()
      if (cost > best[a]) continue
      const x = a % W
      const z = (a - x) / W
      for (const [dx, dz] of N8) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue
        const m = nz * W + nx
        if (!land[m] || landmassOf[m] !== landmassOf[a]) continue
        const step = 1 + (biome[m] !== 0 && biome[a] !== 0 && biome[m] !== biome[a] ? BIOME_CHANGE_COST : 0) + (mountain[m] ? MOUNTAIN_COST : 0)
        const next = cost + step * multiplier[zoneOf[a]]
        if (next < best[m]) { best[m] = next; zoneOf[m] = zoneOf[a]; heap.push([next, m]) }
      }
    }
    return zoneOf
  }
  const multiplier = seeds.map(() => 1)
  let zoneOf = grow(multiplier)
  for (let round = 0; round < WEIGHT_ROUNDS; round++) {
    const sizes = new Array<number>(seeds.length).fill(0)
    for (let n = 0; n < tileCount; n++) if (zoneOf[n] >= 0) sizes[zoneOf[n]]++
    let moved = false
    for (let landmass = 0; landmass < landmassTiles.length; landmass++) {
      const ids = seeds.flatMap((s, i) => (s.landmass === landmass ? [i] : []))
      if (ids.length < 2) continue
      const weight = (i: number) => (seeds[i].kind === 'player' ? PLAYER_SIZE_RATIO : 1)
      const total = ids.reduce((t, i) => t + sizes[i], 0)
      const weights = ids.reduce((t, i) => t + weight(i), 0)
      for (const i of ids) {
        const next = Math.min(2.5, Math.max(0.4, multiplier[i] * Math.sqrt(Math.max(sizes[i], 1) / (total * weight(i) / weights))))
        if (Math.abs(next - multiplier[i]) > 0.02) moved = true
        multiplier[i] = next
      }
    }
    if (!moved) break
    zoneOf = grow(multiplier)
  }

  // Repairs: merged zones share a root seed. Size, width and borders are measured per root.
  const parent = seeds.map((_, i) => i)
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i]; return i }
  const measure = () => {
    const rootOf = (n: number) => (zoneOf[n] < 0 ? -1 : find(zoneOf[n]))
    const sizes = new Map<number, number>()
    const inscribed = new Map<number, number>()
    const border = new Map<string, number>()
    // Distance (8 directions) from the nearest tile outside the zone; the largest value in a zone is its inscribed half-width.
    const depth = new Int32Array(tileCount).fill(-1)
    let frontier: number[] = []
    for (let n = 0; n < tileCount; n++) {
      const r = rootOf(n)
      if (r < 0) continue
      sizes.set(r, (sizes.get(r) ?? 0) + 1)
      const x = n % W
      const z = (n - x) / W
      for (const [dx, dz] of N8) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= W || nz >= H || rootOf(nz * W + nx) !== r) { depth[n] = 1; frontier.push(n); break }
      }
    }
    while (frontier.length > 0) {
      const next: number[] = []
      for (const a of frontier) {
        const r = rootOf(a)
        const x = a % W
        const z = (a - x) / W
        for (const [dx, dz] of N8) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue
          const m = nz * W + nx
          if (depth[m] === -1 && rootOf(m) === r) { depth[m] = depth[a] + 1; next.push(m) }
        }
      }
      frontier = next
    }
    for (let n = 0; n < tileCount; n++) {
      const r = rootOf(n)
      if (r < 0) continue
      inscribed.set(r, Math.max(inscribed.get(r) ?? 0, depth[n]))
      const x = n % W
      const z = (n - x) / W
      for (const [dx, dz] of [[1, 0], [0, 1]] as const) {
        const nx = x + dx
        const nz = z + dz
        if (nx >= W || nz >= H) continue
        const other = rootOf(nz * W + nx)
        if (other >= 0 && other !== r) { const key = r < other ? `${r}:${other}` : `${other}:${r}`; border.set(key, (border.get(key) ?? 0) + 1) }
      }
    }
    return { sizes, inscribed, border }
  }
  const longestBorderNeighbour = (r: number, borders: Map<string, number>, accept: (other: number) => boolean): number => {
    let target = -1
    let longest = 0
    for (const [key, tiles] of borders) {
      const [a, b] = key.split(':').map(Number)
      const other = a === r ? b : b === r ? a : -1
      if (other >= 0 && accept(other) && tiles > longest) { longest = tiles; target = other }
    }
    return target
  }
  const stuck = new Set<number>()
  const tookNeutrals = new Map<number, number>()
  const strayZones = new Set<number>()
  for (let guard = 0; guard < 200; guard++) {
    const m = measure()
    // A player zone that is too narrow takes over its neutral neighbours, longest border first: a thin landmass becomes one zone.
    const thinPlayer = [...m.inscribed].find(([r, v]) => seeds[r].kind === 'player' && v < wanted && !stuck.has(r))
    if (thinPlayer) {
      const target = longestBorderNeighbour(thinPlayer[0], m.border, (other) => seeds[other].kind === 'neutral')
      if (target < 0) { stuck.add(thinPlayer[0]); continue }
      parent[target] = thinPlayer[0]
      tookNeutrals.set(thinPlayer[0], (tookNeutrals.get(thinPlayer[0]) ?? 0) + 1)
      continue
    }
    // A neutral zone that is too narrow merges into the neighbour it shares the longest border with.
    const thin = [...m.inscribed].filter(([r, v]) => seeds[r].kind === 'neutral' && v < wanted && !strayZones.has(r)).sort((a, b) => a[1] - b[1])[0]
    if (!thin) break
    const target = longestBorderNeighbour(thin[0], m.border, () => true)
    if (target < 0) { strayZones.add(thin[0]); continue }
    parent[thin[0]] = target
  }
  const measured = measure()

  // Dense ids over the zones that are left.
  const roots = [...new Set(seeds.map((_, i) => find(i)))].filter((r) => (measured.sizes.get(r) ?? 0) > 0)
  const idOf = new Map(roots.map((r, i) => [r, i]))
  const zoneOfNode = new Int32Array(tileCount).fill(-1)
  for (let n = 0; n < tileCount; n++) if (zoneOf[n] >= 0) zoneOfNode[n] = idOf.get(find(zoneOf[n])) as number
  let islets = 0
  for (let n = 0; n < tileCount; n++) if (land[n] && zoneOfNode[n] < 0) islets++
  // Water and unpopulated islets take the nearest zone, so the zone map has no holes.
  let frontier: number[] = []
  for (let n = 0; n < tileCount; n++) if (zoneOfNode[n] >= 0) frontier.push(n)
  while (frontier.length > 0) {
    const next: number[] = []
    for (const a of frontier) {
      const x = a % W
      const z = (a - x) / W
      for (const [dx, dz] of N4) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue
        const m = nz * W + nx
        if (zoneOfNode[m] < 0) { zoneOfNode[m] = zoneOfNode[a]; next.push(m) }
      }
    }
    frontier = next
  }

  const zones: DerivedZone[] = roots.map((r) => {
    const members = seeds.filter((_, i) => find(i) === r)
    const player = members.find((s) => s.kind === 'player')
    const id = idOf.get(r) as number
    return {
      id, kind: player ? 'player' : 'neutral', owner: player?.owner, landmass: seeds[r].landmass, tiles: measured.sizes.get(r) ?? 0, inscribed: measured.inscribed.get(r) ?? 0,
      cityNodes: input.cities.filter((c) => zoneOfNode[c.node] === id && land[c.node]).map((c) => c.node),
    }
  })
  const edges: DerivedZones['edges'] = []
  for (const [key, tiles] of measured.border) {
    const [a, b] = key.split(':').map(Number)
    edges.push({ a: idOf.get(a) as number, b: idOf.get(b) as number, tiles })
  }

  for (const [r, count] of tookNeutrals) issues.push({ code: 'playerTookNeutrals', severity: 'warning', owner: seeds[r].owner, value: count })
  for (const z of zones) {
    if (z.kind !== 'player' || z.inscribed >= wanted) continue
    // Below the border band's own reach nothing is left of the zone but border: an error. Between that and the wanted width it is only cramped.
    const hard = z.inscribed < wanted - INSCRIBED_MARGIN
    issues.push({ code: hard ? 'playerZoneTooThin' : 'playerZoneCramped', severity: hard ? 'error' : 'warning', owner: z.owner, value: z.inscribed, need: wanted })
  }
  if (islets > 0) issues.push({ code: 'isletsUnpopulated', severity: 'warning', value: islets })
  for (const e of edges) if (e.tiles < MIN_BORDER_TILES) issues.push({ code: 'sealedPair', severity: 'warning', zones: [e.a, e.b], value: e.tiles, need: MIN_BORDER_TILES })
  if (strayZones.size > 0) issues.push({ code: 'zoneTouchesNothing', severity: 'warning', value: strayZones.size })

  const landmasses = landmassTiles.map((tiles, id) => ({ id, tiles, cities: citiesOn[id], zones: zones.filter((z) => z.landmass === id).length })).filter((l) => l.tiles >= MIN_POPULATED_TILES)
  return { zoneOfNode, zones, edges, landmasses, issues, wantedInscribed: wanted, ok: !issues.some((i) => i.severity === 'error') }
}
