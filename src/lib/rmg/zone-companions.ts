// ─── Company for lone pickups, items and guards ──────────────────────────────
// A resource pile, an item or a guard squad with no scenery beside it at all (no
// tree, rock, ground cover, mountain or pool) looks placed, not grown. Every such
// one gets a little: walkable ground cover, now and then one small tree, rock or
// mountain. It is deliberately sparse (one or two walkables, at most one solid
// piece each) and it never blocks the way: nothing goes on or beside an
// entrance, a guard's tile, and a solid piece only on a diagonal corner of a
// tile the player has to step on, so the four sides of a squad stay open.

import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { buildFuzzyObstaclePools } from '@/lib/map-grid/fuzzy-obstacle'
import { isGroundCoverSid } from '@/lib/map-grid/decoration-subcategories'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import { entranceApproachTiles, isRotationallySymmetricFootprint, tryPlaceAt, type PlacementState, type ZonePlacement } from './zone-population'

/** Chance a bare anchor gets company: always, since a bare pickup is what this rule is against. */
export const COMPANION_CHANCE = 1
/** A solid companion is a tree, rock or small mountain of at most this many solid tiles. */
const MAX_SOLID_TILES = 4
/** Chance the company includes one solid piece (otherwise ground cover only). */
const SOLID_CHANCE = 0.35
/** Chance that solid piece is a mountain rather than a tree or rock. */
const MOUNTAIN_SHARE = 0.25
/** An anchor counts as accompanied when any scenery object is anchored within this many tiles. Other pickups and guards do not count. */
const NEIGHBOUR_RADIUS = 2

/** The anchors of the scenery (`environments`) objects among `list`, for `decorationNodes`. */
export function sceneryAnchorNodes(list: { sid: string; node: number }[], catalogById: Map<string, CatalogMapObject>): number[] {
  return list.filter((p) => catalogById.get(p.sid)?.category === 'environments').map((p) => p.node)
}

export interface CompanionAnchor {
  sid: string
  node: number
  /** A guard squad or other single-tile anchor: its solid company goes only on diagonal corners. */
  single?: boolean
}

export interface ScatterCompanionsOptions {
  sizeX: number
  sizeZ: number
  anchors: CompanionAnchor[]
  zoneBiome: Map<number, BiomeId>
  zoneIdByNode: ArrayLike<number>
  catalog: GameCatalog
  catalogById: Map<string, CatalogMapObject>
  state: PlacementState
  rng: () => number
  /** Anchors of the scenery already on the map (see sceneryAnchorNodes): an anchor with one of these close by is not bare. */
  decorationNodes: Iterable<number>
  /** Roads, rivers and water: nothing goes there. */
  excludedNodes: ReadonlySet<number>
  /** Whether this sid may be used (the caller's own decoration-type filter). Default: all. */
  allow?: (sid: string) => boolean
  /** Scales COMPANION_CHANCE (the scenery density setting). Default 1. */
  chanceScale?: number
}

function shuffled<T>(list: T[], rng: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function scatterCompanions(options: ScatterCompanionsOptions): ZonePlacement[] {
  const { sizeX, sizeZ, anchors, zoneBiome, zoneIdByNode, catalog, catalogById, state, rng, excludedNodes } = options
  const allow = options.allow ?? (() => true)
  const chance = Math.min(1, COMPANION_CHANCE * (options.chanceScale ?? 1))
  const pools = buildFuzzyObstaclePools(catalog.mapObjects)
  const placements: ZonePlacement[] = []
  const inBounds = (x: number, z: number): boolean => x >= 0 && x < sizeX && z >= 0 && z < sizeZ
  const solidNodes = (sid: string, node: number): number[] =>
    computeFootprintTiles(catalogById.get(sid), node % sizeX, Math.floor(node / sizeX)).filter((c) => c.value === 1).map((c) => c.z * sizeX + c.x)

  // Companions placed here count as scenery for the anchors after them.
  const scenery = new Set<number>(options.decorationNodes)

  for (const anchor of anchors) {
    if (rng() >= chance) continue
    const ax = anchor.node % sizeX
    const az = Math.floor(anchor.node / sizeX)
    const cells = computeFootprintTiles(catalogById.get(anchor.sid), ax, az)
    const footprint = new Set(cells.filter((c) => c.value !== 0).map((c) => c.z * sizeX + c.x))
    footprint.add(anchor.node)
    const guardTile = state.guardTileByNode.get(anchor.node)

    let accompanied = false
    for (const n of scenery) {
      if (Math.max(Math.abs((n % sizeX) - ax), Math.abs(Math.floor(n / sizeX) - az)) <= NEIGHBOUR_RADIUS) { accompanied = true; break }
    }
    if (accompanied) continue

    const biome = (state.tileBiome?.[anchor.node] ?? zoneBiome.get(zoneIdByNode[anchor.node])) as BiomeId | undefined
    if (biome === undefined) continue
    const pool = pools[biome]
    const walkables = pool.clutter.filter((sid) => isGroundCoverSid(sid, catalog) && allow(sid))
    const smallSolids = (list: string[]): string[] => list.filter((sid) => allow(sid) && solidNodes(sid, 0).length > 0 && solidNodes(sid, 0).length <= MAX_SOLID_TILES)
    const trees = smallSolids(pool.obstacles)
    const mountains = smallSolids(pool.mountains)

    // Entrances and the tiles in front of them stay clear; a guard tile and anything already claimed is refused by tryPlaceAt.
    const approach = entranceApproachTiles(cells, sizeX, sizeZ)
    const keepClear = new Set<number>([...approach.front, ...approach.sides, ...approach.diagonals])
    if (guardTile !== undefined) keepClear.add(guardTile)

    const ring: { node: number; diagonal: boolean }[] = []
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = ax + dx
        const z = az + dz
        if (!inBounds(x, z)) continue
        const node = z * sizeX + x
        if (footprint.has(node) || keepClear.has(node) || excludedNodes.has(node)) continue
        const close = Math.max(Math.abs(dx), Math.abs(dz)) === 1
        // Ground cover may be a tile further out; the solid piece sits right beside the anchor.
        ring.push({ node, diagonal: close && dx !== 0 && dz !== 0 })
      }
    }
    const nextTo = (node: number): boolean => Math.max(Math.abs((node % sizeX) - ax), Math.abs(Math.floor(node / sizeX) - az)) <= 1

    const put = (sid: string, node: number): boolean => {
      if (!tryPlaceAt(sid, node, sizeX, sizeZ, catalogById, state)) return false
      placements.push({ tempId: state.nextTempId++, sid, node, rotation: isRotationallySymmetricFootprint(sid, catalogById) ? randomDecorRotation(rng) : undefined })
      scenery.add(node)
      return true
    }

    // One solid piece at most. Single-tile anchors take it on a corner only; bigger ones on any free tile beside the footprint outside the keep-clear set.
    if (rng() < SOLID_CHANCE) {
      const useMountain = mountains.length > 0 && (trees.length === 0 || rng() < MOUNTAIN_SHARE)
      const list = useMountain ? mountains : trees
      if (list.length > 0) {
        const spots = shuffled(ring.filter((r) => nextTo(r.node) && (!anchor.single || r.diagonal)), rng)
        let done = false
        for (const spot of spots) {
          const sid = list[Math.floor(rng() * list.length)]
          const solid = solidNodes(sid, spot.node)
          if (solid.some((n) => keepClear.has(n) || footprint.has(n) || excludedNodes.has(n) || !inBounds(n % sizeX, Math.floor(n / sizeX)))) continue
          if (anchor.single && solid.some((n) => !nextTo(n) || (n % sizeX === ax) || Math.floor(n / sizeX) === az)) continue
          if (put(sid, spot.node)) { done = true; break }
        }
        if (done && rng() < 0.5) continue
      }
    }

    // Ground cover: one or two pieces, never blocking, so any free tile near the anchor will do.
    if (walkables.length === 0) continue
    const count = 1 + (rng() < 0.5 ? 1 : 0)
    let added = 0
    for (const spot of shuffled(ring, rng)) {
      if (added >= count) break
      if (put(walkables[Math.floor(rng() * walkables.length)], spot.node)) added++
    }
  }
  return placements
}
