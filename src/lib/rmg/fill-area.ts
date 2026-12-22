// ─── Fill area: Finish, but only inside the selection ─────────────────────────
// One click on the Select tool's area. It reads the map as it stands, then runs Generate on map's layers inside the area only (generate-on-map.ts, `layers.area`):
//  - amounts follow the ground around the area: a dry run at the default densities is compared with the objects in a ring around the area, and the real run's
//    densities are corrected by the difference (one step, clamped), so a sparse map is filled sparsely and a crowded one crowded;
//  - forests and mountain ranges that stand just outside the area are continued into it, fading out with distance (the Regions layer's hints);
//  - roads and rivers that run up to the area from outside are joined through it (on-map-linework.ts `findStubs`);
//  - map-wide limits count what is already on the map (a university that exists is not added again).
// Nothing outside the area changes except the repainted shape of a river tile that now has a neighbour inside it.

import type { GameCatalog } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { resolveDecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { groupOf, type GridGroup } from '@/lib/map-grid/tile-index'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import { REGION_FOREST, REGION_MOUNTAIN } from '@/store/useRegionHintsStore'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { MapContainer } from '@/lib/map-write'
import { DECORATION_TYPES, TREASURE_TYPES, generateOnMap, type OnMapLayers, type OnMapResult } from './generate-on-map'
import { DEFAULT_DECORATION_DENSITY, defaultOnMapSettings } from './on-map-settings'

/** How far around the area the surroundings are measured (tiles). */
export const RING = 15
/** Fewer free tiles than this in the ring and the measurement means nothing: the default amounts are used. */
export const MIN_RING_TILES = 40
/** Free tiles the area needs before a lake may be added. A lake takes 8-60 % of the ground it grows in (zone-water.ts), so from 144 (12 x 12) the smallest is about 12 tiles.
 *  On the 17 shipped maps the water bodies of 2 tiles or more have a median of about 22 tiles, and the smallest on the small maps (48x48) are 12-13; one-tile bodies are specks, not lakes.
 *  A smaller area would get a puddle that fills most of it. */
const MIN_LAKE_AREA = 144
/** Fill area's own lake chance. The generator rolls min(1, 2 x chance) per neutral zone; at its default 0.4 every area of 144+ free tiles got water (27 of 27 test runs on two shipped maps). */
const LAKE_CHANCE = 0.1
/** The most of an area's free ground that mountain ranges are seeded to cover, whatever the surroundings hold (the generator itself caps them at 25 %). */
const MAX_MOUNTAIN_SEED_COVER = 0.25

/** One correction step, never more than this far from the defaults. */
export const MIN_SCALE = 0.25
export const MAX_SCALE = 3
/** Trees and mountains within this many tiles outside the area are continued into it. */
const SOURCE_REACH = 4
/** How far into the area a forest or range is continued, and the chance of a tile falling off linearly to zero at that distance. */
const CONTINUE_DEPTH = 7
/** A small area gets a shorter reach, about half its side: in an area of 18 free tiles a mountain 7 tiles away would otherwise cover all of it. */
const continueDepthFor = (freeTiles: number): number => Math.min(CONTINUE_DEPTH, Math.max(2, Math.round(Math.sqrt(freeTiles) / 2)))
const FOREST_DENSITY = 0.7
/** The least forest and mountain an area gets whatever surrounds it, as a share of its free tiles. Shipped maps (22 in the game folder): trees median 16 % of the land (p25 5 %),
 *  mountains median 13 % (p25 4 %); 10 % each was picked by trying values on blank maps. Mountains are scaled down for a small area (a big mountain piece fills it), reaching the full floor at FLOOR_FULL_AREA free tiles. */
const FOREST_FLOOR = 0.1
const MOUNTAIN_FLOOR = 0.1
const FLOOR_FULL_AREA = 600
const VALLEY_CHANCE = 0.03

/** Artifacts and resources (chests, camp fires, everything else the treasure loop hands out) are measured and set apart. */
type Density = 'artifact' | 'resource' | 'interactable' | 'guard' | 'decoration'
/** The least an area gets whatever surrounds it (picked by trying values on blank maps). Treasures: 1 = Generate on map's own amount; guards are a chance. */
const MIN_ARTIFACT_DENSITY = 0.2
const MIN_RESOURCE_DENSITY = 0.4
const MIN_GUARD_CHANCE = 0.3
const DENSITY_OF_GROUP: Partial<Record<GridGroup, Density>> = { artifacts: 'artifact', resources: 'resource', interactables: 'interactable', units: 'guard', decorations: 'decoration' }

const PLACEHOLDER_DENSITY: Record<string, Density> = { 'random-squad': 'guard', 'random-item': 'artifact', 'random-res': 'resource', 'random-hire': 'resource' }

/** Tiles at 8-step distance 1..`reach` outside the mask (distance 0 = the mask itself). */
export function distanceOutside(mask: Uint8Array, sizeX: number, sizeZ: number, reach: number): Uint8Array {
  const dist = new Uint8Array(mask.length)
  let frontier: number[] = []
  for (let n = 0; n < mask.length; n++) if (mask[n]) frontier.push(n)
  for (let d = 1; d <= reach && frontier.length > 0; d++) {
    const next: number[] = []
    for (const n of frontier) {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
        const m = nz * sizeX + nx
        if (mask[m] || dist[m]) continue
        dist[m] = d
        next.push(m)
      }
    }
    frontier = next
  }
  return dist
}

export function groupCounts(placed: { node: number; sid: string; type: number; x: number; z: number }[], where: (node: number) => boolean, catalog: GameCatalog): Record<Density, number> {
  const counts: Record<Density, number> = { artifact: 0, resource: 0, interactable: 0, guard: 0, decoration: 0 }
  for (const o of placed) {
    if (!where(o.node) || o.sid === 'city-spawner' || o.sid === 'hero-spawner' || o.sid.startsWith('mine_')) continue
    // The generator leaves placeholders (a squad, an item, a resource, a hire) for the game to roll; they stand for what they become.
    const key = PLACEHOLDER_DENSITY[o.sid] ?? (o.sid.startsWith('random-') ? undefined : DENSITY_OF_GROUP[groupOf(o as never, catalog) as GridGroup])
    if (key) counts[key]++
  }
  return counts
}

export interface FillAreaOptions {
  mask: Uint8Array
  /** The fuzzy edge band (null: off). */
  edge: Uint8Array | null
}

export interface FillAreaResult extends OnMapResult {
  /** Whether the amounts were measured from the ground around the area (false: the defaults, the surroundings are too empty to measure). */
  measured: boolean
  /** The amounts the run used (treasure and the three chances), for the log. */
  densities: Record<Density, number>
}

export async function fillArea(container: MapContainer, catalog: GameCatalog, area: FillAreaOptions, rng: () => number, onProgress?: (label: string, pct: number) => void, signal?: AbortSignal): Promise<FillAreaResult> {
  const ctx = extractMapContext(containerToRawBlocks(container))
  const { sizeX, sizeZ } = ctx
  const { mask } = area
  if (mask.length !== sizeX * sizeZ) throw new Error('The selection does not belong to this map')
  const solid = buildBlockedTileSet(ctx, catalog)
  const water = ctx.waterMap
  const freeTile = (n: number): boolean => !solid.has(n) && !(water[n] && water[n] !== 0) && !(ctx.roadsMap[n] && ctx.roadsMap[n] !== 0) && !ctx.riverNodes.has(n)

  const dist = distanceOutside(mask, sizeX, sizeZ, RING)
  let areaFree = 0
  let ringFree = 0
  for (let n = 0; n < mask.length; n++) {
    if (mask[n]) { if (freeTile(n)) areaFree++ } else if (dist[n] > 0 && freeTile(n)) ringFree++
  }

  const d = defaultOnMapSettings()
  const defaults = { artifact: d.treasureDensity, resource: d.treasureDensity, interactable: d.interactableDensity, guard: d.encounterDensity, decoration: DEFAULT_DECORATION_DENSITY }
  const densities = { ...defaults }
  const layersWith = (v: typeof defaults, hints: Uint8Array | null): OnMapLayers => ({
    settings: { richness: d.richness, difficulty: d.difficulty },
    area: { mask, edge: area.edge },
    water: areaFree >= MIN_LAKE_AREA ? { chance: LAKE_CHANCE } : undefined,
    elevation: { hillChance: d.hillChance, valleyChance: VALLEY_CHANCE },
    mines: {},
    roads: { spurChance: d.spurChance },
    rivers: { count: 0 },
    regions: hints ? { hints, forestDensity: FOREST_DENSITY, mountainTarget, forestTarget } : undefined,
    treasures: { density: Math.max(v.artifact, v.resource), kindDensity: { artifacts: v.artifact, resources: v.resource }, types: new Set(TREASURE_TYPES) },
    decorations: { types: new Set(DECORATION_TYPES), density: v.decoration, biomePurity: d.biomePurity, allowHighContrastBiomes: d.highContrast },
    interactables: { density: v.interactable, disabledSids: d.disabledSids },
    encounters: { density: v.guard, guardExisting: false },
  })

  // Forests and ranges at the edge, continued inward.
  const hints = new Uint8Array(mask.length)
  const depth = continueDepthFor(areaFree)
  for (const o of ctx.placedObjects) {
    if (o.type !== 0 || mask[o.node] || dist[o.node] === 0 || dist[o.node] > SOURCE_REACH) continue
    const kind = resolveDecorationSubcategory(o.sid, findMapObject(catalog, o.sid)?.category)
    const hint = kind === 'trees' ? REGION_FOREST : kind === 'mountains' ? REGION_MOUNTAIN : 0
    if (hint === 0) continue
    for (let dz = -depth; dz <= depth; dz++) for (let dx = -depth; dx <= depth; dx++) {
      const x = o.x + dx
      const z = o.z + dz
      if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
      const n = z * sizeX + x
      if (!mask[n] || hints[n] === REGION_MOUNTAIN) continue
      const reach = Math.hypot(dx, dz)
      if (reach < depth && rng() < 1 - reach / depth) hints[n] = hint
    }
  }
  // Mountains inside the area, not only at its edge: the ground around the area says how much of the land is mountain (shipped maps: a median of about 12 %), and
  // ranges are grown inside the area until it has that share. Without this a big area got mountains only within a few tiles of its border (the ordinary
  // scenery adds few), 1-4 % against 10-19 % around it.
  let ringLand = 0
  let ringMountain = 0
  for (let n = 0; n < mask.length; n++) if (!mask[n] && dist[n] > 0 && !water[n]) ringLand++
  for (const o of ctx.placedObjects) {
    if (o.type !== 0 || mask[o.node] || o.sid.startsWith('mountain_water') || resolveDecorationSubcategory(o.sid, findMapObject(catalog, o.sid)?.category) !== 'mountains') continue
    for (const c of computeFootprintTiles(findMapObject(catalog, o.sid), o.x, o.z)) {
      const n = c.z * sizeX + c.x
      if (c.value === 1 && c.x >= 0 && c.z >= 0 && c.x < sizeX && c.z < sizeZ && !mask[n] && dist[n] > 0) ringMountain++
    }
  }
  // The generator grows the ranges (it knows which tiles it may still use); this only says how many tiles they should cover.
  const mountainShare = Math.max(ringLand >= MIN_RING_TILES ? Math.min(MAX_MOUNTAIN_SEED_COVER, ringMountain / ringLand) : 0, MOUNTAIN_FLOOR * Math.min(1, areaFree / FLOOR_FULL_AREA))
  const mountainTarget = Math.round(areaFree * mountainShare)
  // Forests the same way, with no cap: the share of the ring's land under trees is how much of the area gets forest, edge or no edge, and never less than the floor.
  let ringTrees = 0
  for (const o of ctx.placedObjects) {
    if (o.type !== 0 || mask[o.node] || resolveDecorationSubcategory(o.sid, findMapObject(catalog, o.sid)?.category) !== 'trees') continue
    for (const c of computeFootprintTiles(findMapObject(catalog, o.sid), o.x, o.z)) {
      const n = c.z * sizeX + c.x
      if (c.value === 1 && c.x >= 0 && c.z >= 0 && c.x < sizeX && c.z < sizeZ && !mask[n] && dist[n] > 0) ringTrees++
    }
  }
  const forestTarget = Math.round(areaFree * Math.max(ringLand >= MIN_RING_TILES ? ringTrees / ringLand : 0, FOREST_FLOOR))
  const anyHints = mountainTarget > 0 || forestTarget > 0 || hints.some((h) => h !== 0)

  let measured = false
  if (ringFree >= MIN_RING_TILES && areaFree > 0) {
    // The dry run: what the defaults would put in the area, counted the way the ring is counted.
    const windowedDry = (label: string, pct: number): void => onProgress?.(label, Math.round(pct * 0.4))
    const dry = await generateOnMap(container, catalog, layersWith(defaults, anyHints ? hints : null), rng, windowedDry, signal)
    const dryCtx = extractMapContext(containerToRawBlocks(dry.container))
    const made = groupCounts(dryCtx.placedObjects, (n) => mask[n] === 1, catalog)
    const before = groupCounts(ctx.placedObjects, (n) => mask[n] === 1, catalog)
    const around = groupCounts(ctx.placedObjects, (n) => !mask[n] && dist[n] > 0, catalog)
    for (const key of Object.keys(densities) as Density[]) {
      const target = (around[key] / ringFree) * areaFree
      const generated = made[key] - before[key]
      if (generated <= 0 && target <= 0) continue
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, target / Math.max(1, generated)))
      // Chances cannot pass 1; the treasure amount can.
      densities[key] = key === 'artifact' || key === 'resource' ? defaults[key] * scale : Math.min(1, defaults[key] * scale)
    }
    measured = true
  }
  // However sparse the surroundings, an area gets at least these amounts.
  densities.artifact = Math.max(densities.artifact, MIN_ARTIFACT_DENSITY)
  densities.resource = Math.max(densities.resource, MIN_RESOURCE_DENSITY)
  densities.guard = Math.min(1, Math.max(densities.guard, MIN_GUARD_CHANCE))
  const from = measured ? 40 : 0
  const result = await generateOnMap(container, catalog, layersWith(densities, anyHints ? hints : null), rng, (label, pct) => onProgress?.(label, Math.round(from + (pct / 100) * (100 - from))), signal)
  return { ...result, measured, densities }
}
