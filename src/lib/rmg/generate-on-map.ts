// ─── Random map generation on top of a map somebody already started ──────────
// Pure: takes the open map's container, returns a new container with the chosen layers added. Existing content is never touched:
// the placers only get free tiles (existing footprints, water, roads, rivers, elevation walls and anchors are seeded into the collision
// state), and nothing is moved or deleted. Zones come from the user's own biome regions (zones-from-terrain.ts), not from a zone graph.
// Layers run in the generator's own order (water, elevation, treasure, scenery, interactables, guards) so later ones see earlier ones.

import type { GameCatalog, CatalogMapObject } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { buildBlockedTileSet, isElevationWallTile, objectBlockedCells } from '@/lib/map-grid/passability'
import { computeFootprintTiles, entranceGroups, protectedNeighborNodes } from '@/lib/map-grid/footprint'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { resolveDecorationSubcategory, type DecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { addObjectInstance, addObjectInstances, deleteObjectInstance, paintClimbTiles, paintLevelTiles, paintRiverTiles, paintRoadTiles, paintTerrainTiles, paintWaterTiles, type MapContainer } from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { difficultyIndex, resolveRichness, type RmgDifficulty, type RmgRichness } from './classic-presets'
import { buildInteractableRarity } from './interactable-rarity'
import { applySchemaTuning, EMPTY_TUNING } from './rmg-tuning'
import { BUILTIN_RMG_SCHEMA } from './rmg-schema'
import { buildObjectLogicsIndex } from './value-model'
import { collectArtifactSids } from './object-variety'
import { guardCategoryOf, isGuardCandidate, scatterProximityGuards } from './zone-guard-scatter'
import { sceneryAnchorNodes, scatterCompanions, type CompanionAnchor } from './zone-companions'
import { scatterZoneElevation, splitElevationChances } from './zone-elevation'
import { scatterZoneFauna } from './zone-fauna'
import { scatterZoneInteractables } from './zone-interactables'
import { scatterZoneObstacles } from './zone-decoration'
import { scatterEdgeFrame } from './zone-edge-frame'
import { DEFAULT_EDGE_FRAME, DEFAULT_RIVER_BANK_DENSITY } from './rmg-tuning'
import { scatterMineSurroundings } from './zone-mine-surround'
import { scatterMountainRim } from './zone-mountain-rim'
import { scatterRiverBanks } from './zone-river-banks'
import { scatterCoastMarsh } from './zone-coast-marsh'
import { scatterBeaches } from './zone-beaches'
import { scatterBiomePatches } from './zone-biome-patches'
import { blendZoneBordersWFC } from './terrain-wfc'
import { sidBiome } from './biome-isolation'
import { planBridges } from '@/lib/map-grid/road-bridges'
import { scatterZoneWater } from './zone-water'
import { scatterWaterMountains } from './water-mountains'
import type { ZoneSpec } from './zone-graph'
import { placeRoadBridges } from './zone-bridges'
import { createPlacementState, createZonePopulator, tryPlaceAt, type ConcreteSquadPlacement, type PlacementState, type ZonePlacement } from './zone-population'
import { carveRiversOnMap, continueRivers, findStubs, layRoads } from './on-map-linework'
import { placementAllowed } from '@/lib/map-grid/selection-mask'
import { carveGates, planBorderGates, wallZoneBorders, type BorderGatePlan } from './on-map-borders'
import { closeBorderLeaks } from './zone-boundary'
import { pickSquadRange, randomInRange, sampleFraction } from '@/lib/map-grid/squad-pool'
import { RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS } from './guard-value-bands'
import { paintOnMapTerrain, type OnMapTerrainLayer } from './on-map-terrain'
import { zonesFromTerrain } from './zones-from-terrain'
import i18n from '@/lib/i18n'
import { createStageTimer, type GenerationTimings, type StageTimer } from './stage-timer'
import { computePlayerBalance, type PlayerBalance } from '@/lib/map-grid/player-balance'
import { BALANCE_TARGET_SCORE, MAX_BALANCE_ATTEMPTS as FULL_MAP_BALANCE_ATTEMPTS } from './generate-map-file'
import { yieldToUI } from '@/lib/async-utils'
import { runPlacementAutoFix } from '@/lib/map-grid/auto-fix-pass'
import { accessNodesFor, buildPortalEdges, reachabilityWalls } from '@/lib/map-grid/reachability-validation'
import { createLakeGuard } from './lake-guard'
import type { ZoneIssue } from './image-zones'
import { preparePaintedMap, type PaintedMapReport } from './prepare-painted-map'
import { createH3DecorationPicker } from '@/lib/h3-import/h3-decoration-pools'
import { packMountainClusterVaried, pickTreeClusterVaried, randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import { REGION_FOREST } from '@/store/useRegionHintsStore'
import { describeMapValidationIssue, findMapValidationIssues } from '@/lib/map-grid/map-validation'

/** The Map Grid's own decoration subcategories (decoration-subcategories.ts), so the names match the object browser and the stats. The game has no bush
 *  objects; shrub-like things are in walkable (grass, flowers, mushrooms) or other. */
export const DECORATION_TYPES = ['trees', 'mountains', 'rocks', 'hills', 'walkable', 'pools', 'other', 'animals', 'fx'] as const satisfies readonly DecorationSubcategory[]
export type DecorationType = (typeof DECORATION_TYPES)[number]

export const TREASURE_TYPES = ['resources', 'artifacts', 'chests', 'hires', 'buildings'] as const
export type TreasureType = (typeof TREASURE_TYPES)[number]

/** Which treasure checkbox a treasure-loop object belongs to: resource piles and storages, artifacts, chests (incl. Pandora and scroll boxes), hires, and
 *  everything else the pools hand out (buildings, dwellings). */
const SCROLL_BOX_SIDS = new Set(['scroll_box', 'enchanted_scroll_box'])
/** The artifact pool hands out scroll boxes too, far more often than the game's maps have them: they count as chests and only this share is kept. */
const SCROLL_BOX_KEEP = 0.15

export function treasureTypeOf(sid: string, artifactSids: Set<string>): TreasureType {
  if (sid.startsWith('resource_') || sid.startsWith('storage_') || sid === 'random-res') return 'resources'
  if (sid === 'chest' || SCROLL_BOX_SIDS.has(sid)) return 'chests'
  if (sid === 'random-item' || artifactSids.has(sid)) return 'artifacts'
  if (sid === 'random-hire') return 'hires'
  return 'buildings'
}

/** A guard counts as belonging to the nearest treasure object within this many tiles. */
const GUARD_TIE_RADIUS = 4

/** Same stand-in as the full generator: classic zone/treasure guards are scaled up so their total value matches the game templates. */
const CLASSIC_ZONE_GUARD_SCALE = 1
/** An existing object with a squad this close (tiles) already counts as guarded. */
const GUARDED_RADIUS = 3
/** Water, hills, treasure and interactables keep this far from a start city: a hand-made map is often one big biome region around all its starts, so "the
 *  player zone" cannot be told apart by region the way the generator's zones can. */
const START_PROTECT_RADIUS = 12
/** On a small map with many starts a fixed radius would leave almost no room, so the protected area is capped at this share of the map (radius never below 5). */
const START_PROTECT_MAX_SHARE = 0.35
const START_PROTECT_MIN_RADIUS = 5
/** Largest factor the treasure amount is raised by when only some kinds are ticked (the unticked ones are thrown away, so a plain amount would shrink). */
const MAX_KIND_COMPENSATION = 6
/** The ground around a start city that its mines and dust are placed in (the start kit puts them 5-17 tiles out). */
const START_ZONE_RADIUS = 20
const START_KIT_REACH = 17
/** Ids of the stand-in start zones, clear of the terrain regions' ids. */
const START_ZONE_ID_BASE = 100000
/** Tiles from the nearest start per guard-difficulty step: under one step only Easy guards, under two Easy/Normal, further out the full spread (the zone graph's hop count has no meaning on a hand-made map). */
const GUARD_DEPTH_STEP = 18
/** Gate guards use the Lethal band from this far out, Impossible before it. */
const LETHAL_GATE_DISTANCE = 30
/** Gate guards are stronger than the Impossible/Lethal band alone (the full generator's 'strong' border setting). */
const GATE_GUARD_SCALE = 1.5
/** Ceiling for a gate guard: the Lethal band times the scale reached 150K+, far past what a border should cost. */
const GATE_GUARD_MAX_VALUE = 60000
/** Chance a new treasure object gets a guard (the rest stand free, like the odd unguarded pile on a real map). */
const TREASURE_GUARD_CHANCE = 0.95
/** Fairness attempts: 30% fewer than the full generator's, since every attempt here runs every layer on the whole map. */
const MAX_BALANCE_ATTEMPTS = Math.round(FULL_MAP_BALANCE_ATTEMPTS * 0.7)
/** Resource piles (gold, ore, wood, ...) are cheap to take: only this share of them keeps a guard. */
const RESOURCE_GUARD_SHARE = 0.5

export interface OnMapLayers {
  /** Strength words shared by treasure and guards. */
  settings: { richness: RmgRichness; difficulty: RmgDifficulty }
  /** Biomes on free ground (see on-map-terrain.ts). Runs first: every other layer works on the new terrain. */
  terrain?: OnMapTerrainLayer
  /** Obstacles along the borders between zones, with gates (needs zones: the terrain layer's zones, or the map's own `areas`). */
  borders?: boolean
  /** Borders follow the player areas the user painted on the map, not the terrain layer's zones. */
  definedZones?: boolean
  /** Lakes in the zones that have no start city. `chance` is the full generator's waterChance (0-1). */
  water?: { chance: number }
  /** Hills and dry valleys (with their ramps). */
  elevation?: { hillChance: number; valleyChance: number }
  /** Roads: the cities are joined by stone roads and mines and dwellings get spurs (`spurChance`) to the nearest road. */
  roads?: { spurChance: number }
  /** Mines (and a start's dust) with their guards, placed like the generator does: start-kit distances around each start city, mine count by size in the other regions. */
  mines?: Record<string, never>
  /** Rivers with their source mountains and end pools. */
  rivers?: { count: number }
  /** Treasure piles, artifacts, dwellings and hires with their guards, in the zones that have no start city. */
  /** `kindDensity` (Fill area): artifacts and everything else are wanted in different amounts; `density` is then the larger of the two and the other kind keeps a matching share of its objects. */
  treasures?: { density: number; types: ReadonlySet<TreasureType>; kindDensity?: { artifacts: number; resources: number } }
  /** Which decoration kinds to add. */
  /** `biomePurity` is the Map Grid brushes' slider: 1 = each region's own biome only, lower = more borrowed from other biomes. */
  decorations?: { types: ReadonlySet<DecorationType>; density: number; biomePurity: number; allowHighContrastBiomes: boolean }
  interactables?: { density: number; disabledSids: ReadonlySet<string> }
  /** Guards beside the new interactables, and optionally beside existing unguarded objects. */
  encounters?: { density: number; guardExisting: boolean }
  /** A map painted by hand from a picture: before the layers run, derive the zones from the cities and landmasses (and paint them as the player areas, which the borders then follow),
   *  put a portal pair between landmasses the sea cuts off, and give every player city a faction and a hero. See prepare-painted-map.ts. */
  painted?: { replaceAreas: boolean; /** The Regions tool's marks: mountain marks shape the zone borders. */ hints?: Uint8Array }
  /** Trees and mountain ranges over the areas marked with the Regions tool (one byte per tile: REGION_FOREST / REGION_MOUNTAIN), by the H3 importer's packing rules. Runs after the border gates are decided, so it keeps off them. */
  regions?: { hints: Uint8Array; /** Share of forest-marked tiles that get a tree (0-1). */ forestDensity: number; /** Tiles the mountain ranges should cover in all (Fill area): ranges are grown on free ground until the marked ones reach it. */ mountainTarget?: number; /** Tiles the forests should cover in all (Fill area): forests are grown on free ground until the marked ones reach it. */ forestTarget?: number }
  /** Fill area: every layer works only inside this selection (1 = in), and roads and rivers that run up to it from outside are continued through it. On the fuzzy edge band
   *  only objects that do not block are placed. No borders, terrain or fairness re-rolls with an area. */
  area?: { mask: Uint8Array; edge: Uint8Array | null }
  /** Beautify (beautify-area.ts): the cosmetic rules the generator has that Generate on map does not run, inside `area`. The scenery, fauna, edge frame and water mountains
   *  come from the `decorations` layer; these are the rest. */
  /** Only count what the layers would place (Beautify's amount measurement): returns before the map is written and the auto-fix runs, with `dryPlaced` set. */
  dryRun?: boolean
  beautify?: {
    /** Organic biome seams, small patches of a related biome and sand beaches: repaints ground that has nothing standing on it. */
    smoothGround: boolean
    /** Trees or rock beside the mines already on the map. */
    mineSurround: boolean
    /** The foot of the mountain ranges already on the map: small mountains, rocks and trees, and the notches filled (zone-mountain-rim.ts). */
    mountainRim: boolean
    /** Bridges where an existing road crosses a straight river. */
    bridges: boolean
    /** Stones, tufts and reeds along rivers and at their mouths. */
    riverBanks: boolean
    /** Weed and reeds on the water along the shores. */
    shorePlants: boolean
  }
}

export interface OnMapResult {
  container: MapContainer
  /** Things added, by layer. */
  /** What Generate on map did to a painted map before the layers (null: not asked for). */
  prepared: PaintedMapReport | null
  added: { regions: number; terrain: number; borders: number; water: number; elevation: number; roads: number; rivers: number; mines: number; treasures: number; decorations: number; fauna: number; interactables: number; encounters: number }
  /** What the placement auto-fix did and what it could not fix, without the problems the map already had. */
  warnings: string[]
  /** How even the players' areas are after the run (null: the map has no painted player areas to compare). */
  balance: PlayerBalance | null
  timings: GenerationTimings
  /** `dryRun` only: the objects the layers would have placed. */
  dryPlaced?: { node: number; sid: string; type: number; x: number; z: number }[]
}

function decorationTypeOf(sid: string, catalogById: Map<string, CatalogMapObject>): DecorationSubcategory {
  return resolveDecorationSubcategory(sid, catalogById.get(sid)?.category)
}

/** Runs a scatter on a throw-away copy of the state, keeps the placements `keep` accepts, and books those into the real state. The placers mark
 *  every tile they try, so a dropped placement would otherwise leave an empty patch behind. */
function scatterKeeping(state: PlacementState, run: (scratch: PlacementState) => ZonePlacement[], keep: (p: ZonePlacement) => boolean, sizeX: number, sizeZ: number, catalogById: Map<string, CatalogMapObject>): ZonePlacement[] {
  const scratch: PlacementState = { ...state, blocked: new Set(state.blocked), usedAnchors: new Set(state.usedAnchors), guardTileByNode: new Map(state.guardTileByNode), reservedGuardTiles: new Set(state.reservedGuardTiles) }
  const kept: ZonePlacement[] = []
  for (const p of run(scratch)) {
    if (!keep(p)) continue
    if (tryPlaceAt(p.sid, p.node, sizeX, sizeZ, catalogById, state)) kept.push({ ...p, tempId: state.nextTempId++ })
  }
  return kept
}

/** The painted map's zones have an error (a city in water, a zone too thin for the border band); the report says which. */
export class PaintedMapError extends Error {
  constructor(readonly report: PaintedMapReport) { super(i18n.t('mapGrid.generateOnMap.painted.blocked', { issues: report.issues.filter((i) => i.severity === 'error').map(describeZoneIssue).join('; ') })) }
}

/** Thrown when the run is cancelled; nothing has been written to the open map by then. */
export class OnMapCancelled extends Error {
  constructor() { super('Generating cancelled') }
}

/**
 * The whole run, re-rolled for fairness like the full generator (generate-map-file.ts): the finished map is scored with the same
 * `computePlayerBalance` the Stats panel shows, and while the score is under the target another attempt is made from the original map.
 * The best attempt wins. `onProgress` gets the name of the layer about to run and 0-100; the thread is released after each report so the dialog can repaint.
 */
export async function generateOnMap(container: MapContainer, catalog: GameCatalog, layers: OnMapLayers, rng: () => number, onProgress?: (label: string, pct: number) => void, signal?: AbortSignal): Promise<OnMapResult> {
  const checkCancelled = (): void => { if (signal?.aborted) throw new OnMapCancelled() }
  // Zones, portals and heroes are added once; the fairness re-rolls below all start from this map.
  let prepared: PaintedMapReport | null = null
  if (layers.painted) {
    const result = preparePaintedMap({ container, catalog, rng, hints: layers.painted.hints, replaceAreas: layers.painted.replaceAreas })
    if (!result.ok) throw new PaintedMapError(result.report)
    container = result.container
    prepared = result.report
    // The zones just painted are what the borders follow.
    if (layers.borders && result.report.zonesPainted) layers = { ...layers, definedZones: true }
  }
  const balanceOf = (result: { container: MapContainer }): PlayerBalance | null => computePlayerBalance(extractMapContext(containerToRawBlocks(result.container)), catalog)
  const windowed = (lo: number, hi: number, prefix: string) => (label: string, pct: number): void => onProgress?.(`${prefix}${label}`, Math.round(lo + (pct / 100) * (hi - lo)))
  const FIRST_ATTEMPT_END = 70
  const timer = createStageTimer()
  let best = await generateOnMapOnce(container, catalog, layers, rng, windowed(0, FIRST_ATTEMPT_END, ''), signal, timer)
  checkCancelled()
  if (layers.dryRun) return { ...best, prepared, balance: null, timings: timer.finish() }
  timer.mark(i18n.t('rmg.progress.fairnessCheck'))
  let bestBalance = balanceOf(best)
  let bestScore = bestBalance?.score ?? 100
  onProgress?.(i18n.t('rmg.progress.checkingFairness', { score: bestScore }), FIRST_ATTEMPT_END)
  await yieldToUI()
  checkCancelled()
  const slice = (98 - FIRST_ATTEMPT_END) / (MAX_BALANCE_ATTEMPTS - 1)
  for (let attempt = 2; attempt <= (layers.area ? 1 : MAX_BALANCE_ATTEMPTS) && bestScore < BALANCE_TARGET_SCORE; attempt++) {
    const lo = Math.round(FIRST_ATTEMPT_END + (attempt - 2) * slice)
    const prefix = i18n.t('rmg.progress.rebalancePrefix', { attempt, max: MAX_BALANCE_ATTEMPTS, score: bestScore })
    onProgress?.(`${prefix}${i18n.t('rmg.progress.startingOver')}`, lo)
    await yieldToUI()
    const next = await generateOnMapOnce(container, catalog, layers, rng, windowed(lo, Math.round(lo + slice), prefix), signal, timer)
    checkCancelled()
    timer.mark(i18n.t('rmg.progress.fairnessCheck'))
    const nextBalance = balanceOf(next)
    const nextScore = nextBalance?.score ?? 100
    if (nextScore > bestScore) { best = next; bestBalance = nextBalance; bestScore = nextScore }
  }
  {
    const lines = prepared ? prepared.issues.map(describeZoneIssue) : []
    if (prepared?.zonesPainted) lines.unshift(i18n.t('mapGrid.generateOnMap.painted.zones', { count: prepared.zoneCount }))
    if (prepared?.portals && prepared.portals.pairs > 0) lines.push(i18n.t('mapGrid.generateOnMap.painted.portals', { count: prepared.portals.pairs }))
    if (prepared?.portals && prepared.portals.unpaired > 0) lines.push(i18n.t('mapGrid.generateOnMap.painted.portalsUnpaired', { count: prepared.portals.unpaired }))
    if (prepared && prepared.heroesAssigned > 0) lines.push(i18n.t('mapGrid.generateOnMap.painted.heroes', { count: prepared.heroesAssigned }))
    if (best.added.regions > 0) lines.push(i18n.t('mapGrid.generateOnMap.painted.regions', { count: best.added.regions }))
    best = { ...best, warnings: [...lines, ...best.warnings] }
  }
  return { ...best, prepared, balance: bestBalance, timings: timer.finish() }
}

async function generateOnMapOnce(container: MapContainer, catalog: GameCatalog, layers: OnMapLayers, rng: () => number, onProgress?: (label: string, pct: number) => void, signal?: AbortSignal, timer?: StageTimer): Promise<Omit<OnMapResult, 'balance' | 'timings' | 'prepared'>> {
  const progress = async (labelKey: string, pct: number): Promise<void> => {
    if (signal?.aborted) throw new OnMapCancelled()
    const label = `${i18n.t(`mapGrid.generateOnMap.${labelKey}` as never)}…`
    timer?.mark(label)
    if (!onProgress) return
    onProgress(label, pct)
    await yieldToUI()
    if (signal?.aborted) throw new OnMapCancelled()
  }
  const ctx = extractMapContext(containerToRawBlocks(container))
  const { sizeX, sizeZ } = ctx
  const tileCount = sizeX * sizeZ
  if (sizeX <= 0 || sizeZ <= 0 || ctx.tilesMap.length !== tileCount) throw new Error('The map has no tile data to generate on')
  const catalogById = new Map<string, CatalogMapObject>(catalog.mapObjects.map((o) => [o.id, o]))

  const startNodes = ctx.placedObjects.filter((o) => o.type === 0 && o.sid === 'city-spawner').map((o) => o.node)
  // The terrain layer repaints this copy; everything below reads it, so each layer sees the new biomes.
  const tiles = [...ctx.tilesMap]
  let terrainChanges: { node: number; biomeId: number }[] = []
  let terrainZoneIds: number[] | undefined
  if (layers.terrain) {
    await progress('terrain', 5)
    const occupied = buildBlockedTileSet({ sizeX, sizeZ, placedObjects: ctx.placedObjects, levelsMap: ctx.levelsMap, climbsMap: ctx.climbsMap, waterMap: ctx.waterMap }, catalog)
    for (const o of ctx.placedObjects) occupied.add(o.node)
    ctx.roadsMap.forEach((r, node) => { if (r !== 0) occupied.add(node) })
    for (const node of ctx.riverNodes.keys()) occupied.add(node)
    const painted = paintOnMapTerrain({ sizeX, sizeZ, tiles, occupied, startCount: startNodes.length, layer: layers.terrain, catalogById, rng })
    terrainChanges = painted.changes
    terrainZoneIds = painted.zoneIdByNode
  }
  const terrain = zonesFromTerrain({ sizeX, sizeZ, tilesMap: tiles, startNodes })
  const area = layers.area
  const inArea = (node: number): boolean => !area || area.mask[node] === 1
  // Every scatter draws its tiles from the zones' tile lists, so cutting them to the area keeps the layers inside it.
  if (area) for (const [zoneId, list] of terrain.tilesByZone) terrain.tilesByZone.set(zoneId, list.filter((n) => area.mask[n] === 1))
  // Every region takes part in the placers as a neutral zone; the start cities are protected by distance instead (see START_PROTECT_RADIUS).
  const placerZones = terrain.zones.map((z) => ({ ...z, kind: 'neutral' as const }))
  const nearStart = new Set<number>()
  const protectRadius = startNodes.length === 0 ? START_PROTECT_RADIUS : Math.max(START_PROTECT_MIN_RADIUS, Math.min(START_PROTECT_RADIUS, Math.floor(Math.sqrt((START_PROTECT_MAX_SHARE * tileCount) / (Math.PI * startNodes.length)))))
  for (const s of startNodes) {
    const sx = s % sizeX
    const sz = Math.floor(s / sizeX)
    for (let z = Math.max(0, sz - protectRadius); z <= Math.min(sizeZ - 1, sz + protectRadius); z++) {
      for (let x = Math.max(0, sx - protectRadius); x <= Math.min(sizeX - 1, sx + protectRadius); x++) {
        if (Math.hypot(x - sx, z - sz) <= protectRadius) nearStart.add(z * sizeX + x)
      }
    }
  }
  /** Tiles to the nearest start city (far away when the map has none, so everything gets the full guard spread). */
  const distanceToStart = (node: number): number => {
    let best = Infinity
    for (const s of startNodes) best = Math.min(best, Math.hypot((s % sizeX) - (node % sizeX), Math.floor(s / sizeX) - Math.floor(node / sizeX)))
    return best === Infinity ? 1000 : best
  }
  const awayFromStarts = new Map<number, number[]>()
  for (const [zoneId, tiles] of terrain.tilesByZone) awayFromStarts.set(zoneId, tiles.filter((n) => !nearStart.has(n)))

  // Layers are written into these copies as they run, so each later layer sees the earlier ones.
  const levels = [...ctx.levelsMap]
  const climbs = [...ctx.climbsMap]
  const water = [...ctx.waterMap]
  const waterChanges: { node: number; waterId: number }[] = []
  const levelChanges: { node: number; level: number }[] = []
  const climbChanges: { node: number; climb: 1 }[] = []

  const state = createPlacementState(
    buildBlockedTileSet({ sizeX, sizeZ, placedObjects: ctx.placedObjects, levelsMap: levels, climbsMap: climbs, waterMap: water }, catalog),
    new Set(ctx.placedObjects.map((o) => o.node)),
  )
  state.tileBiome = tiles
  // Beautify adds scenery beside objects that are already standing: the tiles in front of their entrances stay open, the way the generator keeps them open for its own objects.
  if (layers.beautify) {
    for (const o of ctx.placedObjects) {
      if (o.type !== 0) continue
      for (const n of protectedNeighborNodes(computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation), sizeX, sizeZ)) state.blocked.add(n)
    }
  }

  const roadNodes = new Set<number>()
  ctx.roadsMap.forEach((r, node) => { if (r !== 0) roadNodes.add(node) })
  const riverNodes = new Set<number>(ctx.riverNodes.keys())
  const walkable = new Set<number>([...roadNodes, ...riverNodes])
  // Nothing is placed on a road or a river, like the generator (it blocks the road tiles before it places treasure).
  for (const node of walkable) state.blocked.add(node)
  const waterNodes = new Set<number>()
  water.forEach((w, node) => { if (w !== 0) waterNodes.add(node) })
  const excluded = new Set<number>([...walkable, ...waterNodes])
  // Outside the area nothing may be placed, not even a footprint reaching over its edge.
  if (area) for (let node = 0; node < tileCount; node++) if (!area.mask[node]) { state.blocked.add(node); excluded.add(node) }
  // A portal's doorstep stays open: a wall, a lake or a hill that closes it cuts off a whole landmass (measured on a painted map: 193 unreachable placements behind one closed portal).
  const portalDoorsteps = new Set<number>()
  for (const o of ctx.placedObjects) {
    if (o.type !== 0 || !o.sid.startsWith('portal_')) continue
    for (const g of entranceGroups(computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation), sizeX, sizeZ)) {
      const ex = g.entranceNode % sizeX
      const ez = Math.floor(g.entranceNode / sizeX)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (ex + dx >= 0 && ex + dx < sizeX && ez + dz >= 0 && ez + dz < sizeZ) portalDoorsteps.add((ez + dz) * sizeX + ex + dx)
    }
  }
  for (const node of portalDoorsteps) excluded.add(node)
  state.terrainReserved = new Set([...(state.terrainReserved ?? []), ...portalDoorsteps])

  const additions: ZonePlacement[] = []
  /** Existing bridges Beautify takes down because they are on the wrong road or turned the wrong way. */
  const bridgeRemovals: number[] = []
  const roadChanges: { node: number; roadId: number }[] = []
  let riverChanges: { node: number; s: number; isWaterfall?: boolean }[] = []
  const squads: ConcreteSquadPlacement[] = []
  /** Layers that found no room on this map, so "added 0" has a reason in the report. */
  const layerNotes: string[] = []
  const added = { regions: 0, terrain: terrainChanges.length, borders: 0, water: 0, elevation: 0, roads: 0, rivers: 0, mines: 0, treasures: 0, decorations: 0, fauna: 0, interactables: 0, encounters: 0 }

  // Placeholders (squads, spawners) have no solid cells, so a road would run over them: their anchors count as blocked for it. The anchors of walkable
  // decorations do not: nearly every tile of a forest map is one, and counting them closed every route through a wooded area.
  const decorationAnchors = new Set(ctx.placedObjects.filter((o) => o.type === 0 && catalogById.has(o.sid) && !o.sid.startsWith('random-') && !o.sid.endsWith('-spawner')).map((o) => o.node))
  const roadBlocked = (): Set<number> => new Set([...state.blocked, ...[...state.usedAnchors].filter((n) => !decorationAnchors.has(n))])
  const claim = (nodes: Iterable<number>): void => { for (const node of nodes) { walkable.add(node); excluded.add(node); state.blocked.add(node) } }

  // Fill area: the roads and rivers that run up to the area join through it FIRST, before lakes, hills, mines, treasures, decorations and mountain ranges take
  // the ground, and the lines are claimed so none of them is placed across a route. A line that reaches the area and stops there is a bug the user sees at once.
  const wallNodes = new Set<number>()
  let continuedRivers: ReturnType<typeof continueRivers> | null = null
  if (area && layers.roads) {
    const existing = new Map<number, number>()
    ctx.roadsMap.forEach((r, node) => { if (r !== 0) existing.set(node, r) })
    const joined = layRoads({ blocked: roadBlocked(), sizeX, sizeZ, rng, catalogById, existingRoads: existing, spurChance: 0, cities: [], spurPoints: [], stubs: findStubs(roadNodes, area.mask, sizeX, sizeZ) })
    for (const [node, roadId] of joined) { roadChanges.push({ node, roadId }); roadNodes.add(node) }
    claim(joined.keys())
    added.roads += joined.size
  }
  if (area && layers.rivers) {
    for (let node = 0; node < tileCount; node++) if (isElevationWallTile(node, sizeX, sizeZ, levels, climbs)) wallNodes.add(node)
    continuedRivers = continueRivers({ sizeX, sizeZ, rng, stubs: findStubs(riverNodes, area.mask, sizeX, sizeZ), blocked: new Set([...state.blocked].filter((n) => !roadNodes.has(n))), riverNodes, waterNodes, wallNodes })
    claim(riverNodes)
  }

  // Keeps lakes and hills off the things the player must be able to walk between: start cities, existing mines and dwellings, zone centres.
  const keyNodes = ctx.placedObjects.filter((o) => o.type === 0 && (o.sid === 'city-spawner' || o.sid.startsWith('mine_') || o.sid.startsWith('barracks_'))).map((o) => o.node)
  const connectNodes = [...keyNodes, ...terrain.zoneAnchorNode.values()]
  const protectedAnchors = new Set<number>([...state.usedAnchors, ...walkable, ...nearStart, ...portalDoorsteps])
  // Where a hero stands to use every object already on the map: a lake must not cut any of these off from the ones it could reach before.
  const accessNodes = [...new Set(ctx.placedObjects.flatMap((o) => accessNodesFor(o, catalogById, sizeX)))]

  // What a hero can still reach if tiles are walled or flooded: the lake guard's test, built from the map as it stands when the layer runs.
  const reachGuard = () => createLakeGuard({
    // The validator's own walls (pickups are not walls), so what it calls reachable now is what the layer has to keep reachable.
    sizeX, sizeZ, blocked: buildBlockedTileSet({ sizeX, sizeZ, placedObjects: reachabilityWalls(ctx.placedObjects, catalog), levelsMap: levels, climbsMap: climbs, waterMap: water }, catalog), walkable: new Set<number>(),
    seeds: ctx.placedObjects.filter((o) => o.type === 0 && (o.sid === 'city-spawner' || o.sid === 'hero-spawner')).flatMap((o) => { const a = accessNodesFor(o, catalogById, sizeX); return a.length > 0 ? a : [o.node] }),
    targets: ctx.placedObjects.map((o) => accessNodesFor(o, catalogById, sizeX)).filter((a) => a.length > 0),
    portalEdges: buildPortalEdges(ctx.placedObjects, catalogById, sizeX),
  })

  if (layers.water) {
    await progress('water', 12)
    const result = scatterZoneWater({
      sizeX, sizeZ, zones: placerZones, tilesByZone: terrain.tilesByZone, tileBiome: tiles,
      excludedNodes: new Set(terrain.zoneAnchorNode.values()), connectNodes, blocked: state.blocked, usedAnchors: new Set([...protectedAnchors, ...accessNodes]), rng, chance: layers.water.chance,
      acceptLake: reachGuard(), avoidWater: new Set(waterNodes),
    })
    for (const c of result.waterChanges) { water[c.node] = c.waterId; waterChanges.push(c) }
    for (const c of result.levelChanges) { levels[c.node] = c.level; levelChanges.push(c) }
    for (const node of result.waterNodes) { waterNodes.add(node); excluded.add(node); state.blocked.add(node) }
    added.water = result.waterNodes.size
    if (added.water === 0) layerNotes.push(i18n.t('mapGrid.generateOnMap.noRoomWater' as never))
  }

  if (layers.elevation) {
    await progress('elevation', 20)
    const taken = new Set<number>(waterNodes)
    levels.forEach((l, node) => { if (l !== 0) taken.add(node) })
    const common = {
      sizeX, sizeZ, tilesByZone: terrain.tilesByZone, zoneAnchorNode: terrain.zoneAnchorNode,
      excludedNodes: new Set<number>([...terrain.zoneAnchorNode.values(), ...connectNodes]), blocked: state.blocked, usedAnchors: protectedAnchors, rng,
    }
    // A cliff ring that would cut off what a hero can reach now (a thin landmass, a bridge) is dropped; the walls of the pieces already accepted count as walls for the next.
    const acceptWalls = (): ((walls: ReadonlySet<number>) => boolean) => {
      const guard = reachGuard()
      const standing = new Set<number>()
      return (walls) => {
        if (!guard(walls, standing)) return false
        for (const n of walls) standing.add(n)
        return true
      }
    }
    const elevationChances = splitElevationChances(layers.elevation.hillChance, layers.elevation.valleyChance, rng)
    const hills = scatterZoneElevation({ ...common, kind: 'hill', chance: elevationChances.hill, reservedNodes: taken, acceptWalls: acceptWalls() })
    const valleys = scatterZoneElevation({ ...common, kind: 'valley', chance: elevationChances.valley, reservedNodes: new Set([...taken, ...hills.elevatedNodes]), acceptWalls: acceptWalls() })
    for (const r of [hills, valleys]) {
      for (const c of r.levelChanges) { levels[c.node] = c.level; levelChanges.push(c) }
      for (const c of r.climbChanges) { climbs[c.node] = c.climb; climbChanges.push(c) }
    }
    added.elevation = hills.elevatedNodes.size + valleys.elevatedNodes.size
    if (added.elevation === 0) layerNotes.push(i18n.t('mapGrid.generateOnMap.noRoomElevation' as never))
    // Only the wall tiles of a raised or lowered area block walking (passability.ts), not the whole area.
    for (let node = 0; node < tileCount; node++) if (isElevationWallTile(node, sizeX, sizeZ, levels, climbs)) state.blocked.add(node)
  }

  const schema = applySchemaTuning(BUILTIN_RMG_SCHEMA, EMPTY_TUNING)
  const baseDifficulty = catalog.rmgSchema?.difficulties?.[difficultyIndex(layers.settings.difficulty)] ?? schema.difficulties[difficultyIndex(layers.settings.difficulty)]
  const difficulty = baseDifficulty ? { ...baseDifficulty, zoneGuardMultiplier: baseDifficulty.zoneGuardMultiplier * CLASSIC_ZONE_GUARD_SCALE } : undefined
  const guardedByTreasure = new Set<number>()
  /** Treasure objects placed here: the guard pass rolls a guard for the ones the populator did not already guard. */
  const newTreasure: ZonePlacement[] = []
  /** Resource piles that rolled "no guard": neither the populator's guard nor the guard pass gives them one. */
  const unguardedResourceNodes = new Set<number>()

  if (layers.mines) {
    await progress('mines', 28)
    // The generator's own mine placement: every start gets its wood and ore mines and dust at the start-kit distances, and every neutral region gets
    // mines by its size. A start's "zone" is the ground around its city (a hand-made map has no player zones), the regions are the neutral zones.
    const claimedBy = new Map<number, number>()
    startNodes.forEach((s, i) => {
      const sx = s % sizeX
      const sz = Math.floor(s / sizeX)
      for (let z = Math.max(0, sz - START_ZONE_RADIUS); z <= Math.min(sizeZ - 1, sz + START_ZONE_RADIUS); z++) {
        for (let x = Math.max(0, sx - START_ZONE_RADIUS); x <= Math.min(sizeX - 1, sx + START_ZONE_RADIUS); x++) {
          const node = z * sizeX + x
          const d = Math.hypot(x - sx, z - sz)
          if (d > START_ZONE_RADIUS) continue
          const other = claimedBy.get(node)
          if (other === undefined || d < Math.hypot(x - (startNodes[other] % sizeX), z - Math.floor(startNodes[other] / sizeX))) claimedBy.set(node, i)
        }
      }
    })
    const mineZones: ZoneSpec[] = []
    const mineTiles = new Map<number, number[]>()
    const mineBiome = new Map<number, BiomeId>()
    const mineAnchor = new Map<number, number>()
    startNodes.forEach((s, i) => {
      const id = START_ZONE_ID_BASE + i
      mineZones.push({ id, kind: 'player', playerIndex: i + 1, size: 1 })
      mineTiles.set(id, [...claimedBy].filter(([node, owner]) => owner === i && !excluded.has(node)).map(([node]) => node))
      mineBiome.set(id, tiles[s] as BiomeId)
      mineAnchor.set(id, s)
    })
    for (const zone of terrain.zones) {
      mineZones.push({ id: zone.id, kind: 'neutral', size: zone.size })
      mineTiles.set(zone.id, (terrain.tilesByZone.get(zone.id) ?? []).filter((n) => !claimedBy.has(n) && !excluded.has(n)))
      mineBiome.set(zone.id, terrain.zoneBiome.get(zone.id) as BiomeId)
    }
    const scratchState: PlacementState = { ...state, blocked: new Set(state.blocked), usedAnchors: new Set(state.usedAnchors), guardTileByNode: new Map(state.guardTileByNode), reservedGuardTiles: new Set(state.reservedGuardTiles) }
    const result = createZonePopulator({
      sizeX, sizeZ, zones: mineZones, tilesByZone: mineTiles, zoneBiome: mineBiome, catalogById, objectLogicsById: buildObjectLogicsIndex(catalog), state: scratchState, rng,
      catalog, difficulty, guardTuning: EMPTY_TUNING.guards, zoneAnchorNode: mineAnchor, randomCityCount: 0,
    }).populateKeyObjects()
    const cheb = (a: number, b: number): number => Math.max(Math.abs((a % sizeX) - (b % sizeX)), Math.abs(Math.floor(a / sizeX) - Math.floor(b / sizeX)))
    // Only the mines and the dust are wanted (the populator also lays out a start's dwellings and hires). A start that already has such a resource keeps it.
    const objects = result.placements.filter((p) => p.sid !== 'random-squad')
    const isKept = (p: ZonePlacement): boolean => {
      if (!p.sid.startsWith('mine_') && p.sid !== 'resource_dust') return false
      const owner = claimedBy.get(p.node)
      if (owner === undefined || (p.sid !== 'mine_wood' && p.sid !== 'mine_ore' && p.sid !== 'resource_dust')) return true
      return !ctx.placedObjects.some((o) => o.type === 0 && o.sid === p.sid && cheb(o.node, startNodes[owner]) <= START_KIT_REACH)
    }
    const kept = new Map<ZonePlacement, boolean>(objects.map((o) => [o, isKept(o)]))
    const guardOwnerKept = (node: number): boolean => {
      let best: ZonePlacement | undefined
      for (const o of objects) if (cheb(o.node, node) <= GUARD_TIE_RADIUS && (!best || cheb(o.node, node) < cheb(best.node, node))) best = o
      return best ? kept.get(best) === true : false
    }
    let mineCount = 0
    for (const p of result.placements) {
      const keep = p.sid === 'random-squad' ? guardOwnerKept(p.node) : kept.get(p) === true
      if (!keep || !tryPlaceAt(p.sid, p.node, sizeX, sizeZ, catalogById, state)) continue
      additions.push({ ...p, tempId: state.nextTempId++ })
      if (p.sid !== 'random-squad') guardedByTreasure.add(p.node)
      mineCount++
    }
    for (const s of result.concreteSquads) {
      if (!guardOwnerKept(s.node)) continue
      state.usedAnchors.add(s.node)
      squads.push({ ...s, tempId: state.nextTempId++ })
      mineCount++
    }
    added.mines = mineCount
  }

  if (layers.roads) {
    await progress('roads', 36)
    const existingRoads = new Map<number, number>()
    ctx.roadsMap.forEach((r, node) => { if (r !== 0) existingRoads.set(node, r) })
    const toPoint = (o: (typeof ctx.placedObjects)[number]) => ({ sid: o.sid, node: o.node, rotation: o.rotation })
    // Spawner placeholders (random-squad, random-item, ...) have no solid cells, so a road would run over them: their tiles count as blocked too.
    const newRoads = layRoads({
      blocked: roadBlocked(),
      sizeX, sizeZ, rng, catalogById, existingRoads, spurChance: layers.roads.spurChance, stubs: area ? findStubs(roadNodes, area.mask, sizeX, sizeZ) : undefined, stubGoals: area ? new Set([...roadNodes].filter((n) => area.mask[n] === 1)) : undefined,
      cities: ctx.placedObjects.filter((o) => o.type === 0 && (o.sid === 'city-spawner' || o.isCity)).map(toPoint),
      spurPoints: [
        ...ctx.placedObjects.filter((o) => o.type === 0 && (o.sid.startsWith('mine_') || o.sid.startsWith('barracks_'))).map(toPoint),
        ...additions.filter((p) => p.sid.startsWith('mine_')).map((p) => ({ sid: p.sid, node: p.node, rotation: p.rotation })),
      ],
    })
    for (const [node, roadId] of newRoads) {
      roadChanges.push({ node, roadId })
      roadNodes.add(node)
      walkable.add(node)
      excluded.add(node)
      state.blocked.add(node)
    }
    added.roads += newRoads.size
  }

  // The gates are decided before the treasure and decoration layers run, so they keep off the corridors; the walls themselves come after them.
  if (layers.borders) await progress('borders', 44)
  let borderSetup: { zoneIdByNode: number[]; zoneBiome: Map<number, BiomeId>; plan: BorderGatePlan } | undefined
  if (layers.borders) {
    // The zones the terrain layer just laid out, else the zones the map already has (a generated map's areas).
    let zoneIdByNode = terrainZoneIds
    if (layers.definedZones) {
      // The player areas the user painted (0 = no area): ground outside every area counts as one more zone, so each area gets a wall toward it.
      if (!ctx.customAreasPainting.some((id) => id !== 0)) throw new Error('The map has no player areas to put borders around')
      zoneIdByNode = Array.from({ length: tileCount }, (_, node) => ctx.customAreasPainting[node] ?? 0)
    }
    if (!zoneIdByNode && ctx.zoneAreas.length > 1) {
      const ids = new Array<number>(tileCount).fill(-1)
      for (const area of ctx.zoneAreas) for (const node of area.nodes) if (node >= 0 && node < tileCount) ids[node] = area.id
      if (ids.filter((id) => id !== -1).length >= tileCount / 2) zoneIdByNode = ids
    }
    if (!zoneIdByNode) throw new Error('The map has no zones to put borders between')
    const biomeVotes = new Map<number, Map<number, number>>()
    zoneIdByNode.forEach((zoneId, node) => {
      const votes = biomeVotes.get(zoneId) ?? new Map<number, number>()
      votes.set(tiles[node], (votes.get(tiles[node]) ?? 0) + 1)
      biomeVotes.set(zoneId, votes)
    })
    const zoneBiome = new Map<number, BiomeId>([...biomeVotes].map(([zoneId, votes]) => [zoneId, [...votes].sort((a, b) => b[1] - a[1])[0][0] as BiomeId]))
    const plan = planBorderGates({ sizeX, sizeZ, zoneIdByNode, state, roadNodes })
    for (const node of plan.corridors) excluded.add(node)
    // The anchor test of `excluded` alone lets a large object standing next to a gate cover it with its footprint; reserved tiles refuse solid cells too.
    state.terrainReserved = new Set([...(state.terrainReserved ?? []), ...plan.corridors])
    borderSetup = { zoneIdByNode, zoneBiome, plan }
  }

  // Free ground inside the area now (after the lakes), which sets how big a mountain may be and how much of it ranges may cover.
  let areaFree = 0
  if (area) for (let n = 0; n < tileCount; n++) if (area.mask[n] === 1 && !excluded.has(n) && !state.blocked.has(n)) areaFree++
  const pieceLimit = area ? mountainPieceLimit(areaFree) : 3
  if (layers.regions && layers.regions.hints.length === tileCount) {
    await progress('regions', 48)
    added.regions = fillRegions({
      maxPiece: pieceLimit, mountainTarget: layers.regions.mountainTarget ?? 0, forestTarget: layers.regions.forestTarget ?? 0, mountainTileCap: area ? Math.floor(areaFree * MOUNTAIN_COVER_CAP) : Infinity,
      hints: layers.regions.hints, forestDensity: layers.regions.forestDensity, sizeX, sizeZ, catalog, catalogById, state, tiles, excluded,
      keepClear: [...keyNodes, ...startNodes], corridors: borderSetup?.plan.corridors ?? new Set<number>(), additions, rng,
    })
  }

  if (layers.treasures) {
    await progress('treasures', 52)
    const landByZone = new Map<number, number[]>()
    for (const [zoneId, tiles] of awayFromStarts) landByZone.set(zoneId, tiles.filter((n) => !excluded.has(n)))
    const populatorOptions = {
      sizeX, sizeZ, zones: placerZones, tilesByZone: landByZone, zoneBiome: terrain.zoneBiome, catalogById, objectLogicsById: buildObjectLogicsIndex(catalog), state, rng,
      treasureDensity: layers.treasures.density, catalog, contentCountLimits: [{ sid: 'university', maxCount: area ? Math.max(0, 1 - ctx.placedObjects.filter((o) => o.type === 0 && o.sid === 'university').length) : 1 }, { sid: 'pandora_box', maxCount: 0 }], richness: resolveRichness(layers.settings.richness, EMPTY_TUNING),
      difficulty, guardTuning: EMPTY_TUNING.guards, zoneAnchorNode: terrain.zoneAnchorNode,
    }
    const artifactSids = new Set(collectArtifactSids(catalog))
    const copyState = (): PlacementState => ({ ...state, blocked: new Set(state.blocked), usedAnchors: new Set(state.usedAnchors), guardTileByNode: new Map(state.guardTileByNode), reservedGuardTiles: new Set(state.reservedGuardTiles) })
    // The unticked kinds are thrown away, so with only some kinds ticked the amount is raised by the share of the loop that is kept: ticking just
    // artifacts still gives about as many artifacts as the amount slider promises, not the artifact slice of the mixed total.
    let passDensity = layers.treasures.density
    if (layers.treasures.types.size < TREASURE_TYPES.length) {
      const probe = createZonePopulator({ ...populatorOptions, state: copyState() }).populateTreasure().placements.filter((p) => p.sid !== 'random-squad' && p.sid !== 'pandora_box')
      const kept = probe.filter((p) => layers.treasures?.types.has(treasureTypeOf(p.sid, artifactSids))).length
      passDensity *= Math.min(MAX_KIND_COMPENSATION, probe.length / Math.max(1, kept))
    }
    // Run on a scratch copy, keep the chosen kinds with the guards that stand beside them, and book only those into the real state.
    const result = createZonePopulator({ ...populatorOptions, treasureDensity: passDensity, state: copyState() }).populateTreasure()
    const objects = result.placements.filter((p) => p.sid !== 'random-squad')
    const near = (a: number, b: number): number => Math.max(Math.abs((a % sizeX) - (b % sizeX)), Math.abs(Math.floor(a / sizeX) - Math.floor(b / sizeX)))
    const wanted = layers.treasures.types
    // One decision per object (chosen kind; scroll boxes also only SCROLL_BOX_KEEP of the time; Pandora's boxes never), so its guard can follow it.
    const kindKeep = (sid: string): number => {
      const kd = layers.treasures?.kindDensity
      if (!kd) return 1
      return Math.min(1, (treasureTypeOf(sid, artifactSids) === 'artifacts' ? kd.artifacts : kd.resources) / Math.max(1e-6, passDensity))
    }
    const keepObject = new Map<ZonePlacement, boolean>(objects.map((o) => [o, o.sid !== 'pandora_box' && wanted.has(treasureTypeOf(o.sid, artifactSids)) && (!SCROLL_BOX_SIDS.has(o.sid) || rng() < SCROLL_BOX_KEEP) && (kindKeep(o.sid) >= 1 || rng() < kindKeep(o.sid))]))
    for (const o of objects) if (keepObject.get(o) && treasureTypeOf(o.sid, artifactSids) === 'resources' && rng() >= RESOURCE_GUARD_SHARE) unguardedResourceNodes.add(o.node)
    /** Whether the treasure object nearest to a guard is kept and may keep its guard (undefined: no treasure object close by). */
    const guardedObjectWanted = (node: number): boolean | undefined => {
      let best: ZonePlacement | undefined
      for (const o of objects) if (near(o.node, node) <= GUARD_TIE_RADIUS && (!best || near(o.node, node) < near(best.node, node))) best = o
      return best ? keepObject.get(best) === true && !unguardedResourceNodes.has(best.node) : undefined
    }
    let treasureCount = 0
    for (const p of result.placements) {
      const keep = p.sid === 'random-squad' ? guardedObjectWanted(p.node) ?? true : keepObject.get(p) === true
      if (!keep || !tryPlaceAt(p.sid, p.node, sizeX, sizeZ, catalogById, state)) continue
      const placed = { ...p, tempId: state.nextTempId++ }
      additions.push(placed)
      if (p.sid !== 'random-squad') newTreasure.push(placed)
      treasureCount++
    }
    for (const s of result.concreteSquads) {
      if (guardedObjectWanted(s.node) === false) continue
      state.usedAnchors.add(s.node)
      squads.push({ ...s, tempId: state.nextTempId++ })
      treasureCount++
    }
    added.treasures = treasureCount
  }

  if (layers.rivers) {
    await progress('rivers', 62)
    wallNodes.clear()
    for (let node = 0; node < tileCount; node++) if (isElevationWallTile(node, sizeX, sizeZ, levels, climbs)) wallNodes.add(node)
    const river = carveRiversOnMap({
      sizeX, sizeZ, rng, catalog, catalogById, state, tileBiome: tiles, levels, climbs, waterNodes, wallNodes, roadNodes, riverNodes, count: layers.rivers.count,
    })
    riverChanges = [...(continuedRivers?.changes ?? []), ...river.changes]
    additions.push(...river.placements)
    for (const node of riverNodes) { walkable.add(node); excluded.add(node); state.blocked.add(node) }
    added.rivers = river.tiles + (continuedRivers?.tiles ?? 0)
  }

  // Bridges where this run made a road cross a straight river (or a river a road), by the rule the full generator uses. Crossings that were already on the
  // map are left alone, and so is every tile outside the area.
  if (roadChanges.length > 0 || riverChanges.length > 0) {
    const roadIdByNode = new Map<number, number>()
    ctx.roadsMap.forEach((r, node) => { if (r !== 0) roadIdByNode.set(node, r) })
    for (const c of roadChanges) if (inArea(c.node)) roadIdByNode.set(c.node, c.roadId)
    const riverShapeByNode = new Map<number, number>()
    for (const [node, r] of ctx.riverNodes) if (!r.isWaterfall) riverShapeByNode.set(node, r.s)
    for (const c of riverChanges) if (!c.isWaterfall) riverShapeByNode.set(c.node, c.s)
    const fresh = new Set<number>([...roadChanges.map((c) => c.node), ...riverChanges.map((c) => c.node)])
    const bridges = placeRoadBridges({ sizeX, sizeZ, roadNodes: new Set(roadIdByNode.keys()), roadIdByNode, riverShapeByNode, waterNodes, catalogById, state })
    const kept = bridges.filter((b) => fresh.has(b.node) && inArea(b.node))
    additions.push(...kept)
  }

  /** `sid@node` of every wall object this run placed, to tell them from the user's objects once the map is written. */
  const wallKeys = new Set<string>()
  const gateGuardTemplates: { node: number; overrides: NonNullable<ZonePlacement['randomSquadOverrides']> }[] = []
  if (borderSetup) {
    const { zoneIdByNode, zoneBiome, plan } = borderSetup
    const walls = wallZoneBorders({ sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects: catalog.mapObjects, catalogById, state, rng, openNodes: excluded, plan })
    additions.push(...walls)
    for (const w of walls) wallKeys.add(`${w.sid}@${w.node}`)
    added.borders = walls.length
    // A gate is a chokepoint on the way to everything past it: it gets a guard that is never easy, whatever its distance from a start.
    // An object already standing on the crossing's first tile (a walkable decoration) pushes the guard to the next tile of the gate.
    for (const candidates of plan.gates) {
      const node = candidates.find((c) => !state.usedAnchors.has(c))
      if (node === undefined) continue
      const label = distanceToStart(node) >= LETHAL_GATE_DISTANCE ? 'Lethal' : 'Impossible'
      const range = pickSquadRange([label], RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS, rng)
      const requestedValue = Math.min(GATE_GUARD_MAX_VALUE, Math.round(randomInRange(range.min, range.max, rng) * GATE_GUARD_SCALE * (baseDifficulty?.borderGuardMultiplier ?? 1)))
      const overrides = { requestedValue, fraction: sampleFraction(tiles[node] as BiomeId, 0.7, rng), weeklyIncrementBonus: baseDifficulty?.zoneGuardWeeklyIncrement }
      state.usedAnchors.add(node)
      additions.push({ tempId: state.nextTempId++, sid: 'random-squad', node, randomSquadOverrides: overrides })
      gateGuardTemplates.push({ node, overrides })
      added.borders++
    }
  }

  // Beautify, first half: the ground and the things that must come before the scenery (the same order the full generator uses).
  const bf = layers.beautify
  /** Tiles under or right beside anything already standing, a road, a river or water: their ground and their surroundings are left as they are. */
  const frozen = new Set<number>()
  if (bf && area) {
    for (const o of ctx.placedObjects) {
      if (o.type !== 0) continue
      const cells = computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation).filter((c) => c.value !== 0)
      for (const c of cells.length > 0 ? cells : [{ x: o.x, z: o.z }]) {
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          const x = c.x + dx
          const z = c.z + dz
          if (x >= 0 && x < sizeX && z >= 0 && z < sizeZ) frozen.add(z * sizeX + x)
        }
      }
    }
    for (const node of [...roadNodes, ...riverNodes, ...waterNodes]) frozen.add(node)
  }
  if (bf && area && bf.smoothGround) {
    await progress('beautifyGround', 60)
    const zoneIdByNode = terrain.zoneIdByNode
    const beautifyTerrain = new Map<number, number>()
    const setBiome = (node: number, biome: number): void => {
      if (!inArea(node) || frozen.has(node) || tiles[node] === biome) return
      beautifyTerrain.set(node, biome)
      tiles[node] = biome
    }
    // Organic seams where two biomes meet (the blend only touches the band around a border, and only tiles that still carry their region's biome).
    const flat = tiles.slice()
    const blended = blendZoneBordersWFC({ sizeX, sizeZ, zoneIdByNode, zoneBiome: terrain.zoneBiome, rng })
    for (let node = 0; node < tileCount; node++) if (blended[node] !== flat[node]) setBiome(node, blended[node])
    // Small related-biome patches inside the regions; only the area's tiles are candidates, so the count follows the area, not the map.
    const inAreaZones = Array.from(zoneIdByNode, (zone, node) => (inArea(node) ? zone : -1))
    const patched = scatterBiomePatches(tiles, inAreaZones, terrain.zoneBiome, sizeX, sizeZ, startNodes, rng)
    for (let node = 0; node < tileCount; node++) if (patched[node] !== tiles[node]) setBiome(node, patched[node])
    // Sand beaches along the water bodies, with the dry grass the generator puts on them. Objects that belong to one biome keep the ground they stand on.
    const taggedObjectBiome = new Map<number, number>()
    for (const o of ctx.placedObjects) {
      const biome = o.type === 0 ? sidBiome(o.sid, catalogById) : null
      if (biome === null) continue
      for (const c of computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation)) if (c.x >= 0 && c.x < sizeX && c.z >= 0 && c.z < sizeZ) taggedObjectBiome.set(c.z * sizeX + c.x, biome)
    }
    const beaches = scatterBeaches({ sizeX, sizeZ, waterNodes, zoneIdByNode, zoneBiome: terrain.zoneBiome, tileBiome: tiles, taggedObjectBiome, catalogById, state, rng })
    for (const change of beaches.terrainChanges) setBiome(change.node, change.biomeId)
    additions.push(...beaches.placements.filter((p) => inArea(p.node)))
    for (const [node, biomeId] of beautifyTerrain) terrainChanges.push({ node, biomeId })
    added.terrain = terrainChanges.length
  }
  if (bf && area && bf.mineSurround) {
    const mines = ctx.placedObjects.filter((o) => o.type === 0 && o.sid.startsWith('mine_') && inArea(o.node)).map((o) => ({ sid: o.sid, node: o.node }))
    const surround = scatterMineSurroundings({ sizeX, sizeZ, mines, zoneBiome: terrain.zoneBiome, zoneIdByNode: terrain.zoneIdByNode, catalogById, mapObjects: catalog.mapObjects, state, rng })
    additions.push(...surround)
    added.decorations += surround.length
  }
  if (bf && area && bf.bridges) {
    const shapes = new Map<number, number>()
    for (const [node, r] of ctx.riverNodes) if (!r.isWaterfall) shapes.set(node, r.s)
    const touched: number[] = []
    for (let node = 0; node < tileCount; node++) if (area.mask[node]) touched.push(node)
    const plan = planBridges({ sizeX, sizeZ, roadIds: ctx.roadsMap, riverShapes: shapes, waterMap: water, placedObjects: ctx.placedObjects, catalogById, touched })
    for (const b of plan.add) if (inArea(b.node)) additions.push({ tempId: state.nextTempId++, sid: b.sid, node: b.node, rotation: b.rotation })
    for (const r of plan.remove) {
      const old = ctx.placedObjects.find((o) => o.type === 0 && o.id === r.entityId)
      if (old && inArea(old.node)) bridgeRemovals.push(r.entityId)
    }
    added.decorations += plan.add.filter((b) => inArea(b.node)).length
  }

  if (layers.decorations) await progress('decorations', 72)
  const deco = layers.decorations
  const sceneryTypes = deco ? DECORATION_TYPES.filter((type) => deco.types.has(type) && type !== 'animals' && type !== 'fx') : []
  // Trees and mountains fence in the map edge, by the random map generator's own pass (zone-edge-frame.ts: the game's maps block about 90 % of the outer row,
  // thinning over four rows). Before the scenery, so the edge tiles are taken first; inside a selected area only the part of the frame that lies in it.
  if (deco && (deco.types.has('trees') || deco.types.has('mountains'))) {
    const frame = scatterKeeping(state, (scratch) => scatterEdgeFrame({
      sizeX, sizeZ, zoneIdByNode: terrain.zoneIdByNode, zoneBiome: terrain.zoneBiome, catalogById,
      mapObjects: pieceLimit < 3 ? catalog.mapObjects.filter((o) => !(o.id.startsWith('mountain_') && Math.max(o.sizeX ?? 1, o.sizeZ ?? 1) > pieceLimit)) : catalog.mapObjects,
      state: scratch, waterNodes, walkableNodes: new Set([...roadNodes, ...riverNodes]), rng, strength: DEFAULT_EDGE_FRAME, rmgEnvironmentAssets: catalog.rmgEnvironmentAssets,
      allowed: area ? inArea : undefined,
    }), (p) => deco.types.has(decorationTypeOf(p.sid, catalogById) as DecorationType), sizeX, sizeZ, catalogById)
    additions.push(...frame)
    added.decorations += frame.length
  }
  if (deco && sceneryTypes.length > 0) {
    const scenery = scatterKeeping(state, (scratch) => scatterZoneObstacles({
      sizeX, sizeZ, zones: terrain.zones, centers: terrain.centers, tilesByZone: terrain.tilesByZone, zoneBiome: terrain.zoneBiome, catalogById,
      mapObjects: pieceLimit < 3 ? catalog.mapObjects.filter((o) => !(o.id.startsWith('mountain_') && Math.max(o.sizeX ?? 1, o.sizeZ ?? 1) > pieceLimit)) : catalog.mapObjects, excludedNodes: excluded, state: scratch, rng, density: deco.density,
      crossBiomeChance: 1 - deco.biomePurity, allowHighContrastBiomes: deco.allowHighContrastBiomes, ownBiomeOnly: deco.biomePurity >= 1,
      levelsMap: levels, climbsMap: climbs, rmgEnvironmentAssets: catalog.rmgEnvironmentAssets, walkableNodes: walkable,
    }), (p) => deco.types.has(decorationTypeOf(p.sid, catalogById) as DecorationType), sizeX, sizeZ, catalogById)
    additions.push(...scenery)
    added.decorations += scenery.length
  }
  // Water mountains stand in the water, mostly beside land, so they follow the Mountains type. The tiles under existing objects and the lines are kept free.
  if (deco?.types.has('mountains') && waterNodes.size > 0) {
    // Objects only: the elevation-wall rule would block every shore tile, and that rule is about walking.
    const flat = new Array(water.length).fill(0)
    const covered = buildBlockedTileSet({ sizeX, sizeZ, placedObjects: ctx.placedObjects, levelsMap: flat, climbsMap: flat, waterMap: flat }, catalog)
    for (const node of [...roadNodes, ...riverNodes]) covered.add(node)
    for (const p of additions) covered.add(p.node)
    const mountains = scatterWaterMountains({ sizeX, sizeZ, catalog, waterNodes, occupied: covered, allowed: inArea, rng, density: deco.density > 0 ? 1 : 0, nextTempId: () => state.nextTempId++ })
    additions.push(...mountains)
    added.decorations += mountains.length
  }
  // The foot of the mountains, last of the scenery: it sees the mountains the scenery and the frame have just added, and tops up what is still bare.
  if (bf && area && bf.mountainRim) {
    const mountainTiles = new Set<number>()
    const occupied = new Set<number>()
    const solidAnchors = new Set<number>()
    const note = (sid: string, x: number, z: number, rotation: number | undefined): void => {
      const solid = computeFootprintTiles(catalogById.get(sid), x, z, rotation).filter((c) => c.value !== 0 && c.x >= 0 && c.x < sizeX && c.z >= 0 && c.z < sizeZ)
      for (const c of solid) { occupied.add(c.z * sizeX + c.x); if (sid.startsWith('mountain_') && c.value === 1) mountainTiles.add(c.z * sizeX + c.x) }
      if (solid.length > 0) solidAnchors.add(z * sizeX + x)
    }
    for (const o of ctx.placedObjects) if (o.type === 0) note(o.sid, o.x, o.z, o.rotation)
    for (const a of additions) note(a.sid, a.node % sizeX, Math.floor(a.node / sizeX), a.rotation)
    // Anchors of environment objects with no solid cell (grass, flowers, ground stones): a rim object may share their tile.
    const walkableAnchors = new Set<number>()
    for (const o of ctx.placedObjects) if (o.type === 0 && catalogById.get(o.sid)?.category === 'environments' && !solidAnchors.has(o.node)) walkableAnchors.add(o.node)
    for (const p of additions) if (catalogById.get(p.sid)?.category === 'environments' && !solidAnchors.has(p.node)) walkableAnchors.add(p.node)
    const rim = scatterMountainRim({ sizeX, sizeZ, mountainTiles, occupied, walkableAnchors, catalogById, mapObjects: catalog.mapObjects, state, allowed: (n) => inArea(n) && !excluded.has(n), isWater: (n) => waterNodes.has(n), rng })
    additions.push(...rim)
    added.decorations += rim.length
  }
  if (deco && (deco.types.has('animals') || deco.types.has('fx'))) {
    const fauna = scatterKeeping(state, (scratch) => scatterZoneFauna({
      sizeX, sizeZ, zones: terrain.zones, tilesByZone: terrain.tilesByZone, zoneBiome: terrain.zoneBiome, waterNodes, catalogById,
      mapObjects: catalog.mapObjects, excludedNodes: new Set([...roadNodes, ...riverNodes, ...(borderSetup?.plan.corridors ?? [])]), state: scratch, rng,
    }), (p) => deco.types.has(decorationTypeOf(p.sid, catalogById) as DecorationType), sizeX, sizeZ, catalogById)
    additions.push(...fauna)
    added.fauna = fauna.length
  }

  // Beautify, second half: what grows along the water, after the scenery has taken its tiles (the generator's order).
  if (bf && area && (bf.riverBanks || bf.shorePlants)) {
    // Water tiles that hold an object, a road or a river already (and every one outside the area): weed and reeds stay off them.
    const waterTaken = new Set<number>([...roadNodes, ...riverNodes])
    for (const node of waterNodes) if (!inArea(node)) waterTaken.add(node)
    for (const p of [...ctx.placedObjects.filter((o) => o.type === 0).map((o) => ({ sid: o.sid, node: o.node, rotation: o.rotation })), ...additions]) {
      for (const cell of computeFootprintTiles(catalogById.get(p.sid), p.node % sizeX, Math.floor(p.node / sizeX), p.rotation)) {
        if (cell.value !== 0 && cell.x >= 0 && cell.x < sizeX && cell.z >= 0 && cell.z < sizeZ) waterTaken.add(cell.z * sizeX + cell.x)
      }
    }
    await progress('beautifyWater', 80)
    if (bf.riverBanks && riverNodes.size > 0) {
      const touchesWater = (node: number): boolean => [node - 1, node + 1, node - sizeX, node + sizeX].some((m) => waterNodes.has(m))
      const banks = scatterRiverBanks({
        sizeX, sizeZ, riverNodes, excludedNodes: new Set([...roadNodes, ...waterNodes]), zoneIdByNode: terrain.zoneIdByNode, zoneBiome: terrain.zoneBiome, catalogById, state, rng,
        density: DEFAULT_RIVER_BANK_DENSITY, mouthNodes: [...riverNodes].filter(touchesWater), waterNodes, waterTaken,
      }).filter((p) => inArea(p.node))
      additions.push(...banks)
      added.decorations += banks.length
    }
    if (bf.shorePlants && waterNodes.size > 0) {
      const plants = scatterCoastMarsh({
        sizeX, sizeZ, waterNodes, excludedNodes: new Set([...roadNodes, ...riverNodes]), zoneIdByNode: terrain.zoneIdByNode, zoneBiome: terrain.zoneBiome, catalogById, taken: waterTaken,
        nextTempId: () => state.nextTempId++, rng,
      }).filter((p) => inArea(p.node))
      additions.push(...plants)
      added.decorations += plants.length
    }
  }

  let newInteractables: ZonePlacement[] = []
  const inter = layers.interactables
  if (inter) {
    await progress('interactables', 82)
    // Never Pandora's boxes, like the full generator (its reward is too strong); the interactables list does not exclude them.
    newInteractables = scatterZoneInteractables({
      sizeX, sizeZ, zones: placerZones, tilesByZone: awayFromStarts, catalogById, excludedNodes: excluded, state, rng, riverNodes,
      density: inter.density, disabledInteractableSids: new Set([...inter.disabledSids, 'pandora_box']), rarity: buildInteractableRarity(catalog),
    })
    additions.push(...newInteractables)
    added.interactables = newInteractables.length
  }

  const enc = layers.encounters
  if (enc) {
    await progress('encounters', 88)
    const guardPositions = ctx.placedObjects.filter((o) => o.type === 2 || (o.type === 0 && o.sid === 'random-squad')).map((o) => o.node)
    const isGuarded = (node: number): boolean => guardPositions.some((g) => Math.max(Math.abs((g % sizeX) - (node % sizeX)), Math.abs(Math.floor(g / sizeX) - Math.floor(node / sizeX))) <= GUARDED_RADIUS)
    const artifactSids = new Set(collectArtifactSids(catalog))
    const existing: ZonePlacement[] = []
    const decided = new Set<number>([...guardedByTreasure, ...unguardedResourceNodes])
    // A new treasure object counts as guarded only when a guard really stands beside it: the populator also decides "no guard" for some, and those get the roll below.
    const guardNodesNow = [...additions.filter((p) => p.sid === 'random-squad'), ...squads].map((g) => g.node)
    const cheb = (a: number, b: number): number => Math.max(Math.abs((a % sizeX) - (b % sizeX)), Math.abs(Math.floor(a / sizeX) - Math.floor(b / sizeX)))
    for (const o of newTreasure) if (guardNodesNow.some((g) => cheb(g, o.node) <= GUARDED_RADIUS)) decided.add(o.node)
    for (const o of ctx.placedObjects) {
      if (o.type !== 0 || !isGuardCandidate(o.sid, artifactSids)) continue
      if (!enc.guardExisting || isGuarded(o.node)) { decided.add(o.node); continue }
      existing.push({ tempId: state.nextTempId++, sid: o.sid, node: o.node })
    }
    const result = scatterProximityGuards({
      sizeX, sizeZ, placements: existing, depthOfNode: (node) => Math.floor(distanceToStart(node) / GUARD_DEPTH_STEP), zoneIdByNode: terrain.zoneIdByNode, zoneBiome: terrain.zoneBiome, zoneDistances: terrain.zoneDistances,
      playerZoneIds: terrain.zones.filter((z) => z.kind === 'player').map((z) => z.id), catalogById, catalog, objectVariety: 0.4,
      squadDensity: enc.density, state, rng, difficulty, guardTuning: EMPTY_TUNING.guards, decidedNodes: decided, laterPlacements: newInteractables,
    })
    additions.push(...result.guardPlacements)
    squads.push(...result.concreteSquads)
    added.encounters = result.guardPlacements.length + result.concreteSquads.length
    if (enc.density > 0 && newTreasure.length > 0) {
      const treasureGuards = scatterProximityGuards({
        sizeX, sizeZ, placements: newTreasure, depthOfNode: (node) => Math.floor(distanceToStart(node) / GUARD_DEPTH_STEP), zoneIdByNode: terrain.zoneIdByNode, zoneBiome: terrain.zoneBiome, zoneDistances: terrain.zoneDistances,
        playerZoneIds: [], catalogById, catalog, objectVariety: 0.4,
        squadDensity: TREASURE_GUARD_CHANCE, state, rng, difficulty, guardTuning: EMPTY_TUNING.guards, decidedNodes: decided,
      })
      additions.push(...treasureGuards.guardPlacements)
      squads.push(...treasureGuards.concreteSquads)
      added.encounters += treasureGuards.guardPlacements.length + treasureGuards.concreteSquads.length
    }
  }

  // Pickups, items and guards with no scenery beside them get a little (zone-companions.ts), like the full generator. Only what this run
  // placed, and only when the scenery layer is on, with its type choices respected.
  if (deco && deco.density > 0) {
    const artifactSidSet = new Set(collectArtifactSids(catalog))
    const lone: CompanionAnchor[] = [
      ...newTreasure.filter((p) => { const c = guardCategoryOf(p.sid, artifactSidSet); return c === 'resource' || c === 'artifact' }).map((p) => ({ sid: p.sid, node: p.node })),
      ...additions.filter((p) => p.sid === 'random-squad').map((p) => ({ sid: p.sid, node: p.node, single: true })),
      ...squads.map((q) => ({ sid: q.sid, node: q.node, single: true })),
    ].filter((anchor) => inArea(anchor.node))
    const company = scatterCompanions({
      sizeX, sizeZ, zoneIdByNode: terrain.zoneIdByNode, zoneBiome: terrain.zoneBiome, catalog, catalogById, state, rng, anchors: lone,
      excludedNodes: new Set([...excluded, ...roadNodes, ...riverNodes, ...waterNodes]),
      decorationNodes: sceneryAnchorNodes([...ctx.placedObjects.filter((o) => o.type === 0), ...additions], catalogById),
      allow: (sid) => deco.types.has(decorationTypeOf(sid, catalogById) as DecorationType),
    })
    additions.push(...company)
    added.decorations += company.length
  }

  await progress('generating', 94)
  if (layers.dryRun) return { container, added, warnings: [], dryPlaced: additions.filter((p) => inArea(p.node)).map((p) => ({ node: p.node, sid: p.sid, type: 0, x: p.node % sizeX, z: Math.floor(p.node / sizeX) })) }
  // Commit onto a copy of the container: tile layers first, then objects, then the concrete squads (their own entity type).
  let block1 = container.chunks[0]
  let block2 = container.chunks[1]
  if (terrainChanges.length > 0) block2 = paintTerrainTiles(block2, terrainChanges)
  const within = <T extends { node: number }>(list: T[]): T[] => (area ? list.filter((c) => inArea(c.node)) : list)
  if (waterChanges.length > 0) block2 = paintWaterTiles(block2, within(waterChanges))
  if (levelChanges.length > 0) block2 = paintLevelTiles(block2, within(levelChanges))
  if (climbChanges.length > 0) block2 = paintClimbTiles(block2, within(climbChanges))
  if (roadChanges.length > 0) block2 = paintRoadTiles(block2, within(roadChanges))
  if (riverChanges.length > 0) block2 = paintRiverTiles(block2, riverChanges)
  // The area is a hard limit: whatever a layer put outside it (a guard beside an object at the edge, a wide footprint) is dropped here.
  const keptAdditions = area ? additions.filter((p) => placementAllowed(p.sid, p.node, p.rotation, area, sizeX, sizeZ, catalog)) : additions
  if (area) squads.splice(0, squads.length, ...squads.filter((q) => inArea(q.node)))
  for (const id of bridgeRemovals) ({ block1Chunk: block1, block2Chunk: block2 } = deleteObjectInstance(block1, block2, 0, id))
  block2 = addObjectInstances(block2, keptAdditions.map((p) => ({
    sid: p.sid, node: p.node, rotation: p.rotation, randomSquadOverrides: p.randomSquadOverrides, randomItemOverrides: p.randomItemOverrides,
    randomCityOverrides: p.randomCityOverrides, randomHireOverrides: p.randomHireOverrides,
  }))).block2Chunk
  for (const squad of squads) {
    const r = addObjectInstance(block1, block2, 2, squad.sid, squad.node)
    block1 = r.block1Chunk
    block2 = r.block2Chunk
  }
  const chunks = [...container.chunks]
  chunks[0] = block1
  chunks[1] = block2
  const committed: MapContainer = { ...container, chunks }

  // The same placement auto-fix the full generator ends with (bounds, entrances, reachability, overlaps), but it may only move or remove what was just
  // generated: the user's own objects stay where they are.
  const before = new Set(ctx.placedObjects.map((o) => o.key))
  const fresh = new Set(extractMapContext(containerToRawBlocks(committed)).placedObjects.map((o) => o.key).filter((key) => !before.has(key)))
  const knownIssues = new Set(findMapValidationIssues(ctx, catalog).map((issue) => i18n.t('validate.map.unresolved', { issue: describeMapValidationIssue(issue) })))
  const fixedResult = runPlacementAutoFix(committed, catalog, { mayChange: (type, id) => fresh.has(`${type}:${id}`), fixElevation: !!layers.elevation && !area, ...(layers.beautify ? { mayDeleteForEntrance: (type: number, id: number) => fresh.has(`${type}:${id}`) } : {}) })
  // Last word on the borders, after the auto-fix (which may delete a wall to reach a stranded pickup): walk the finished map like a hero and close every way
  // between two zones that is still open (a gap the user left, a crossing a later layer widened) with a wall plug, or with a gate-strength guard where
  // nothing can be built. Nothing runs after it, so what it closes stays closed.
  let finalContainer = fixedResult.fixed
  // The auto-fix moves a new object to the nearest spot that works, which can be outside the area: those are taken out again.
  if (area) {
    const fixedCtx = extractMapContext(containerToRawBlocks(finalContainer))
    const stray = fixedCtx.placedObjects.filter((o) => fresh.has(o.key) && (o.type === 2 ? !inArea(o.node) : !placementAllowed(o.sid, o.node, o.rotation, area, sizeX, sizeZ, catalog)))
    if (stray.length > 0) {
      let b1 = finalContainer.chunks[0]
      let b2 = finalContainer.chunks[1]
      for (const o of stray) ({ block1Chunk: b1, block2Chunk: b2 } = deleteObjectInstance(b1, b2, o.type as 0 | 2, o.id))
      finalContainer = { ...finalContainer, chunks: [b1, b2, ...finalContainer.chunks.slice(2)] }
    }
  }
  const carved = new Set<number>()
  if (borderSetup && gateGuardTemplates.length > 0) {
    // Every gate has to lead all the way through: where the border's own wall objects still shut its far end, take out the ones in the way.
    const { zoneIdByNode, plan } = borderSetup
    const before = extractMapContext(containerToRawBlocks(finalContainer))
    const isWall = (o: { type: number; sid: string; node: number }): boolean => o.type === 0 && wallKeys.has(`${o.sid}@${o.node}`)
    const wallsAt = new Map<number, number[]>()
    for (const o of before.placedObjects) {
      if (!isWall(o)) continue
      for (const cell of objectBlockedCells(o.sid, o.x, o.z, catalog, false, o.rotation)) {
        const node = cell.z * sizeX + cell.x
        if (cell.x < 0 || cell.x >= sizeX || cell.z < 0 || cell.z >= sizeZ) continue
        wallsAt.set(node, [...(wallsAt.get(node) ?? []), o.id])
      }
    }
    const guardTiles = new Set<number>(before.placedObjects.filter((o) => o.type === 2 || (o.type === 0 && o.sid === 'random-squad')).map((o) => o.node))
    const hard = buildBlockedTileSet({ ...before, placedObjects: before.placedObjects.filter((o) => !isWall(o)) }, catalog)
    const result = carveGates({ sizeX, sizeZ, zoneIdByNode, gates: plan.gates, guardNodes: guardTiles, blocked: buildBlockedTileSet(before, catalog), hard, wallsAt })
    if (result.removeIds.size > 0) {
      let block1 = finalContainer.chunks[0]
      let block2 = finalContainer.chunks[1]
      for (const id of result.removeIds) ({ block1Chunk: block1, block2Chunk: block2 } = deleteObjectInstance(block1, block2, 0, id))
      const chunks2 = [...finalContainer.chunks]
      chunks2[0] = block1
      chunks2[1] = block2
      finalContainer = { ...finalContainer, chunks: chunks2 }
      for (const node of result.opened) carved.add(node)
      added.borders = Math.max(0, added.borders - result.removeIds.size)
    }
  }
  if (borderSetup && gateGuardTemplates.length > 0) {
    const { zoneIdByNode, zoneBiome, plan } = borderSetup
    const finalCtx = extractMapContext(containerToRawBlocks(finalContainer))
    const guardNodes = new Set<number>(finalCtx.placedObjects.filter((o) => o.type === 2 || (o.type === 0 && o.sid === 'random-squad')).map((o) => o.node))
    // Only the objects that matter (mines, pickups, guards, ...) keep a plug off their tile; scenery may share it.
    const scenery = new Set(['environments', 'animals', 'fxs'])
    const importantNodes = new Set<number>(finalCtx.placedObjects.filter((o) => o.type === 2 || !scenery.has(catalogById.get(o.sid)?.category ?? '')).map((o) => o.node))
    const finalRoads = new Set<number>()
    finalCtx.roadsMap.forEach((r, node) => { if (r !== 0) finalRoads.add(node) })
    const leaks = closeBorderLeaks({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects: catalog.mapObjects, catalogById, blocked: buildBlockedTileSet(finalCtx, catalog), guardNodes, importantNodes,
      keepOpen: new Set([...finalRoads, ...finalCtx.riverNodes.keys(), ...plan.corridors, ...carved]), guardTemplates: gateGuardTemplates, state, rng,
    })
    const closing = [...leaks.plugs, ...leaks.guards]
    if (closing.length > 0) {
      const chunks2 = [...finalContainer.chunks]
      chunks2[1] = addObjectInstances(chunks2[1], closing.map((p) => ({ sid: p.sid, node: p.node, rotation: p.rotation, randomSquadOverrides: p.randomSquadOverrides }))).block2Chunk
      finalContainer = { ...finalContainer, chunks: chunks2 }
      added.borders += closing.length
    }
  }
  return { container: finalContainer, added, warnings: [...layerNotes, ...fixedResult.warnings.filter((w) => !knownIssues.has(w))] }
}

/** The biggest mountain a confined run (Fill area) may place, by the free tiles it has: a 3x3 from 100 (10 x 10), a 2x2 from 36 (6 x 6), else only 1x1. A piece is then at most about a tenth of the area;
 *  on the 21 shipped maps mountains cover a median of about 12 % of the land (4-28 %, one outlier at 42 %), which a few big pieces would exceed in a small area. */
export function mountainPieceLimit(freeTiles: number): 1 | 2 | 3 {
  return freeTiles >= 100 ? 3 : freeTiles >= 36 ? 2 : 1
}
/** Share of a confined run's free tiles that mountain ranges may take at most: about twice the typical 12 %, since a range continues one that stands at the edge. */
const MOUNTAIN_COVER_CAP = 0.25
/** Tiles in one range grown for a Fill area target. */
const MOUNTAIN_RANGE_MIN = 8
const MOUNTAIN_RANGE_MAX = 40

/** Tiles around a start, a mine or a dwelling that a region leaves free: the doorstep. */
const REGION_CLEAR_RADIUS = 5

/** Trees over forest-marked tiles and ranges over mountain-marked ones, placed through the placement state so they keep off gates, roads, rivers, water and what stands there.
 *  Measured on the sample picture: filled before the layers (no gate corridors known) it added 40-100 unreachable placements; run after the gates are planned it is meant not to. */
function fillRegions(o: {
  /** Largest mountain piece (1-3) and most tiles the ranges may take: a small selected area gets neither a big mountain nor a wall of them. */
  maxPiece: number; mountainTileCap: number; mountainTarget: number; forestTarget: number
  hints: Uint8Array; forestDensity: number; sizeX: number; sizeZ: number; catalog: GameCatalog; catalogById: Map<string, CatalogMapObject>; state: PlacementState; tiles: number[]
  excluded: ReadonlySet<number>; keepClear: number[]; corridors: ReadonlySet<number>; additions: ZonePlacement[]; rng: () => number
}): number {
  const { hints, sizeX, sizeZ, state, tiles, rng } = o
  const basePicker = createH3DecorationPicker(o.catalog)
  const picker = { ...basePicker, mountainSizes: (biome: BiomeId) => basePicker.mountainSizes(biome).filter((size) => size <= o.maxPiece) }
  const nearClear = (x: number, z: number): boolean => o.keepClear.some((k) => Math.abs((k % sizeX) - x) <= REGION_CLEAR_RADIUS && Math.abs(Math.floor(k / sizeX) - z) <= REGION_CLEAR_RADIUS)
  // One tile of margin around the gate corridors, so the approach to a gate stays open too.
  const nearCorridor = (node: number): boolean => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (o.corridors.has(node + dz * sizeX + dx)) return true
    return false
  }
  const forest: { x: number; z: number }[] = []
  const mountain: { x: number; z: number }[] = []
  for (let node = 0; node < hints.length; node++) {
    const hint = hints[node]
    if (hint === 0 || o.excluded.has(node) || state.blocked.has(node) || state.usedAnchors.has(node) || nearCorridor(node)) continue
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    if (nearClear(x, z)) continue
    const biome = tiles[node] as BiomeId
    if (hint === REGION_FOREST) { if (picker.hasTrees(biome) && rng() < o.forestDensity) forest.push({ x, z }) }
    else if (picker.mountainSizes(biome).length > 0) mountain.push({ x, z })
  }
  // Short of the target: ranges and forests grow from random open tiles (ones the placer would take), ragged like the real ones, a few tens of tiles each.
  const grow = (cells: { x: number; z: number }[], target: number, fits: (biome: BiomeId) => boolean, taken: ReadonlySet<number>): void => {
    if (cells.length >= target) return
    const marked = new Set(cells.map((c) => c.z * sizeX + c.x))
    const open: number[] = []
    for (let node = 0; node < tiles.length; node++) {
      if (hints[node] !== 0 || taken.has(node) || o.excluded.has(node) || state.blocked.has(node) || state.usedAnchors.has(node) || nearCorridor(node) || nearClear(node % sizeX, Math.floor(node / sizeX))) continue
      if (fits(tiles[node] as BiomeId)) open.push(node)
    }
    const isOpen = new Set(open)
    for (let tries = 0; marked.size < target && open.length > 0 && tries < 400; tries++) {
      const seed = open[Math.floor(rng() * open.length)]
      if (marked.has(seed)) continue
      const goal = Math.min(target - marked.size, MOUNTAIN_RANGE_MIN + Math.floor(rng() * (MOUNTAIN_RANGE_MAX - MOUNTAIN_RANGE_MIN + 1)))
      const range = [seed]
      marked.add(seed)
      for (let step = 0; range.length < goal && step < goal * 8; step++) {
        const from = range[Math.floor(rng() * range.length)]
        const [dx, dz] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rng() * 4)]
        const x = (from % sizeX) + dx
        const z = Math.floor(from / sizeX) + dz
        if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
        const n = z * sizeX + x
        if (!isOpen.has(n) || marked.has(n)) continue
        marked.add(n)
        range.push(n)
      }
    }
    cells.length = 0
    for (const n of marked) cells.push({ x: n % sizeX, z: Math.floor(n / sizeX) })
  }
  grow(mountain, o.mountainTarget, (biome) => picker.mountainSizes(biome).length > 0, new Set())
  // Forests take the ground the ranges did not.
  // Marked tiles are tree tiles one to one: on open ground nearly every marked tile gets a tree (a 10 % target gave 11 % trees on blank maps); busy ground gives less.
  grow(forest, o.forestTarget, (biome) => picker.hasTrees(biome), new Set(mountain.map((c) => c.z * sizeX + c.x)))
  // Over the cap, random tiles of the range are dropped (the hints already fade out with the distance from the mountains around, so this is a backstop).
  while (mountain.length > o.mountainTileCap) mountain.splice(Math.floor(rng() * mountain.length), 1)
  const biomeAt = (cell: { x: number; z: number }): BiomeId => tiles[cell.z * sizeX + cell.x] as BiomeId
  let placed = 0
  for (const p of [...pickTreeClusterVaried(forest, biomeAt, picker, rng), ...packMountainClusterVaried(mountain, biomeAt, picker, rng)]) {
    const node = p.anchor.z * sizeX + p.anchor.x
    if (!tryPlaceAt(p.sid, node, sizeX, sizeZ, o.catalogById, state)) continue
    o.additions.push({ tempId: state.nextTempId++, sid: p.sid, node, rotation: randomDecorRotation(rng) })
    placed++
  }
  return placed
}

/** One line for a zone issue (the painted-map step reports them as warnings, or as the reason it stopped). */
export function describeZoneIssue(issue: ZoneIssue): string {
  return i18n.t(`mapGrid.generateOnMap.painted.issue.${issue.code}` as never, { owner: issue.owner, value: issue.value, need: issue.need })
}
