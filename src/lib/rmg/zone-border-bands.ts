// ─── Zone borders as bands ────────────────────────────────────────────────────
// A zone border is not one kind of wall but a profile, from the border line outward on both sides:
//   core    mostly large mountains, mixed with some small ones (this is the sealed wall: gaps are plugged by zone-boundary.ts afterwards)
//   blend   small mountains mixed with hills and rocks next to the core, giving way to mostly trees mixed with some logs and (few) pools further out
//   fringe  fuzziness: walkables mixed with the smallest obstacle decorations
// Only the core has to hold a hero back; the outer rings are scenery that fades the wall into the zone, so they are sparse, never touch roads, rivers,
// gates or water, and the caller marks them decorative (the accessibility pass may delete one that shuts in a target).
// Used by the full generator (fortifyZoneBoundaries, generate-random-map.ts) and by Generate on map (wallZoneBorders, on-map-borders.ts).

import type { CatalogMapObject } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { buildFuzzyObstaclePools, pickWeighted } from '@/lib/map-grid/fuzzy-obstacle'
import { resolveDecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { applyBiomeDecorationMix } from './biome-decoration-mix'
import { decorRotation, tryPlaceAt, ZONE_BIOMES, type PlacementState, type ZonePlacement } from './zone-population'

export interface BorderBandPools {
  /** Mountains with a footprint of 2x2 or more. */
  largeMountains: string[]
  /** One-tile mountains. */
  smallMountains: string[]
  hills: string[]
  /** Blocking rocks. */
  rocks: string[]
  trees: string[]
  logs: string[]
  pools: string[]
  /** Grass, flowers, mushrooms: nothing a hero cannot walk over. */
  walkables: string[]
  /** The smallest obstacle decorations: one solid tile, no tree or mountain. */
  tiny: string[]
}

export interface BorderBands {
  pools: Record<BiomeId, BorderBandPools>
  /** Per-sid pick weights of the biome decoration mix (borrowed objects keep their chance). */
  weights: Partial<Record<BiomeId, Record<string, number>>> | undefined
}

const BIOME_IDS: BiomeId[] = [1, 2, 3, 4, 5, 6, 7]
const LOG_WORD = /(^|_)(log|stump)s?(?=$|_|\d)/

function solidCount(catalogById: Map<string, CatalogMapObject>, sid: string): number {
  return computeFootprintTiles(catalogById.get(sid), 0, 0).filter((c) => c.value === 1).length
}

/** Sorts every biome's decoration objects into the kinds the bands use. Built once per generation. */
export function buildBorderBands(mapObjects: CatalogMapObject[], catalogById: Map<string, CatalogMapObject>): BorderBands {
  const { pools: mixed, weights } = applyBiomeDecorationMix(buildFuzzyObstaclePools(mapObjects), undefined)
  const pools = {} as Record<BiomeId, BorderBandPools>
  for (const biome of BIOME_IDS) {
    const source = mixed[biome]
    const out: BorderBandPools = { largeMountains: [], smallMountains: [], hills: [], rocks: [], trees: [], logs: [], pools: [...source.pools], walkables: [], tiny: [] }
    for (const sid of source.mountains) (solidCount(catalogById, sid) >= 4 ? out.largeMountains : out.smallMountains).push(sid)
    for (const sid of source.obstacles) {
      const kind = resolveDecorationSubcategory(sid, 'environments')
      if (kind === 'trees') out.trees.push(sid)
      else if (LOG_WORD.test(sid)) out.logs.push(sid)
      else if (kind === 'hills') out.hills.push(sid)
      else if (kind === 'rocks') out.rocks.push(sid)
      if (kind !== 'trees' && solidCount(catalogById, sid) === 1) out.tiny.push(sid)
    }
    for (const sid of source.clutter) {
      if (resolveDecorationSubcategory(sid, 'environments') === 'walkable' && solidCount(catalogById, sid) === 0) out.walkables.push(sid)
    }
    pools[biome] = out
  }
  // Dirt has no walkables of its own and uses the Grass ones (the Walkables brush does the same).
  if (pools[7].walkables.length === 0) pools[7].walkables = [...pools[1].walkables]
  return { pools, weights }
}

/** Distance in tiles (8 directions) from the nearest border tile, 0 on the border tiles themselves; -1 further than `maxDepth`. */
export function borderDepthField(borderTiles: ReadonlySet<number>, sizeX: number, sizeZ: number, maxDepth: number): Int8Array {
  const depth = new Int8Array(sizeX * sizeZ).fill(-1)
  let frontier: number[] = []
  for (const node of borderTiles) { depth[node] = 0; frontier.push(node) }
  for (let d = 1; d <= maxDepth; d++) {
    const next: number[] = []
    for (const node of frontier) {
      const x = node % sizeX
      const z = (node - x) / sizeX
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) continue
          const n = nz * sizeX + nx
          if (depth[n] !== -1) continue
          depth[n] = d
          next.push(n)
        }
      }
    }
    frontier = next
  }
  return depth
}

/** How wide the blend ring and the fringe are, in tiles on each side of the core, for a map of this size (a small map keeps them thin so its zones keep their room). */
export function ringWidths(sizeX: number, sizeZ: number): { blend: number; fringe: number } {
  const total = Math.min(6, Math.max(2, Math.round(Math.sqrt(sizeX * sizeZ) / 42)))
  const blend = Math.max(1, Math.round(total * 0.55))
  return { blend, fringe: Math.max(1, total - blend) }
}

// Share of the core tiles a large mountain is tried on first. One tile at a time, large mountains only fit where nothing is placed yet, and the
// core filled up with small ones; so every tile is offered a large mountain first, and the small ones fill what is left.
const CORE_LARGE_MOUNTAIN_CHANCE = 0.9

// Chance a tile of the ring gets an object at its inner edge; it fades to 60 % of that at the outer edge. The blend ring is the densest, so the wall
// still reads as a tight barrier beside the core.
const BLEND_DENSITY = 0.62
const FRINGE_DENSITY = 0.42
// Share of the blend ring's objects that are small mountains, hills and rocks: this at its inner edge, falling to a fifth of it at the outer edge,
// where trees, logs and pools take over.
const BLEND_ROCKY_SHARE = 0.85
// Of the tree side, how many are pools (few) and logs.
const BLEND_POOL_SHARE = 0.06
const BLEND_LOG_SHARE = 0.17

const firstNonEmpty = (...lists: string[][]): string[] => lists.find((l) => l.length > 0) ?? []

/** One-tile obstacles that plug a gap left in the core: small mountains (twice as likely), then rocks, hills and the smallest decorations; a biome with
 *  none of those plugs with trees, so a gap is always closed. */
export function plugCandidates(bands: BorderBands, catalogById: Map<string, CatalogMapObject>, biome: BiomeId): string[] {
  const pools = bands.pools[biome]
  const oneTile = (sid: string): boolean => {
    const solid = computeFootprintTiles(catalogById.get(sid), 0, 0).filter((c) => c.value === 1 || c.value === 2)
    return solid.length === 1 && solid[0].x === 0 && solid[0].z === 0
  }
  const small = pools.smallMountains.filter(oneTile)
  const rest = pools.tiny.filter(oneTile)
  const plugs = [...small, ...small, ...rest]
  return plugs.length > 0 ? plugs : pools.trees.filter(oneTile)
}

export interface PlaceBorderCoreOptions {
  sizeX: number
  sizeZ: number
  zoneIdByNode: readonly number[]
  zoneBiome: Map<number, BiomeId>
  catalogById: Map<string, CatalogMapObject>
  bands: BorderBands
  state: PlacementState
  rng: () => number
  /** The core tiles, in the order they are tried. */
  coreTiles: Iterable<number>
  /** Tiles that get nothing (gates, water, zones too small or islands, anything else the caller keeps clear). */
  skip: (node: number) => boolean
}

/** The sealed centre of the border: large mountains first, in random order so they pack along the whole border, then small mountains, rocks and the smallest obstacles in what is left. */
export function placeBorderCore(options: PlaceBorderCoreOptions): ZonePlacement[] {
  const { sizeX, sizeZ, zoneIdByNode, zoneBiome, catalogById, bands, state, rng, coreTiles, skip } = options
  const placed: ZonePlacement[] = []
  // Row by row first (large mountains pack edge to edge along a straight border), then in random order.
  const tiles = [...coreTiles].filter((node) => !skip(node)).sort((a, b) => a - b)
  const tryOne = (node: number, lists: string[][]): boolean => {
    const biome = zoneBiome.get(zoneIdByNode[node]) ?? ZONE_BIOMES[0]
    for (const list of lists) {
      if (list.length === 0) continue
      const sid = pickWeighted(list, rng, bands.weights?.[biome])
      if (tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) { placed.push({ tempId: state.nextTempId++, sid, node, rotation: decorRotation(sid, catalogById, rng) }); return true }
    }
    return false
  }
  // Two sweeps: the second, in random order, fits the large mountains that still go into the gaps the first one left.
  for (let sweep = 0; sweep < 2; sweep++) {
    for (const node of tiles) {
      if (state.blocked.has(node) || state.usedAnchors.has(node) || rng() >= CORE_LARGE_MOUNTAIN_CHANCE) continue
      tryOne(node, [bands.pools[zoneBiome.get(zoneIdByNode[node]) ?? ZONE_BIOMES[0]].largeMountains])
    }
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
    }
  }
  for (const node of tiles) {
    if (state.blocked.has(node) || state.usedAnchors.has(node)) continue
    const pools = bands.pools[zoneBiome.get(zoneIdByNode[node]) ?? ZONE_BIOMES[0]]
    tryOne(node, [pools.smallMountains, pools.rocks, pools.tiny])
  }
  return placed
}

export interface PlaceBorderRingsOptions {
  sizeX: number
  sizeZ: number
  zoneIdByNode: readonly number[]
  zoneBiome: Map<number, BiomeId>
  catalogById: Map<string, CatalogMapObject>
  bands: BorderBands
  state: PlacementState
  rng: () => number
  /** Distance from the border (borderDepthField). The core is depth 0 and `coreRadius`; the rings start after it. */
  depth: Int8Array
  coreRadius: number
  /** Tiles that get nothing: roads, rivers, gates, water, zones too small, islands. */
  skip: (node: number) => boolean
}

/** The two outer rings: a blend from small mountains, hills and rocks into trees, logs and a few pools; then walkables and the smallest obstacles. */
export function placeBorderRings(options: PlaceBorderRingsOptions): ZonePlacement[] {
  const { sizeX, sizeZ, zoneIdByNode, zoneBiome, catalogById, bands, state, rng, depth, coreRadius, skip } = options
  const { blend, fringe } = ringWidths(sizeX, sizeZ)
  const blendEnd = coreRadius + blend
  const fringeEnd = blendEnd + fringe
  const placed: ZonePlacement[] = []
  for (let node = 0; node < depth.length; node++) {
    const d = depth[node]
    if (d <= coreRadius || d > fringeEnd) continue
    if (skip(node) || state.blocked.has(node) || state.usedAnchors.has(node)) continue
    const biome = zoneBiome.get(zoneIdByNode[node]) ?? ZONE_BIOMES[0]
    const pools = bands.pools[biome]
    let base: number
    let t: number
    let candidates: string[][]
    const roll = rng()
    if (d <= blendEnd) {
      base = BLEND_DENSITY
      t = (d - coreRadius - 1) / Math.max(1, blend)
      // Rocky near the core, wooded further out.
      const rocky = BLEND_ROCKY_SHARE * (1 - 0.8 * t)
      if (rng() < rocky) {
        const r = rng()
        candidates = r < 0.45 ? [pools.smallMountains, pools.hills, pools.rocks] : r < 0.75 ? [pools.hills, pools.smallMountains, pools.rocks] : [pools.rocks, pools.hills, pools.smallMountains]
      } else {
        const r = rng()
        candidates = r < BLEND_POOL_SHARE ? [pools.pools, pools.trees] : r < BLEND_POOL_SHARE + BLEND_LOG_SHARE ? [pools.logs, pools.trees] : [pools.trees]
      }
    } else {
      base = FRINGE_DENSITY
      t = (d - blendEnd - 1) / Math.max(1, fringe)
      candidates = roll < 0.6 ? [pools.walkables, pools.tiny] : [pools.tiny, pools.walkables]
    }
    if (rng() >= base * (1 - 0.4 * t)) continue
    const list = firstNonEmpty(...candidates)
    if (list.length === 0) continue
    const sid = pickWeighted(list, rng, bands.weights?.[biome])
    if (tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) placed.push({ tempId: state.nextTempId++, sid, node, rotation: decorRotation(sid, catalogById, rng) })
  }
  return placed
}
