// ─── Random Map Generator — Milestone 3 (issue #210) ────────────────────────
// Builds on Milestone 2's economy/roads/rivers/obstacles with the
// "practical parity items" split out from the original Milestone 3 (see
// issue #210, 2026-09-03 — Penrose tiling + Fruchterman-Reingold layout
// optimization moved to a new Milestone 4 instead):
//
// - Town/faction matching: a player zone's city-spawner gets a real,
//   zone-biome-matched faction (propCities.factionSid/isDefined:true) —
//   previously left "unconfigured" like a freshly Add-object-ed one, an
//   editor-tolerated state CLAUDE.md's own "hard-won lessons" flag as never
//   proven at real game runtime (every real shipped map's own player-start
//   spawners are always fully configured before release).
// - `areas[]` recomputation (zone-areas.ts): each zone becomes a real
//   region (nodes/neighbors/biome), replacing `buildBlankMap`'s single
//   whole-map placeholder — a known, previously-flagged gap.
// - Water features (zone-water.ts/zone-islands.ts): modest in-zone lakes,
//   or fully water-locked "island" zones reconnected by a portal, per real
//   sample-map convention (level -1 + waterMap), routed through the SAME
//   accessibility pass so water can never silently seal off a real target.
//   Water is placed BEFORE roads/rivers (not after) specifically so their
//   own pathfinding already treats it as blocked — confirmed the hard way:
//   an earlier version placed water last, so a road could (and did, per a
//   real user report) get routed straight across open ocean to an island,
//   since nothing had told the road's own BFS that water was coming.
//
// Still no Penrose-tiling zone shapes, Fruchterman-Reingold layout
// optimization, or a real RMG template JSON format/authoring UI beyond
// today's size/player-count dialog — those are Milestones 4/5 (issue #210).

import i18n from '@/lib/i18n'
import {
  addObjectInstance,
  addObjectInstances,
  paintClimbTiles,
  paintLevelTiles,
  paintRiverTiles,
  paintRoadTiles,
  paintTerrainTiles,
  paintWaterTiles,
  paintZoneTiles,
  setAreas,
  upsertPropPortals,
  patchGameRules,
  patchWinConditions,
  markCityHold,
  BLANK_MAP_BIOME_NAMES,
  type MapContainer,
} from '@/lib/map-write'
import { classifyRiverNode, deriveRealShapeCode } from '@/lib/map-grid/river-shape'
import { buildBlockedTileSet, isElevationWallTile, NON_BLOCKING_SPAWNER_SIDS } from '@/lib/map-grid/passability'
import { assignStartFactionsAndHeroes } from './start-heroes'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import { applyAccessibilityPass, type ObjectPlacementGroup } from '@/lib/h3-import/accessibility-pass'
import { logInfo, logWarn } from '@/lib/logger'
import { generateTerrain } from './generate-terrain'
import { createZonePopulator, decorRotation, tryPlace, tryPlaceAt, ZONE_BIOMES, type ZonePlacement } from './zone-population'
import { addPoolSurround, scatterZoneObstacles } from './zone-decoration'
import { scatterWaterMountains } from './water-mountains'
import { scatterMineSurroundings } from './zone-mine-surround'
import { scatterEdgeFrame } from './zone-edge-frame'
import { carveRivers, routeRiver, waterfallShapeCode, type RiverRoute, type RiverTerrain } from './zone-rivers'
import { scatterZoneInteractables } from './zone-interactables'
import { buildFuzzyObstaclePools, buildTreePools } from '@/lib/map-grid/fuzzy-obstacle'
import { buildInteractableRarity } from './interactable-rarity'
import { scatterZoneFauna, WATER_COMPATIBLE_FAUNA_SIDS } from './zone-fauna'
import { scatterBeaches } from './zone-beaches'
import { scatterRiverBanks } from './zone-river-banks'
import { scatterCoastMarsh, WATER_PLANT_SIDS } from './zone-coast-marsh'
import { sidBiome, violatesIsolation, violatesIsolationFor } from './biome-isolation'
import { placeRoadBridges } from './zone-bridges'
import { computeRoadDistanceField, createRoadAvoidanceCost, createWindingCost, computeZoneBorderDistance, createZoneConfinementCost, nearestNode, shortestPath, smoothPath } from './zone-connections'
import { choosePassages, orderTreeEdges, selectRoadEdges } from './road-edges'
import { buildObjectLogicsIndex } from './value-model'
import { computeZoneAreas } from './zone-areas'
import { scatterZoneWater, waterChangesByBody } from './zone-water'
import type { LayoutArchetype } from './zone-archetypes'
import { isLeftNode, mirrorChanges, mirrorNode, mirrorNodeSet, mirrorObjects } from './zone-mirror'
import { closeMirroredBorders } from './zone-mirror-border'
import { closeGuardFreeRoutes } from './zone-mirror-routes'
import { DEFAULT_WIN_OPTIONS, winConditionById, winEntryFields, type WinConditionId, type WinOptions } from './win-conditions'
import { difficultyIndex, resolveRichness, type RmgDifficulty, type RmgRichness } from './classic-presets'
import { DEFAULT_LONE_GUARD_CHANCE, DEFAULT_RIVER_CHANCE_PER_ZONE, DEFAULT_RIVER_CLIFF_CLEARANCE, DEFAULT_RIVER_MEANDER, DEFAULT_RIVER_MOUTH_WIDENING, DEFAULT_RIVER_CONFLUENCE_CHANCE, DEFAULT_RIVER_BANK_DENSITY, DEFAULT_EDGE_FRAME, EMPTY_TUNING, applySchemaTuning, resolveMineDistribution, type RmgTuning } from './rmg-tuning'
import { findEmptyLandSpecks } from '@/lib/map-grid/water-specks'
import { scatterZoneElevation, splitElevationChances, findAdjacentLevelZeroNode } from './zone-elevation'
import { BUILTIN_RMG_SCHEMA } from './rmg-schema'
import { PORTAL_SIDS, selectIslandConnections } from './zone-islands'
import type { PlacedObject } from '@/types/map-context'
import { boundaryBand, closeBorderLeaks, fortifyZoneBoundaries, placeBorderScenery, sealBoundaryBand, type BoundaryGuardStrength } from './zone-boundary'
import { guardCategoryOf, scatterProximityGuards } from './zone-guard-scatter'
import { sceneryAnchorNodes, scatterCompanions } from './zone-companions'
import { collectArtifactSids } from './object-variety'
import { sceneryFamily } from './zone-decoration'
import { buildFlatPlaced, reclaimWaterCollisions, repairIsolatedPlayerStarts, repairSealedZones } from './zone-validation'
import { analyzeBalance, computeExitGuardsByZone, computeZoneWealth, type BalanceReport, type PlayerStartStats } from './balance-analyzer'
import { extractGameRulesPatch, parseGameTemplateJson, deriveWaterOverrides, deriveObstacleOverrides } from './rmg-template-import'
import { yieldToUI } from '@/lib/async-utils'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { createSeededRng } from './seeded-rng'

/** Reports a short human-readable label for the stage about to run, plus a
 *  0-100 position on the WHOLE pipeline's own scale (including the
 *  generate-map-file.ts steps that run after this function returns — see
 *  that file's own use of this same callback) — not just this function's
 *  own share of the work. Optional; a caller with no UI to update (e.g. the
 *  balance-analyzer's own test harness) simply omits it. */
export type RmgProgressCallback = (label: string, pct: number) => void

/** Chance that a neutral zone gets its one Pandora's Box, when the option is on. */
const PANDORA_CHANCE_PER_NEUTRAL_ZONE = 0.2

export interface GenerateRandomMapOptions {
  sizeX: number
  sizeZ: number
  playerCount: number
  playerSpawnerSid: 'city-spawner' | 'hero-spawner'
  /** Overall water geography — VCMI's own `allowedWaterContent` concept
   *  (issue #210's research notes): `'none'` generates no water at all,
   *  `'normal'` (the default) is Milestone 3's original in-zone-lake
   *  behavior (zone-water.ts), `'islands'` fully water-locks a subset of
   *  neutral zones and reconnects each via a portal pair instead of a boat
   *  (zone-islands.ts — see its own header comment for why: no naval-
   *  travel mechanic exists in Olden Era). */
  waterContent?: 'none' | 'normal' | 'islands'
  /** Overall water amount, 0-1. In `'normal'` mode: per-zone lake chance
   *  and size (zone-water.ts). In `'islands'` mode: how many zones become
   *  islands and how little land each keeps. Defaults to 0.4. */
  waterChance?: number
  /** A real user request: in `'islands'` mode, let a player's own start be
   *  one of the islands too, instead of every player always staying
   *  land-connected (this module's own original default) — see
   *  generate-terrain.ts's own doc comment on this same option for the
   *  full rationale. No effect for `'none'`/`'normal'` water content. */
  islandsIncludePlayerZones?: boolean
  /** `'islands'` mode only — 0-1, decoupled from `waterChance` (a real user
   *  request): 0 = mostly water, each island small; 1 = mostly land, each
   *  island large. See generate-terrain.ts's own doc comment on this same
   *  option for the full rationale. Defaults to 0.4. */
  islandLandRatio?: number
  /** Overall hill (level 1) amount, 0-1 — see zone-elevation.ts's own header
   *  comment. Unlike water, hills/valleys are eligible on BOTH player and
   *  neutral zones (a player's own spawn tile itself stays protected via
   *  the same anchor exclusion water gets). Defaults to 0 (opt-in — no
   *  behavior change unless set). */
  hillChance?: number
  /** Overall dry-valley (level -1, decoupled from water) amount, 0-1 — same
   *  shape as `hillChance`. Defaults to 0. */
  valleyChance?: number
  /** 0-1 fraction of each zone's own tiles considered for obstacle scattering (zone-decoration.ts). Defaults to that module's own default. */
  obstacleDensity?: number
  /** Multiplies the scenery density of every zone, a game template's own per-zone values included (1 = unchanged). */
  obstacleScale?: number
  /** Multiplies the value of the guards at zone entrances: by the zone entered (zone order of the template) and by link (key `min:max` of the zone ids). */
  guardScale?: { byZone: number[]; byEdge: Record<string, number> }
  /** Share of each scenery family (trees, mountains, rocks and hills) that stays (1 = all, 0 = none), applied to every decorative placement, the zone walls' rings included. */
  sceneryKeep?: { trees?: number; mountains?: number; rocks?: number }
  /** 0-1 per-tile roll chance for a dedicated interactable scatter pass
   *  (zone-interactables.ts) — a real, direct density control (issue #237
   *  parts 1/2), independent of `treasureDensity`'s own, separate
   *  interactable share via `objectVariety`. Defaults to that module's own
   *  default (0.25). */
  interactableDensity?: number
  /** 0-1 fraction of the chance to have mountains in the zone boundary walls. */
  mountainDensity?: number
  /** Multiplier on neutral-zone treasure-pile count (zone-population.ts). Defaults to 1. */
  treasureDensity?: number
  /** 0-1 chance a given treasure/guard slot places a real, concrete object
   *  (resource pile/artifact/pre-composed army — zone-population.ts's
   *  `placeTreasure`/`placeGuard`) instead of a `random-item`/`random-squad`
   *  placeholder. Defaults to 0.4. */
  objectVariety?: number
  /** Adds ONE bonus portal-pair shortcut connecting the single most
   *  graph-distant zone pair that isn't already a direct road edge — VCMI's
   *  own `forcePortal` connection concept ("connect zone to itself using
   *  pair of portals"), additional to every normal road/river connection,
   *  never a replacement for one. Independent of `waterContent` — works (or
   *  not) the same regardless of water mode, since portals are a real
   *  shortcut across any terrain, not just Islands mode's own
   *  water-crossing use of the same mechanic. User-toggleable per the
   *  user's own request; defaults to `false`. */
  usePortals?: boolean
  /** 0-1 — controls the Penrose-tiling zone-shaping pass's own vertex
   *  density (zone-shape-penrose.ts's `scale` param): 0 = coarse, blockier
   *  zone boundaries; 1 = fine, highly jagged boundaries. Maps onto that
   *  module's real `scale` range (7 down to 1) so the default 0.5 lands
   *  exactly on its own prior hardcoded value (4) — leaving this option
   *  untouched reproduces every map this generator made before it existed.
   *  User-requested control over "the shape of the landscape". */
  zoneJaggedness?: number
  /** Multiplier (default 1, unchanged prior behavior) on every zone's own
   *  Fruchterman-Reingold equilibrium radius (zone-layout.ts's
   *  `relaxZoneCenters` `radiusMultiplier` param): below 1 packs zones
   *  tighter (denser interiors, more obstacle/road crowding), above 1
   *  spreads them further apart (more open space, generally cleaner roads
   *  — see this generator's own Milestone 5 fix for why crowding matters
   *  there). User-requested control over "the shape of the landscape". */
  zoneSpread?: number
  /** Zone layout to use instead of a random pick (unset = random; ignored with a game template). */
  layoutArchetype?: LayoutArchetype
  /** Win conditions to write (unset = leave the template map's defaults). */
  winConditions?: WinConditionId[]
  winOptions?: WinOptions
  /** Players start with a random faction and any terrain (unset = a faction matching each start's land). */
  randomPlayerFaction?: boolean
  /** Faction sids no player start town and no neutral town may have (classic and advanced alike). A start on the land of a banned faction gets a random allowed one; the terrain is not touched. */
  bannedFactions?: string[]
  /** A left-right mirror image map for an even player count (zone-mirror.ts): the right half copies the left. Not with a game template, islands or portals. */
  mirrored?: boolean
  /** Interactable picks favour weak objects over strong ones by power tier (object-power.ts); the Quality setting turns it on above Fast. */
  powerAwareInteractables?: boolean
  /** VCMI-style zone-to-zone guarded chokepoints (issue #210 Milestone 6,
   *  researched directly from VCMI's own `ConnectionsPlacer.cpp`/
   *  `ObjectManager.cpp::chooseGuard`) — `'none'` (the default) skips this
   *  entirely; `'normal'`/`'strong'` wall every zone-to-zone boundary tile
   *  solid except at each connection's own real road-crossing gate, and
   *  place one guard at each gate sized by connection depth (`'strong'` is
   *  a 1.5x value multiplier on `'normal'`) — see zone-boundary.ts's own
   *  header comment for the full design and why it's opt-in (walling zone
   *  boundaries is a real structural change to every zone's own shape). */
  boundaryGuardStrength?: BoundaryGuardStrength
  /** 0-1 chance a given real mine/dwelling/resource/artifact
   *  `populateZones` placed gets an extra nearby guard, on top of that
   *  zone's own single mine/treasure guard (zone-guard-scatter.ts's own
   *  header comment has the full design — a real user request, including
   *  the ordering: this runs as its own pass right after resources/
   *  artifacts exist to guard). Defaults to 0.15 — `'none'` (0) fully
   *  disables it. */
  squadDensity?: number
  /** Road/river winding amplitude, in tiles — how far the organic S-curve
   *  swings away from the direct line (`createWindingCost`'s own `amplitude`
   *  param). Defaults to 3 (this generator's own tuned default — see
   *  `createWindingCost`'s doc comment for how that value was reached).
   *  User-requested direct control over "how organic" roads/rivers look,
   *  after a real user report that the tuned default still wasn't windy
   *  enough for their taste on some maps. */
  roadWindingAmplitude?: number
  /** Road/river winding wavelength, in tiles per S-curve cycle — how often
   *  it curves (`createWindingCost`'s own `wavelength` param). Defaults to
   *  50. Lower = more frequent curves (more organic-looking, but pushed too
   *  low this is exactly the "ladder" artifact a real prior fix addressed —
   *  see `createWindingCost`'s own doc comment); higher = fewer, broader
   *  sweeps (straighter-reading overall). */
  roadWindingWavelength?: number
  /** Injectable for deterministic tests, or a template's fixed seed (see template.ts's `createSeededRng`); defaults to `Math.random`. */
  rng?: () => number
  /** "Terrain only" mode (a real user request): produce just the tile
   *  arrays (biome/water/elevation) — no player spawners, no roads/rivers,
   *  no objects/guards/decoration at all — for a map maker who wants the
   *  random fractal terrain shape but places everything else themselves.
   *  Returns immediately after `generate-terrain.ts`'s own terrain phase.
   *  Defaults to `false` (normal full generation). */
  terrainOnly?: boolean
  /** Which of the 7 real biomes generation may use at all (template.ts's
   *  own doc comment has the full rationale). Defaults to all 7. */
  enabledBiomes?: BiomeId[]
  /** Total `random-city` (neutral) placements scattered across neutral
   *  zones. Defaults to 1. */
  randomCityCount?: number
  /** Max heroes per player (1-10), written to Block 2 `settings.heroCountMax`; unset = the template map's own value. */
  maxHeroes?: number
  /** Map-wide per-sid placement caps (template.ts's own doc comment).
   *  Defaults to capping `university` at 1. */
  contentCountLimits?: { sid: string; maxCount: number }[]
  /** Chance a SIDE road (a loop) is painted Stone instead of Dirt;
   *  the main town-to-town road is always Stone, mine spurs always Dirt. Defaults to 0.35. */
  stoneRoadChance?: number
  /** Chance a neutral-zone road endpoint targets a real mine/interactable/
   *  random-city node instead of the zone's own anchor. Defaults to 0.8. */
  roadPointOfInterestChance?: number
  /** Chance an edge OUTSIDE the road spanning tree (one that would close a
   *  loop) is paved too; the tree itself is always paved. Evaluated as
   *  `roll < 1 - value`, so 1 = strict tree. Defaults to 0.8. */
  roadFullConnectivityChance?: number
  /** Raw JSON text of a real game RMG template (issue #210, Stage 1) — see
   *  `GenerateTerrainOptions.gameTemplateJson`'s own doc comment (this
   *  option is threaded straight through to `generateTerrain`). */
  gameTemplateJson?: string
  /** Scoped WFC organic terrain-border blending (issue #224 M3, issue #232
   *  — 0-1 strength, was boolean) — see
   *  `GenerateTerrainOptions.organicTerrainBlending`'s own doc comment (this
   *  option is threaded straight through to `generateTerrain`). Defaults to
   *  0 — no behavior change unless explicitly enabled. */
  organicTerrainBlending?: number
  /** 0 (default) - 1: how strongly real distance-to-road decoration-density
   *  evidence applies (issue #224 "Problem 2" — see decoration-calibration.ts
   *  and zone-decoration.ts's own `ScatterObstaclesOptions.roadDecayStrength`
   *  doc comment). 0 = today's exact behavior, no road-distance effect. */
  decorationRoadDecayStrength?: number
  /** 0 (default) - 1: how strongly real object-category co-occurrence
   *  evidence applies (issue #224 "Problem 2" — see decoration-calibration.ts
   *  and zone-decoration.ts's own `ScatterObstaclesOptions.coOccurrenceStrength`
   *  doc comment). 0 = today's exact behavior, no co-occurrence effect. */
  decorationCoOccurrenceStrength?: number
  /** 0 (default) - 1: how strongly real elevation/climb-proximity
   *  decoration-density evidence applies (issue #230 — see decoration-
   *  calibration.ts and zone-decoration.ts's own
   *  `ScatterObstaclesOptions.elevationDecayStrength` doc comment). 0 =
   *  today's exact behavior, no elevation/climb effect. */
  decorationElevationDecayStrength?: number
  /** 0 (default) - 1: how strongly the real Sand-biome gold-mine enrichment
   *  applies (issue #230 — see zone-population.ts's own
   *  `PopulateZonesOptions.mineGoldBiomeBiasStrength` doc comment). 0 =
   *  today's exact behavior, a flat biome-blind mine round-robin. */
  mineGoldBiomeBiasStrength?: number
  /** Real, placeable interactable sids the RMG is NOT allowed to pick —
   *  issue #238's own interactable browser/selector dialog
   *  (`InteractableSelectorDialog.tsx`), threaded into both
   *  `populateZones`'s content-pool roll and `scatterZoneInteractables`'s
   *  own dedicated scatter pass. Empty/omitted (the default) is today's
   *  exact behavior — every real interactable stays eligible. */
  disabledInteractableSids?: string[]
  /** One Pandora's Box may stand in a neutral zone, at a low chance (PANDORA_CHANCE_PER_NEUTRAL_ZONE). Default false: its reward (15+ spells) is too strong. */
  includePandoraBox?: boolean
  /** Classic mode's richness selector (issue #250) — see `populateZones`. */
  richness?: RmgRichness
  /** Classic mode's difficulty selector — scales every guard squad's value
   *  and sets its weekly growth from the game's RMG schema
   *  (`catalog.rmgSchema.difficulties`), and guards neutral cities. Omitted
   *  = today's guard strengths unchanged. */
  difficulty?: RmgDifficulty
  /** Overrides from the RMG tuning file (rmg-tuning.ts): elevation layouts
   *  and minimum width, difficulty values, richness pools/tiers and guard
   *  chances. Classic mode passes it (buildClassicOptions). */
  tuning?: RmgTuning
  /** Spell sids (e.g. `neutral_magic_town_portal`) banned for the whole map. */
  bannedMagics?: string[]
  /** Artifact sids (e.g. `ancient_idol_artifact`) banned for the whole map. */
  bannedItems?: string[]
  /** Optional staged-progress reporter — see `RmgProgressCallback`'s own doc
   *  comment. Purely observational: never changes what's generated, only
   *  when the caller finds out about it. */
  onProgress?: RmgProgressCallback
}

/**
 * Build a brand-new random `.map` container from `template` (expected to be
 * `template.map`'s already-parsed container, exactly like `buildBlankMap`
 * itself expects — see `create-map.ts` for where that's read) and a loaded
 * `GameCatalog` (needed for real object footprints — mines/dwellings are
 * 3×3 real map objects, not 1-tile placeholders, so placement must know
 * their actual solid cells to avoid overlap).
 */
export interface GenerateRandomMapResult {
  container: MapContainer
  /** Advisory-only 0-100 symmetry score (issue #210, Stage 0) — see
   *  balance-analyzer.ts's own header comment. */
  balanceReport: BalanceReport
  /** Zone id of every tile (the template's own zone order), for callers that name or dress the zones afterwards. */
  zoneIdByNode: ArrayLike<number>
}

export async function generateRandomMap(template: MapContainer, catalog: GameCatalog, options: GenerateRandomMapOptions): Promise<GenerateRandomMapResult> {
  const { sizeX, sizeZ, playerCount, playerSpawnerSid, waterContent: requestedWater = 'normal', waterChance = 0.4, islandsIncludePlayerZones = false, islandLandRatio = 0.4, hillChance = 0, valleyChance = 0, obstacleDensity, obstacleScale, sceneryKeep, interactableDensity, mountainDensity = 0.35, treasureDensity, objectVariety, usePortals: requestedPortals = false, zoneJaggedness = 0.5, zoneSpread = 1, layoutArchetype, boundaryGuardStrength = 'strong', squadDensity = 0.45, roadWindingAmplitude = 3, roadWindingWavelength = 50, rng = Math.random, terrainOnly = false, enabledBiomes, randomPlayerFaction = false, mirrored = false, powerAwareInteractables = false, randomCityCount, contentCountLimits = [{ sid: 'university', maxCount: 1 }], stoneRoadChance = 0.35, roadPointOfInterestChance = 0.8, roadFullConnectivityChance = 0.8, gameTemplateJson, organicTerrainBlending = 0, decorationRoadDecayStrength = 0, decorationCoOccurrenceStrength = 0, decorationElevationDecayStrength = 0, mineGoldBiomeBiasStrength = 0, disabledInteractableSids, includePandoraBox = false, richness, difficulty, tuning = EMPTY_TUNING, onProgress } = options
  const bannedFactionSet: ReadonlySet<string> = new Set(options.bannedFactions)
  if (mirrored && gameTemplateJson) throw new Error('A mirrored map cannot use a game template')
  // Islands and portals link zones across water in ways that are not mirrored, so a mirrored map has neither.
  const waterContent = mirrored && requestedWater === 'islands' ? 'normal' : requestedWater
  const usePortals = mirrored ? false : requestedPortals
  if (mirrored && (requestedWater === 'islands' || requestedPortals)) logWarn('Random map generation: a mirrored map has no islands or portals — using normal water and no portals')
  const disabledSids = [...(disabledInteractableSids ?? []), 'pandora_box']
  const disabledInteractableSidSet = disabledSids.length > 0 ? new Set(disabledSids) : undefined
  // Each report is immediately followed by a `yieldToUI()` — this whole
  // pipeline is one long synchronous call stack per stage, so without an
  // actual scheduled repaint between stages, React would batch every
  // `setState` the callback triggers into one paint at the very end and the
  // "progress" bar would only ever visually jump from 0 to 100.
  const reportProgress = async (label: string, pct: number) => {
    if (!onProgress) return
    onProgress(label, pct)
    await yieldToUI()
  }
  const tileCount = sizeX * sizeZ
  const catalogById = new Map<string, CatalogMapObject>(catalog.mapObjects.map((o) => [o.id, o]))
  const rmgSchema = applySchemaTuning(catalog.rmgSchema ?? BUILTIN_RMG_SCHEMA, tuning)
  // Difficulty is the player's own lobby setting in the game, so it still scales a template's guards (on top of its guardMultiplier).
  // Classic zone/treasure guards came out at 0.34x the total value of the game templates' maps over 15 templates (count 0.5x);
  // with the larger treasure count above, 1.8x brings the total value level. Border and city guards keep the schema values.
  const CLASSIC_ZONE_GUARD_SCALE = 1
  const baseDifficulty = difficulty ? rmgSchema.difficulties[difficultyIndex(difficulty)] : undefined
  const difficultyValues = baseDifficulty && !gameTemplateJson ? { ...baseDifficulty, zoneGuardMultiplier: baseDifficulty.zoneGuardMultiplier * CLASSIC_ZONE_GUARD_SCALE } : baseDifficulty
  const elevationMinSpan = tuning.elevation.minAreaSpan

  // Zone graph → Fruchterman-Reingold layout → Penrose-tiling zone shaping →
  // biome assignment (Milestone 4 — see generate-terrain.ts's own header
  // comment for why this is a shared, extracted function: byte-identical
  // terrain for the same seed whether called standalone for a preview/
  // terrain-only map or as this real pipeline's own first phase).
  // `computeWater`/`computeElevation` are on for terrain-only runs and (see
  // `terrainFirst` below) for every mode except islands, which still floods
  // its own water after object population.
  await reportProgress(i18n.t('rmg.progress.layoutZones'), 0)
  // Terrain first: lakes and hills/valleys are cut before any object exists, and
  // every object is then placed knowing them. Islands mode keeps the old order
  // (its flood and portals are built around objects existing first).
  const terrainFirst = !terrainOnly && waterContent !== 'islands'
  const terrain = generateTerrain(template, catalogById, {
    sizeX, sizeZ, playerCount, waterContent, waterChance, islandsIncludePlayerZones, islandLandRatio, hillChance, valleyChance, elevationMinSpan, layoutWeights: tuning.layout.weights, layoutArchetype, zoneJaggedness, zoneSpread, rng, enabledBiomes, randomPlayerFaction, mirrored, gameTemplateJson,
    includeSpawners: !terrainOnly, playerSpawnerSid: terrainOnly ? undefined : playerSpawnerSid,
    computeWater: terrainOnly || terrainFirst, computeElevation: terrainOnly || terrainFirst, organicTerrainBlending,
  })
  if (terrainOnly) {
    await reportProgress(i18n.t('rmg.progress.terrainGenerated'), 100)
    return { container: terrain.container, balanceReport: { score: null, findings: [], summary: { zones: 0, players: 0, totalWealth: 0, wealthPerPlayer: 0, wealthSpread: 0 } }, zoneIdByNode: terrain.zoneIdByNode }
  }

  const objectLogicsById = buildObjectLogicsIndex(catalog)
  const {
    graph, zoneDistances, centers, zoneIdByNode, tilesByZone, zoneBiome, tileBiome, zoneAnchorNode, islandLandmassByZone, islandFloodNodes, players, state,
    portalEdges: templatePortalEdges, unpaintedEdges: templateUnpaintedEdges, gateOnlyEdges: templateGateOnlyEdges, zoneLayoutByZoneId,
    guardCutoffValueByZoneId, zoneContentValueByZoneId, contentCountLimitsByZoneId, neutralCityExclusionsByZoneId, mainObjectsByZoneId,
    zoneContentSpecByZoneId, roadMaterialByEdgeKey,
  } = terrain
  let container = terrain.container
  let block2 = container.chunks[1]
  // A hard rule (zone-islands.ts's own header comment has the full
  // rationale): an island is reachable ONLY by portal, never a road — the
  // road loop below consults this set to skip every edge touching one
  // entirely, rather than let its usual water-partition-repair fallback
  // silently pave through the moat.
  const islandZoneIds = new Set(islandLandmassByZone.keys())

  // `objectGroups`' own spawner entry — same shape as before this
  // extraction, just sourced from the players `generateTerrain` already
  // committed via `buildBlankMap`.
  const spawnerGroup: ObjectPlacementGroup = { ids: [], nodes: [], rotations: [], levels: [] }
  players.forEach((p, i) => {
    spawnerGroup.ids.push(i)
    spawnerGroup.nodes.push(p.node)
    spawnerGroup.rotations.push(terrain.playerRotation[i] ?? 0)
    spawnerGroup.levels.push(0)
  })

  await reportProgress(i18n.t('rmg.progress.populatingZones'), 10)
  // Two phases: key objects (mines, dwellings, cities and their guards) now,
  // treasure and its guards only after the roads exist, so roads aren't
  // detoured around piles and treasure keeps off the road. The three result
  // collections are shared with the second phase, which appends to them.
  // With the terrain already cut, key objects and their per-zone counts use land
  // tiles only and keep off water, cliff walls and ramps.
  const preWaterNodes = terrainFirst ? terrain.waterNodesAll : new Set<number>()
  const populateTilesByZone = terrainFirst
    ? new Map([...tilesByZone].map(([zoneId, tiles]) => [zoneId, tiles.filter((n) => !preWaterNodes.has(n))] as [number, number[]]))
    : tilesByZone
  if (terrainFirst) {
    const reserved = new Set<number>(preWaterNodes)
    for (let node = 0; node < tileCount; node++) {
      if (terrain.levelsMapFinal[node] !== 0 || terrain.climbsMapFinal[node] === 1) reserved.add(node)
    }
    // Ramps and the tiles next to them stay clear; hills and valleys themselves
    // stay free of key objects too (they were placed on level-0 ground before).
    for (let node = 0; node < tileCount; node++) {
      if (terrain.climbsMapFinal[node] !== 1) continue
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx
        const nz = z + dz
        if (nx >= 0 && nx < sizeX && nz >= 0 && nz < sizeZ) reserved.add(nz * sizeX + nx)
      }
    }
    state.terrainReserved = reserved
  }
  // A game template's value budgets are in the units of its own declared map size; a smaller or larger map gets proportionally less or more.
  const templateDeclared = gameTemplateJson ? parseGameTemplateJson(gameTemplateJson) : undefined
  const templateArea = Number(templateDeclared?.sizeX) * Number(templateDeclared?.sizeZ)
  const templateValueScale = Number.isFinite(templateArea) && templateArea > 0 ? (sizeX * sizeZ) / templateArea : 1
  const zonePopulator = createZonePopulator({
    sizeX, sizeZ, zones: graph.zones, tilesByZone: populateTilesByZone, zoneBiome, catalogById, objectLogicsById, state, rng, treasureDensity, catalog, objectVariety, randomCityCount, contentCountLimits,
    guardCutoffValueByZoneId, zoneContentValueByZoneId, contentCountLimitsByZoneId, neutralCityExclusionsByZoneId, mainObjectsByZoneId, zoneContentSpecByZoneId, templateValueScale,
    mineGoldBiomeBiasStrength, disabledInteractableSids: disabledInteractableSidSet, bannedFactions: bannedFactionSet,
    // The template's pools and value budgets are its richness; the game has no override for them.
    richness: richness && !gameTemplateJson ? resolveRichness(richness, tuning) : undefined,
    difficulty: difficultyValues,
    guardTuning: tuning.guards,
    mines: resolveMineDistribution(tuning),
    zoneAnchorNode, symmetricZones: !gameTemplateJson,
  })
  const { placements, concreteSquads, decidedNodes } = zonePopulator.populateKeyObjects()
  if (terrainFirst) {
    // Later passes may use hill and valley ground again; water, walls and ramps stay off limits.
    const reserved = new Set<number>(preWaterNodes)
    for (let node = 0; node < tileCount; node++) {
      if (terrain.climbsMapFinal[node] !== 1) continue
      reserved.add(node)
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx
        const nz = z + dz
        if (nx >= 0 && nx < sizeX && nz >= 0 && nz < sizeZ) reserved.add(nz * sizeX + nx)
      }
    }
    for (const node of terrain.elevationNodesAll) if (isElevationWallTile(node, sizeX, sizeZ, terrain.levelsMapFinal, terrain.climbsMapFinal)) reserved.add(node)
    state.terrainReserved = reserved
  }

  // Water. Deliberately computed BEFORE roads/rivers (see this file's own
  // header comment) so their own BFS pathfinding already treats it as
  // blocked, instead of discovering it after the fact. `'normal'` = modest
  // in-zone lakes for a subset of neutral zones (zone-water.ts) — every
  // zone's own anchor is excluded from lake eligibility so a lake can never
  // flood the exact point roads/river are about to target. `'islands'` =
  // the flood computed above around each island zone's landmass; the road
  // loop below places one portal pair per zone-graph edge that touches an
  // island, instead of a road (zone-islands.ts's own header comment on why
  // a portal, not a boat, and why this is per-edge). `'none'` does
  // nothing. Whichever ran, everything downstream
  // shares the same collision state so nothing else can ever land on it.
  let waterNodesAll = new Set<number>(preWaterNodes)
  let waterChangesAll: { node: number; waterId: number }[] = []
  let levelChangesAll: { node: number; level: number }[] = []
  if (terrainFirst) {
    // Already painted into the container by generateTerrain; rebuilt as change lists for the shared code below.
    for (let node = 0; node < tileCount; node++) {
      if (terrain.waterMapFinal[node] !== 0) waterChangesAll.push({ node, waterId: terrain.waterMapFinal[node] })
      if (terrain.levelsMapFinal[node] !== 0) levelChangesAll.push({ node, level: terrain.levelsMapFinal[node] })
    }
  }
  const portalPlacements: ZonePlacement[] = []
  const portalAdjacency = new Map<number, number>()

  // Road endpoints besides zone anchors (see `roadEndpointForZone`) — lakes
  // must leave these reachable too, or a road to one has no land route.
  const MINE_SIDS_LOCAL = new Set(['mine_wood', 'mine_ore', 'mine_gold', 'mine_gemstones', 'mine_crystals', 'mine_mercury'])
  const WEEKLY_RESOURCE_SIDS = new Set(['windmill'])
  const isNotableSid = (sid: string): boolean => MINE_SIDS_LOCAL.has(sid) || WEEKLY_RESOURCE_SIDS.has(sid) || sid === 'random-city'
  const roadPoiNodes = [...placements, ...concreteSquads].filter((p) => isNotableSid(p.sid)).map((p) => p.node)

  await reportProgress(i18n.t('rmg.progress.addingWater'), 25)
  if (terrainFirst) {
    // Lakes were cut by generateTerrain, before any object.
  } else if (waterContent === 'normal') {
    const { chanceByZone, minSizeByZone } = deriveWaterOverrides(zoneLayoutByZoneId)
    const waterResult = scatterZoneWater({
      sizeX, sizeZ, zones: graph.zones, tilesByZone, tileBiome,
      excludedNodes: new Set(zoneAnchorNode.values()), connectNodes: roadPoiNodes,
      blocked: state.blocked, usedAnchors: state.usedAnchors, rng, chance: waterChance,
      chanceByZone, minSizeByZone,
    })
    waterNodesAll = waterResult.waterNodes
    waterChangesAll = waterResult.waterChanges
    levelChangesAll = waterResult.levelChanges
  } else if (waterContent === 'islands') {
    for (const node of islandFloodNodes) {
      waterNodesAll.add(node)
      levelChangesAll.push({ node, level: -1 })
    }
    waterChangesAll.push(...waterChangesByBody(islandFloodNodes, sizeX, sizeZ, tileBiome, 1))
    // Per-edge portal placement (one island-touching zone-graph edge = one
    // portal pair, exactly mirroring how a non-island edge gets one road)
    // happens inside the road loop below, not here — see that loop's own
    // comment for why: it needs to replace "one portal per island to some
    // nearest mainland" (which breaks once EVERY zone, including every
    // player's, can be an island — "100% island amount" — leaving no
    // mainland at all for that model to fall back to).
  }

  // Optional bonus portal shortcut (VCMI's own `forcePortal` connection
  // concept, see this option's own doc comment above) — the single most
  // graph-distant zone pair that ISN'T already a direct road edge, so the
  // portal actually shortens something instead of duplicating an edge that
  // already has a road. Independent of `waterContent`/the islands portal
  // logic above (a different portal pair, on a fresh color/temp-id pair —
  // reusing a color across separate pairs is safe, see zone-islands.ts's
  // own `PORTAL_SIDS` doc comment on why OE's `propPortals` link doesn't
  // rely on same-color auto-connect the way H3 does).
  if (usePortals) {
    const edgeKey = (a: number, b: number): string => `${Math.min(a, b)}:${Math.max(a, b)}`
    const roadEdgeSet = new Set(graph.edges.map(([a, b]) => edgeKey(a, b)))
    let bonusPair: [number, number] | null = null
    let bonusDistance = -1
    for (let a = 0; a < graph.zones.length; a++) {
      for (let b = a + 1; b < graph.zones.length; b++) {
        if (roadEdgeSet.has(edgeKey(a, b))) continue
        if (zoneDistances[a][b] > bonusDistance) { bonusDistance = zoneDistances[a][b]; bonusPair = [a, b] }
      }
    }
    if (bonusPair) {
      const [a, b] = bonusPair
      const portalSid = PORTAL_SIDS[Math.floor(rng() * PORTAL_SIDS.length)]
      const tilesA = tilesByZone.get(graph.zones[a].id) ?? []
      const tilesB = tilesByZone.get(graph.zones[b].id) ?? []
      const nodeA = tryPlace(portalSid, tilesA, sizeX, sizeZ, catalogById, state, rng)
      const nodeB = tryPlace(portalSid, tilesB, sizeX, sizeZ, catalogById, state, rng)
      if (nodeA !== null && nodeB !== null) {
        const tempIdA = state.nextTempId++
        const tempIdB = state.nextTempId++
        portalPlacements.push({ tempId: tempIdA, sid: portalSid, node: nodeA })
        portalPlacements.push({ tempId: tempIdB, sid: portalSid, node: nodeB })
        portalAdjacency.set(tempIdA, tempIdB)
        portalAdjacency.set(tempIdB, tempIdA)
      } else {
        logWarn('Random map generation: the bonus portal shortcut could not be placed — no free tile in one of its zones')
      }
    }
  }

  if (waterChangesAll.length > 0) {
    for (const node of waterNodesAll) {
      state.blocked.add(node)
      state.usedAnchors.add(node)
    }
  }

  // Elevation (hills + dry valleys) — same timing as water above (before
  // roads/rivers, so their own BFS pathfinding already sees the real wall
  // tiles as blocked; after object population, so blobs avoid overlapping
  // a real mine/dwelling/guard) — see zone-elevation.ts's own header
  // comment. Unlike water, both player AND neutral zones are eligible.
  await reportProgress(i18n.t('rmg.progress.shapingElevation'), 32)
  let climbChangesAll: { node: number; climb: 1 }[] = []
  let elevationNodesAll = new Set<number>(terrainFirst ? terrain.elevationNodesAll : [])
  if (terrainFirst) {
    for (let node = 0; node < tileCount; node++) if (terrain.climbsMapFinal[node] === 1) climbChangesAll.push({ node, climb: 1 })
  } else {
    const excludedNodes = new Set(zoneAnchorNode.values())
    const elevationChances = splitElevationChances(hillChance, valleyChance, rng)
    const hillResult = scatterZoneElevation({
      sizeX, sizeZ, tilesByZone, zoneAnchorNode, excludedNodes,
      blocked: state.blocked, usedAnchors: state.usedAnchors, rng, kind: 'hill', chance: elevationChances.hill,
      reservedNodes: waterNodesAll, minSpan: elevationMinSpan,
    })
    const valleyResult = scatterZoneElevation({
      sizeX, sizeZ, tilesByZone, zoneAnchorNode, excludedNodes,
      blocked: state.blocked, usedAnchors: state.usedAnchors, rng, kind: 'valley', chance: elevationChances.valley,
      reservedNodes: new Set([...waterNodesAll, ...hillResult.elevatedNodes]), minSpan: elevationMinSpan,
    })
    levelChangesAll = [...levelChangesAll, ...hillResult.levelChanges, ...valleyResult.levelChanges]
    climbChangesAll = [...hillResult.climbChanges, ...valleyResult.climbChanges]
    elevationNodesAll = new Set([...hillResult.elevatedNodes, ...valleyResult.elevatedNodes])
  }

  if (waterChangesAll.length > 0) block2 = paintWaterTiles(block2, waterChangesAll)
  if (levelChangesAll.length > 0) block2 = paintLevelTiles(block2, levelChangesAll)
  if (climbChangesAll.length > 0) block2 = paintClimbTiles(block2, climbChangesAll)

  const levelsMapFinal = new Array(tileCount).fill(0)
  const waterMapFinal = new Array(tileCount).fill(0)
  const climbsMapFinal = new Array(tileCount).fill(0)
  for (const { node, waterId } of waterChangesAll) waterMapFinal[node] = waterId
  for (const { node, level } of levelChangesAll) levelsMapFinal[node] = level
  for (const { node, climb } of climbChangesAll) climbsMapFinal[node] = climb

  // Only elevation WALL tiles (passability.ts's real rule) are actually
  // impassable — most of a hill/valley (interior + any boundary tile with a
  // ramp neighbor) is ordinary walkable ground. Added to `state.blocked`
  // NOW, before roads/rivers route below, same reason water's own nodes
  // were added above. Kept as its own named set (not just folded into
  // `state.blocked`) so the road loop's own water-partition repair below
  // can retry excluding these too, and punch a ramp through the specific
  // wall tile a route actually needed instead of just failing to connect.
  const elevationWallNodesAll = new Set<number>()
  if (elevationNodesAll.size > 0) {
    for (const node of elevationNodesAll) {
      if (isElevationWallTile(node, sizeX, sizeZ, levelsMapFinal, climbsMapFinal)) {
        elevationWallNodesAll.add(node)
        state.blocked.add(node)
      }
    }
  }

  // Roads — one per zone-graph edge, connecting each pair's own anchor
  // tiles, routed around whatever's already placed OR flooded (water is
  // already in `state.blocked` by this point, so a road can never cross
  // open water — every built-in layout archetype (zone-archetypes.ts) is a
  // connected zone graph, but a specific road can still fail to route
  // around a crowded/watery zone, which is why this is a real search with
  // a real "not found" case, not an assumed-successful straight line — an
  // island zone's own road edges are expected to fail this way, since the
  // only way in is the portal). Each edge gets its own `createWindingCost`
  // field (a real user-reported fix — a plain shortest path between two
  // open-ground points is almost always a dead-straight line, which reads
  // as obviously artificial once painted), so a long stretch curves
  // organically instead of repeating one unbroken straight segment, then
  // `smoothPath` cleans up that edge's own local zigzag.
  //
  // `createWindingCost`'s own doc comment has the real story on its
  // `wavelength` param — the single biggest fix for a real "ladder"
  // regression, found by replaying an actual failing generation's exact
  // edges/blocked-tiles/rng draws outside the full pipeline until the true
  // cause (most real edges are short-to-medium, and a FIXED wave-cycle
  // count squeezed onto a short edge is an impossibly steep grid slope)
  // was isolated from several other things that looked plausible but
  // measured flat or worse on the same real case (a global post-hoc
  // network-smoothing pass — reverted, see git history — over-straightened
  // the intentional winding AND still produced more ladders; a larger
  // `smoothPath` window; a lower winding `strength`; an obstacle-clearance
  // cost).
  //
  // Edges are ALSO processed in order (this loop's own order) with each one
  // steering away from every road tile already drawn by an earlier edge in
  // this same pass (`computeRoadDistanceField` + `createRoadAvoidanceCost` —
  // a soft, never-blocking cost penalty, not a hard avoid), addressing a
  // second real cause the same user report raised: two independently-
  // generated roads running close together and interleaving (more likely
  // at higher player counts, with more edges sharing the same map).
  await reportProgress(i18n.t('rmg.progress.buildingRoads'), 40)
  const roadNodes = new Set<number>()
  const roadIdByNode = new Map<number, number>()
  const roadPathsByEdge = new Map<string, number[]>()
  const MAX_GATE_ONLY_PASSAGES = 3
  const GATE_ONLY_SPACING = 10
  // A road route that needed to cross an elevation wall gets a ramp punched
  // through the exact tile it used (never a level change — see the repair
  // block below), same "carve exactly what a real route needed" convention
  // as a road's own land route.
  const roadClimbChanges: { node: number; climb: 1 }[] = []
  // "Points of interest" a road should prefer over a zone's own abstract
  // anchor — real user request. Mines (`MINE_SIDS`, this file's own local
  // copy — zone-guard-scatter.ts/zone-population.ts each keep their own
  // too, this codebase's established convention for a short constant used
  // in one place) + weekly-resource interactables (`windmill` confirmed
  // real via Core/DB/map/objects/4_interactables.json; a short starter
  // list, not claimed exhaustive) + `random-city` (Phase 2, this session).
  const notableNodesByZone = new Map<number, number[]>()
  for (const p of [...placements, ...concreteSquads]) {
    if (!isNotableSid(p.sid)) continue
    const zoneId = zoneIdByNode[p.node]
    const list = notableNodesByZone.get(zoneId)
    if (list) list.push(p.node)
    else notableNodesByZone.set(zoneId, [p.node])
  }
  const zoneKindById = new Map(graph.zones.map((z) => [z.id, z.kind]))
  // The tile in front of a city's gate (z − 1 of its front-most entrance
  // cell) — where its road ends. The tiles around a city's entrance are
  // reserved (blocked) for its approach, so a road routed to the anchor
  // itself would come in from behind the city. Null when off the map.
  const cityGateNode = (sid: string, node: number): number | null => {
    const cells = computeFootprintTiles(catalogById.get(sid), node % sizeX, Math.floor(node / sizeX))
    const own = new Set(cells.filter((c) => c.value !== 0).map((c) => c.z * sizeX + c.x))
    const gate = cells.filter((c) => c.value === 2).sort((p, q) => p.z - q.z)
      .map((e) => ({ x: e.x, z: e.z - 1 }))
      .find((g) => g.z >= 0 && g.x >= 0 && g.x < sizeX && !own.has(g.z * sizeX + g.x))
    return gate ? gate.z * sizeX + gate.x : null
  }
  const randomCityNodes = new Set(placements.filter((p) => p.sid === 'random-city').map((p) => p.node))
  const playerCityByZone = new Map(players.filter((p) => p.sid === 'city-spawner').map((p) => [zoneIdByNode[p.node], p.node]))
  const roadEndpointForZone = (zoneId: number): number => {
    // Player zones always target the player's own city (the anchor IS the
    // spawner's own node — generate-terrain.ts places it there) — the
    // user's own "roads should certainly start from the player's own
    // starting city" — never substituted for one of that zone's own mines.
    const notable = zoneKindById.get(zoneId) === 'neutral' ? notableNodesByZone.get(zoneId) : undefined
    // A neutral zone with a city is a town zone: its road ends at the city's gate.
    const zoneCity = notable?.find((n) => randomCityNodes.has(n))
    const zoneCityGate = zoneCity !== undefined ? cityGateNode('random-city', zoneCity) : null
    if (zoneCityGate !== null) return zoneCityGate
    if (notable && notable.length > 0 && rng() < roadPointOfInterestChance) {
      const poi = notable[Math.floor(rng() * notable.length)]
      return (randomCityNodes.has(poi) ? cityGateNode('random-city', poi) : null) ?? poi
    }
    const city = playerCityByZone.get(zoneId)
    const gate = city !== undefined ? cityGateNode('city-spawner', city) : null
    return gate ?? zoneAnchorNode.get(zoneId) as number
  }
  const ROAD_AVOIDANCE_RADIUS = 4
  const ROAD_BORDER_RADIUS = 4
  const ROAD_ISOLATED_PENALTY = 25
  /** Road cost 1, 2 and 3 tiles from an elevation wall tile (144, 55, 13). */
  const ROAD_WALL_COSTS = [144, 55, 13] as const
  const ROAD_BORDER_PENALTY = 2
  const ROAD_FOREIGN_ZONE_PENALTY = 6
  const ROAD_AVOIDANCE_STRENGTH = 1.5
  // `smoothPath`'s own window was a flat 12 tiles — real ASCII-rendered
  // comparison (a follow-up user report: "roads end up fairly straight and
  // unorganic... they were much better earlier") found that window
  // aggressively flattens the INTENDED sine-wave curve, not just genuine
  // local zigzag noise — at the default wavelength (50) it collapsed a
  // real multi-bend S-curve down to a single long L-turn, and pushing
  // `roadWindingWavelength` even lower (for MORE visible winding) made no
  // difference at all, since window=12 flattened that even harder. Scaling
  // the window down with wavelength (a real fraction of one wave's own
  // quarter-period, not an arbitrary constant) lets `roadWindingWavelength`
  // actually control the visible result, while still cleaning up real
  // short zigzags the same way it always did.
  const roadSmoothWindow = Math.max(4, Math.round(roadWindingWavelength / 10))
  let unroutableEdges = 0
  // Built-in layouts: one skip roll per KIND of edge — the two zones' kind/
  // role (player, between, inner, center, pocket) plus, for two different
  // kinds, which way round the map the edge turns — so equivalent edges of
  // every player share a roll in every layout (issue #254), and a player's
  // two ring sides can still differ.
  const edgeSkipSeed = Math.floor(rng() * 0x7fffffff)
  const edgeSkipRolls = new Map<string, number>()
  const edgeKindOf = (id: number): string => {
    const z = graph.zones[id]
    return z.kind === 'player' ? 'player' : (z.role ?? 'between')
  }
  const edgeSkipRoll = (a: number, b: number): number => {
    let [p, q] = [a, b]
    if (edgeKindOf(p) > edgeKindOf(q)) [p, q] = [q, p]
    let key = `${edgeKindOf(p)}-${edgeKindOf(q)}`
    if (edgeKindOf(p) !== edgeKindOf(q) && centers[p] && centers[q]) {
      const cx = sizeX / 2
      const cz = sizeZ / 2
      const cross = (centers[p].x - cx) * (centers[q].z - cz) - (centers[p].z - cz) * (centers[q].x - cx)
      key += cross >= 0 ? '-cw' : '-ccw'
    }
    let roll = edgeSkipRolls.get(key)
    if (roll === undefined) {
      let hash = edgeSkipSeed
      for (let i = 0; i < key.length; i++) hash = (Math.imul(hash, 31) + key.charCodeAt(i)) >>> 0
      roll = createSeededRng(hash % 0x7fffffff || 1)()
      edgeSkipRolls.set(key, roll)
    }
    return roll
  }
  // Islands: a real, hard rule (zone-islands.ts's own header comment has
  // the full story) — an island is reachable ONLY by portal, never a road,
  // regardless of the separate `usePortals` bonus-shortcut toggle. Every
  // zone-graph edge touching an island is a CANDIDATE portal connection,
  // but `selectIslandConnections` reduces that down to the real minimum
  // each island actually needs (1 normally, 2 for a "large" one — a real
  // user report that naively portaling every candidate edge left small
  // islands with 4+ portal objects) while a real connectivity check keeps
  // the whole zone graph from ever fragmenting (see that function's own
  // doc comment for why a naive "1 per island" rule alone isn't safe on a
  // ring topology).
  // "Large" is relative to what THIS generation actually produced (the
  // average island landmass size this run), not a fixed fraction of the
  // whole map — a fixed map-wide percentage miscalibrated badly across
  // player counts/map sizes in real testing (at typical settings on a
  // modest player count, EVERY island's own landmass already exceeded a
  // naive "5% of the whole map" bar, so nearly every island got 2 portals
  // instead of the intended "usually 1, occasionally 2" split). Only an
  // island MEANINGFULLY bigger than this run's own typical one gets 2.
  const islandSizes = [...islandLandmassByZone.values()].map((l) => l.length)
  const avgIslandSize = islandSizes.length > 0 ? islandSizes.reduce((sum, n) => sum + n, 0) / islandSizes.length : 0
  const desiredPortalCount = (zoneId: number): number => ((islandLandmassByZone.get(zoneId)?.length ?? 0) > avgIslandSize * 1.5 ? 2 : 1)
  const selectedPortalEdges = new Set(
    selectIslandConnections(graph.zones, graph.edges, islandZoneIds, desiredPortalCount).map(([a, b]) => `${a}:${b}`),
  )
  const islandGotPortal = new Set<number>()
  const islandPortalNodesByZone = new Map<number, number[]>()
  const addIslandPortalNode = (zoneId: number, node: number): void => {
    const list = islandPortalNodesByZone.get(zoneId)
    if (list) list.push(node)
    else islandPortalNodesByZone.set(zoneId, [node])
  }
  let islandPortalColorIndex = 0
  const placeIslandPortal = (a: number, b: number): boolean => {
    const portalSid = PORTAL_SIDS[islandPortalColorIndex % PORTAL_SIDS.length]
    islandPortalColorIndex += 1
    const nodeA = tryPlace(portalSid, tilesByZone.get(a) ?? [], sizeX, sizeZ, catalogById, state, rng)
    const nodeB = tryPlace(portalSid, tilesByZone.get(b) ?? [], sizeX, sizeZ, catalogById, state, rng)
    if (nodeA === null || nodeB === null) return false
    const tempIdA = state.nextTempId++
    const tempIdB = state.nextTempId++
    portalPlacements.push({ tempId: tempIdA, sid: portalSid, node: nodeA })
    portalPlacements.push({ tempId: tempIdB, sid: portalSid, node: nodeB })
    portalAdjacency.set(tempIdA, tempIdB)
    portalAdjacency.set(tempIdB, tempIdA)
    if (islandZoneIds.has(a)) { islandGotPortal.add(a); addIslandPortalNode(a, nodeA) }
    if (islandZoneIds.has(b)) { islandGotPortal.add(b); addIslandPortalNode(b, nodeB) }
    return true
  }
  // Deduplicated by zone pair before this loop — a Stage 1 game-template
  // import can (and, confirmed on a real template, does) list more than one
  // raw connection between the same two zones (e.g. a real Portal
  // connection plus a separate "Pseudo" Proximity spring between the exact
  // same pair, presumably so the layout physics pulls them close AND a real
  // passage exists) — `graph.edges` legitimately contains both as parallel
  // tuples (harmless for `zoneDistanceMatrix`'s own BFS), but processing
  // the pair twice here would double-place whatever the first pass already
  // placed (confirmed: an early version of this loop placed 2 redundant
  // portal pairs for Crossroads.rmg.json's own single Portal connection).
  const seenEdgeKeys = new Set<string>()
  const roadCandidates: [number, number][] = []
  for (const [a, b] of graph.edges) {
    const dedupeKey = `${Math.min(a, b)}:${Math.max(a, b)}`
    if (seenEdgeKeys.has(dedupeKey)) continue
    seenEdgeKeys.add(dedupeKey)
    // Stage 1 game-template import: a connection the template itself
    // declared `connectionType: "Portal"` gets a portal unconditionally —
    // authored, not inferred from island/water status the way this
    // generator's own procedural islands mode works below. Empty
    // `templatePortalEdges` (no template imported) makes this a no-op.
    if (templatePortalEdges.has(`${Math.min(a, b)}:${Math.max(a, b)}`)) {
      placeIslandPortal(a, b)
      continue
    }
    // A template-declared connectivity-only edge (Proximity/GladiatorArena/
    // anything not road-flagged Direct) — real graph edge (zoneDistances
    // already reflects it), but nothing painted for it.
    if (templateUnpaintedEdges.has(`${Math.min(a, b)}:${Math.max(a, b)}`)) continue
    if (islandZoneIds.has(a) || islandZoneIds.has(b)) {
      // Only place a portal for edges `selectIslandConnections` actually
      // kept — every OTHER island-touching edge is real, deliberate
      // redundancy (the ring's own topology still lists it, but it's not
      // needed for connectivity once its island already has a portal
      // elsewhere) and gets neither a road nor a portal.
      if (selectedPortalEdges.has(`${a}:${b}`)) placeIslandPortal(a, b)
      continue
    }
    // Which of these edges get a road is decided after the loop (spanning tree).
    roadCandidates.push([a, b])
  }

  // Which zone connections get a road: a spanning tree over the zones that
  // hold a town (VCMI's CRoadRandomizer, road-edges.ts) — every town zone
  // is connected, no loops, no dead-end roads into empty zones. Edges
  // outside the tree are loops: kept only for a game template (it curated
  // its edges) or with chance `1 - roadFullConnectivityChance`, and only
  // between zones the tree already paved. The tie-break roll is shared by
  // every edge of the same kind (issue #254).
  const townZones = new Set<number>(playerCityByZone.keys())
  for (const node of randomCityNodes) townZones.add(zoneIdByNode[node])
  const roadSelection = selectRoadEdges(graph.zones.length, roadCandidates, townZones, edgeSkipRoll)
  const endpointByZone = new Map<number, number>()
  const endpointOf = (zoneId: number): number => {
    let node = endpointByZone.get(zoneId)
    if (node === undefined) { node = roadEndpointForZone(zoneId); endpointByZone.set(zoneId, node) }
    return node
  }
  // The cheapest route from `from` to `goal` (a tile, or a set of road tiles
  // to join), repairing a blocked case through elevation walls.
  const routeRoad = (from: number, goal: number | ReadonlySet<number>, costFn: (x: number, z: number) => number): number[] | null => {
    let path = shortestPath(sizeX, sizeZ, from, goal, state.blocked, costFn)

    // Water-partition repair: a real, user-reported "impossible case" —
    // large organic lakes (zone-water.ts, up to 60% of a zone's own tiles)
    // can, especially with several adjacent zones each rolling their own,
    // combine into a genuine full partition of the plain tile-adjacency
    // graph, leaving NO route between two zone anchors at all (confirmed:
    // a plain uniform-cost search fails too, not just the winding-cost
    // one — this isn't a cost-function artifact). Retrying with water
    // excluded from `blocked` almost always finds a route (mine/dwelling
    // footprints alone essentially never fully partition a zone graph
    // `zoneDistanceMatrix` already proved connected), and every water tile
    // that specific route needed gets reclaimed back to land — a real
    // "land bridge" carved exactly where required, rather than the road
    // crossing open water (CLAUDE.md's own standing rule this session
    // already fixed once: roads can never cross water).
    // Same repair, extended to elevation walls (a hill/valley whose ramps
    // happen not to cover the one crossing a route needed) — retrying with
    // BOTH water and elevation walls excluded at once, since either (or
    // both together) could be the real partition; a wall tile the repair
    // path used gets a ramp punched through it (climb=1, level UNCHANGED —
    // unlike water, there's no "flatten it back to land" equivalent for a
    // hill/valley, a ramp is the correct fix) instead of being reclaimed.
    // Water is deliberately NOT part of this retry any more (issue #251): it
    // used to reclaim the lake tiles a route crossed back to land, drawing a
    // road straight across the lake. Lakes now can't disconnect the map in
    // the first place (scatterZoneWater), so a road never needs to.
    if (!path && elevationWallNodesAll.size > 0) {
      const blockedWithoutWalls = new Set([...state.blocked].filter((n) => !elevationWallNodesAll.has(n)))
      const repairPath = shortestPath(sizeX, sizeZ, from, goal, blockedWithoutWalls, costFn)
      if (repairPath) {
        for (const node of repairPath) {
          if (elevationWallNodesAll.has(node)) {
            // A ramp is only ever legal on the LOWER side of the boundary
            // (isValidRampNode's real rule — MapGridDialog.tsx) — for a
            // valley wall tile (level -1) that's the tile itself; for a
            // hill wall tile (level 1) the ramp must go on the adjacent
            // level-0 tile instead, never on the elevated tile itself (no
            // real climbsMap===1 tile is ever found at level 1).
            const rampNode = levelsMapFinal[node] < 0 ? node : findAdjacentLevelZeroNode(node, sizeX, sizeZ, levelsMapFinal, state.blocked)
            elevationWallNodesAll.delete(node)
            if (rampNode !== null && climbsMapFinal[rampNode] !== 1) {
              climbsMapFinal[rampNode] = 1
              roadClimbChanges.push({ node: rampNode, climb: 1 })
            }
            state.blocked.delete(node)
          }
        }
        path = repairPath
      }
    }
    return path
  }
  // Keep each road inside the zones it runs through and off their borders:
  // a soft cost, so a road still crosses where it must (VCMI idea 3).
  const zoneBorderDistance = computeZoneBorderDistance(zoneIdByNode, sizeX, sizeZ, ROAD_BORDER_RADIUS)
  const confinementCost = (zones: ReadonlySet<number>): ((x: number, z: number) => number) =>
    createZoneConfinementCost(zoneIdByNode, zoneBorderDistance, sizeX, zones, ROAD_BORDER_RADIUS, ROAD_BORDER_PENALTY, ROAD_FOREIGN_ZONE_PENALTY)
  // Tiles behind a visitable object (the side away from its entrance — the
  // entrance faces lower z): a road running there passes the object without
  // being able to enter it, so routing avoids them (VCMI's areaIsolated).
  // Soft, so a road still goes through when nothing else is reachable.
  const isolatedNodes = new Set<number>()
  for (const obj of [...players, ...placements, ...portalPlacements]) {
    const cells = computeFootprintTiles(catalogById.get(obj.sid), obj.node % sizeX, Math.floor(obj.node / sizeX))
    if (!cells.some((c) => c.value === 2)) continue
    const footprint = new Set(cells.filter((c) => c.value !== 0).map((c) => c.z * sizeX + c.x))
    for (const c of cells) {
      if (c.value !== 1 || c.x < 0 || c.x >= sizeX || c.z + 1 >= sizeZ) continue
      const behind = (c.z + 1) * sizeX + c.x
      if (!footprint.has(behind)) isolatedNodes.add(behind)
    }
  }
  const isolatedCost = (x: number, z: number): number => (isolatedNodes.has(z * sizeX + x) ? ROAD_ISOLATED_PENALTY : 0)
  // Roads keep off the tiles beside an elevation wall: the rubble the game puts
  // there hides the road, and it looks cramped. The cost falls off with the
  // distance (8-neighbour steps) from the nearest wall tile, 1 to 3 tiles out.
  // A road straight out of a ramp (the line through it that crosses the level
  // change) is free of it, so a road still goes straight over a ramp.
  const wallCostByDistance = [0, ROAD_WALL_COSTS[0], ROAD_WALL_COSTS[1], ROAD_WALL_COSTS[2]]
  const wallDistance = new Uint8Array(sizeX * sizeZ)
  if (elevationWallNodesAll.size > 0) {
    let frontier = [...elevationWallNodesAll]
    for (let d = 1; d <= 3; d++) {
      const next: number[] = []
      for (const n of frontier) {
        const nx = n % sizeX
        const nz = Math.floor(n / sizeX)
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = nx + dx
            const z = nz + dz
            if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) continue
            const q = z * sizeX + x
            if (wallDistance[q] !== 0 || elevationWallNodesAll.has(q)) continue
            wallDistance[q] = d
            next.push(q)
          }
        }
      }
      frontier = next
    }
    for (let ramp = 0; ramp < climbsMapFinal.length; ramp++) {
      if (climbsMapFinal[ramp] !== 1) continue
      const rx = ramp % sizeX
      const rz = Math.floor(ramp / sizeX)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = rx + dx
        const z = rz + dz
        if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ || levelsMapFinal[z * sizeX + x] === levelsMapFinal[ramp]) continue
        // This neighbour is across the level change: the lane runs both ways along its axis.
        for (let k = -3; k <= 3; k++) {
          const lx = rx + dx * k
          const lz = rz + dz * k
          if (lx >= 0 && lx < sizeX && lz >= 0 && lz < sizeZ) wallDistance[lz * sizeX + lx] = 0
        }
      }
    }
  }
  const wallCost = (x: number, z: number): number => wallCostByDistance[wallDistance[z * sizeX + x]]
  // One leg of a road: winding + confinement (+ any extra) cost from `from`
  // to a tile or to the nearest tile of a set.
  const routeLeg = (from: number, goal: number | ReadonlySet<number>, zones: ReadonlySet<number>, extra?: (x: number, z: number) => number): number[] | null => {
    const aim = typeof goal === 'number' ? goal : nearestNode(goal, from, sizeX)
    if (aim === null) return null
    const windingCost = createWindingCost(sizeX, from, aim, rng, roadWindingAmplitude, 0.5, roadWindingWavelength)
    const confined = confinementCost(zones)
    return routeRoad(from, goal, (x, z) => windingCost(x, z) + confined(x, z) + isolatedCost(x, z) + wallCost(x, z) + (extra ? extra(x, z) : 0))
  }
  // The road for connection u—v as consecutive legs. The crossing is chosen
  // FIRST (choosePassage): one leg runs inside v from its endpoint to the
  // passage, the other inside u from the passage to `target` (u's endpoint, or
  // — joining — the nearest road laid so far), so the road crosses the
  // border exactly there and the gate lands where the connection puts it.
  // Tries the best three passages; with none usable (zones not adjacent, or legs blocked) the road
  // runs in one piece from v's endpoint to the target as before.
  const routeConnection = (u: number, v: number, join: boolean, extra?: (x: number, z: number) => number): number[][] | null => {
    // Joining stays in u: the nearest road tile of u itself (any road tile
    // only if u somehow has none), so the road doesn't detour through a third zone.
    const roadInU = join ? new Set([...roadNodes].filter((n) => zoneIdByNode[n] === u)) : null
    const target: number | ReadonlySet<number> = roadInU ? (roadInU.size > 0 ? roadInU : roadNodes) : endpointOf(u)
    const passages = choosePassages(zoneIdByNode, sizeX, sizeZ, tilesByZone.get(u) ?? [], u, v,
      zoneAnchorNode.get(u) as number, zoneAnchorNode.get(v) as number, (n) => !state.blocked.has(n), 3)
    for (const passage of passages) {
      const legV = routeLeg(endpointOf(v), passage[1], new Set([v]), extra)
      const legU = legV ? routeLeg(passage[0], target, new Set([u]), extra) : null
      if (legV && legU) return [legV, legU]
    }
    const whole = routeLeg(endpointOf(v), target, new Set([u, v]), extra)
    return whole ? [whole] : null
  }
  // Material means something: the main road (the town-to-town spanning tree)
  // is stone; side roads (loops, mine spurs) are dirt, or stone with
  // `stoneRoadChance`.
  const paintEdgeRoad = (a: number, b: number, legs: number[][], main: boolean): void => {
    // Each leg is smoothed on its own so smoothing can't move the crossing.
    const smoothed = legs.flatMap((leg) => smoothPath(leg, sizeX, state.blocked, roadSmoothWindow))
    roadPathsByEdge.set(`${a}:${b}`, smoothed)
    // A real template's own road material for this exact connection (issue
    // #210 second follow-up milestone — see rmg-template-import.ts's own
    // roadMaterialByEdgeKey doc comment) takes priority over the generic
    // stoneRoadChance roll; empty map (no template, or this specific edge
    // has no resolvable road entry) falls through.
    const templateMaterial = roadMaterialByEdgeKey.get(`${Math.min(a, b)}:${Math.max(a, b)}`)
    const roadId = templateMaterial ? (templateMaterial === 'Stone' ? 2 : 1) : (main || rng() < stoneRoadChance ? 2 : 1)
    for (const node of smoothed) { roadNodes.add(node); roadIdByNode.set(node, roadId) }
  }
  const networkZones = new Set<number>()
  // Tree edges, breadth-first: the first edge of a component runs between its
  // two endpoints; every later one starts at the new zone's endpoint and ends
  // at the NEAREST tile of the road laid so far, so roads branch and share
  // stretches instead of running side by side.
  for (const [u, v] of orderTreeEdges(roadSelection.tree, townZones)) {
    const legs = routeConnection(u, v, networkZones.has(u) && roadNodes.size > 0)
    if (legs) { paintEdgeRoad(u, v, legs, true); networkZones.add(u); networkZones.add(v) } else unroutableEdges += 1
  }
  // Loop edges: point to point, steering away from the roads already drawn.
  for (const [a, b] of roadSelection.extra) {
    if (!gameTemplateJson && !(networkZones.has(a) && networkZones.has(b) && edgeSkipRoll(a, b) < 1 - roadFullConnectivityChance)) continue
    const distanceField = computeRoadDistanceField(roadNodes, sizeX, sizeZ, ROAD_AVOIDANCE_RADIUS)
    const avoidanceCost = createRoadAvoidanceCost(distanceField, sizeX, ROAD_AVOIDANCE_RADIUS, ROAD_AVOIDANCE_STRENGTH)
    const legs = routeConnection(a, b, false, avoidanceCost)
    if (legs) paintEdgeRoad(a, b, legs, false)
    else unroutableEdges += 1
  }
  // Zones with no town and no road through them (VCMI's mines-only fallback):
  // their mines become road nodes on a local dirt network, each joining the
  // nearest road laid so far in the zone.
  for (const zone of graph.zones) {
    if (zone.kind !== 'neutral' || islandZoneIds.has(zone.id) || networkZones.has(zone.id) || townZones.has(zone.id)) continue
    const mineNodes = placements.filter((p) => MINE_SIDS_LOCAL.has(p.sid) && zoneIdByNode[p.node] === zone.id).map((p) => p.node)
    if (mineNodes.length < 2) continue
    const zoneRoad = new Set<number>([mineNodes[0]])
    for (const mine of mineNodes.slice(1)) {
      const path = routeLeg(mine, zoneRoad, new Set([zone.id]))
      if (!path) continue
      const smoothed = smoothPath(path, sizeX, state.blocked, roadSmoothWindow)
      for (const node of smoothed) { zoneRoad.add(node); roadNodes.add(node); roadIdByNode.set(node, 1) }
    }
  }
  // A template's roadless Direct connections: no road, but a guarded passage all the same. Without one the zones' walls shut them off
  // from each other and the accessibility pass later tears holes in the walls at random. A pair listed several times gets that many
  // passages (up to MAX_GATE_ONLY_PASSAGES), kept GATE_ONLY_SPACING tiles apart. Each is a straight corridor through the whole wall band.
  const gatePaths: number[][] = []
  const gateCorridorNodes = new Set<number>()
  const gateReach = 2
  const gatesPerPair = new Map<string, number[][]>()
  for (const [a, b] of templateGateOnlyEdges) {
    const key = `${Math.min(a, b)}:${Math.max(a, b)}`
    const made = gatesPerPair.get(key) ?? []
    if (made.length >= MAX_GATE_ONLY_PASSAGES || islandZoneIds.has(a) || islandZoneIds.has(b)) continue
    const passages = choosePassages(zoneIdByNode, sizeX, sizeZ, tilesByZone.get(a) ?? [], a, b, zoneAnchorNode.get(a) as number, zoneAnchorNode.get(b) as number,
      (n) => !state.blocked.has(n) && !waterNodesAll.has(n), 400)
    let path: number[] | null = null
    for (const [inA, inB] of passages) {
      const dx = (inB % sizeX) - (inA % sizeX)
      const dz = Math.floor(inB / sizeX) - Math.floor(inA / sizeX)
      const x0 = inA % sizeX
      const z0 = Math.floor(inA / sizeX)
      const candidate: number[] = []
      for (let k = -gateReach; k <= 1 + gateReach; k++) {
        const x = x0 + dx * k
        const z = z0 + dz * k
        if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) { candidate.length = 0; break }
        const node = z * sizeX + x
        if (state.blocked.has(node) || waterNodesAll.has(node)) { candidate.length = 0; break }
        candidate.push(node)
      }
      if (candidate.length === 0) continue
      const apart = made.every((other) => Math.abs((other[gateReach] % sizeX) - x0) + Math.abs(Math.floor(other[gateReach] / sizeX) - z0) >= GATE_ONLY_SPACING)
      if (apart) { path = candidate; break }
    }
    if (!path) { unroutableEdges += 1; continue }
    made.push(path)
    gatesPerPair.set(key, made)
    gatePaths.push(path)
    for (const node of path) gateCorridorNodes.add(node)
  }
  if (unroutableEdges > 0) {
    logWarn(`Random map generation: ${unroutableEdges} zone connection(s) could not be routed at all — those two zones have no road between them (a genuine blocked-tile partition even after the water-repair pass; extremely crowded/watery map)`)
  }

  // Failsafe (a real user report: "I see islands with no portal at all") —
  // an island can end up here with zero portals if `selectIslandConnections`
  // gave it none of its own edges (should only happen if every one of its
  // edges was safely redundant, i.e. it already has a portal from THIS
  // pass — but guard against it anyway) or if its one selected edge's
  // `tryPlace` genuinely failed (no free tile on either side). Every
  // island MUST have at least one way in — try every other zone in the
  // whole map, nearest first, until one placement succeeds.
  for (const islandZoneId of islandZoneIds) {
    if (islandGotPortal.has(islandZoneId)) continue
    const candidates = graph.zones
      .map((z) => z.id)
      .filter((id) => id !== islandZoneId)
      .sort((x, y) => zoneDistances[islandZoneId][x] - zoneDistances[islandZoneId][y])
    let rescued = false
    for (const candidateId of candidates) {
      if (placeIslandPortal(islandZoneId, candidateId)) { rescued = true; break }
    }
    if (rescued) {
      logWarn(`Random map generation: zone ${islandZoneId} (an island) needed its failsafe portal — its own zone-graph edge(s) couldn't place one`)
    } else {
      logWarn(`Random map generation: zone ${islandZoneId} (an island) has NO portal anywhere on the map — it is completely unreachable. This is a genuinely degenerate case (every other zone's own tile pool was full)`)
    }
  }

  // Intra-island roads — cosmetic-only paths confined entirely to one
  // island's own landmass (surrounded by water, so `shortestPath` can't
  // escape it), independent of the inter-zone portal network above. Two
  // real user-requested gates: a hard minimum size (very small islands
  // never get one, regardless of the size-scaled chance below), and only
  // if the island actually has something worth reaching — a player
  // spawner (when `islandsIncludePlayerZones` allowed it) or a `random-
  // city` (Phase 2, this session). Chance scales with the island's own
  // size relative to this run's own average (`avgIslandSize`, already
  // computed above for portal-count calibration) — self-calibrating,
  // same precedent as that logic.
  const MIN_ISLAND_ROAD_TILES = 40
  for (const islandZoneId of islandZoneIds) {
    const islandTiles = islandLandmassByZone.get(islandZoneId) ?? []
    if (islandTiles.length < MIN_ISLAND_ROAD_TILES) continue
    const hasSpawner = players.some((p) => zoneIdByNode[p.node] === islandZoneId)
    const hasRandomCity = placements.some((p) => p.sid === 'random-city' && zoneIdByNode[p.node] === islandZoneId)
    if (!hasSpawner && !hasRandomCity) continue
    const chance = avgIslandSize > 0 ? Math.max(0, Math.min(1, islandTiles.length / (avgIslandSize * 2))) : 0
    if (rng() >= chance) continue
    const portalNodes = islandPortalNodesByZone.get(islandZoneId) ?? []
    let from: number | undefined
    let to: number | undefined
    if (portalNodes.length >= 2) { [from, to] = portalNodes }
    else if (portalNodes.length === 1) { from = portalNodes[0]; to = zoneAnchorNode.get(islandZoneId) }
    if (from === undefined || to === undefined || from === to) continue
    const windingCost = createWindingCost(sizeX, from, to, rng, roadWindingAmplitude, 0.5, roadWindingWavelength)
    const path = shortestPath(sizeX, sizeZ, from, to, state.blocked, windingCost)
    if (!path) continue
    const smoothed = smoothPath(path, sizeX, state.blocked, roadSmoothWindow)
    const roadId = rng() < stoneRoadChance ? 2 : 1
    for (const node of smoothed) { roadNodes.add(node); roadIdByNode.set(node, roadId) }
  }

  // Every city gets a road to its gate: a city-spawner / random-city with no
  // road tile next to an entrance cell gets a connector from the tile in
  // front of its entrance to the nearest road — or, with no road reachable,
  // to the nearest point of interest or neighbouring zone anchor.
  {
    const cities = [
      ...players.filter((p) => p.sid === 'city-spawner').map((p) => ({ sid: p.sid as string, node: p.node })),
      ...placements.filter((p) => p.sid === 'random-city').map((p) => ({ sid: p.sid, node: p.node })),
    ]
    // Only what a hero can't walk through: water, elevation walls and
    // objects' solid cells. Reserved approach tiles and entrance cells are
    // in state.blocked but walkable — a gate is often ringed by them —
    // so they're allowed, at a higher cost.
    const impassable = new Set<number>([...waterNodesAll, ...elevationWallNodesAll])
    for (const p of [...players, ...placements, ...portalPlacements]) {
      for (const c of computeFootprintTiles(catalogById.get(p.sid), p.node % sizeX, Math.floor(p.node / sizeX))) {
        if (c.value === 1 && c.x >= 0 && c.x < sizeX && c.z >= 0 && c.z < sizeZ) impassable.add(c.z * sizeX + c.x)
      }
    }
    const near = (n: number, x: number, z: number): boolean => Math.max(Math.abs((n % sizeX) - x), Math.abs(Math.floor(n / sizeX) - z)) <= 1
    const dist2 = (a: number, b: number): number => ((a % sizeX) - (b % sizeX)) ** 2 + (Math.floor(a / sizeX) - Math.floor(b / sizeX)) ** 2
    let unconnectedCities = 0
    for (const city of cities) {
      const cells = computeFootprintTiles(catalogById.get(city.sid), city.node % sizeX, Math.floor(city.node / sizeX))
      const footprint = new Set(cells.filter((c) => c.value !== 0).map((c) => c.z * sizeX + c.x))
      const entrances = cells.filter((c) => c.value === 2)
      if (entrances.length === 0) continue
      const hasRoad = entrances.some((e) => {
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (roadNodes.has((e.z + dz) * sizeX + e.x + dx)) return true
        return false
      })
      if (hasRoad) continue
      // Start in front of the gate (it's reserved, so blocked — shortestPath
      // never checks its start), else on the entrance itself.
      const start = cityGateNode(city.sid, city.node) ?? entrances[0].z * sizeX + entrances[0].x
      const zoneId = zoneIdByNode[city.node]
      const neighbourAnchors = graph.edges
        .filter(([a, b]) => a === zoneId || b === zoneId)
        .map(([a, b]) => zoneAnchorNode.get(a === zoneId ? b : a))
        .filter((n): n is number => n !== undefined && !islandZoneIds.has(zoneIdByNode[n]))
      const goals = [
        ...[...roadNodes].filter((n) => !near(n, city.node % sizeX, Math.floor(city.node / sizeX)) && !footprint.has(n)).sort((p, q) => dist2(start, p) - dist2(start, q)).slice(0, 3),
        ...roadPoiNodes.filter((n) => !footprint.has(n)).sort((p, q) => dist2(start, p) - dist2(start, q)).slice(0, 2),
        ...neighbourAnchors.sort((p, q) => dist2(start, p) - dist2(start, q)),
      ]
      let path: number[] | null = null
      for (const goal of goals) {
        const windingCost = createWindingCost(sizeX, start, goal, rng, roadWindingAmplitude, 0.5, roadWindingWavelength)
        const cost = (x: number, z: number): number => windingCost(x, z) + (state.blocked.has(z * sizeX + x) ? 3 : 0)
        path = shortestPath(sizeX, sizeZ, start, goal, impassable, cost)
        if (path && path.length > 1) break
        path = null
      }
      if (!path) { unconnectedCities += 1; continue }
      // Stop at the first existing road tile — the rest is already paved.
      const firstRoad = path.findIndex((n, i) => i > 0 && roadNodes.has(n))
      const trimmed = firstRoad > 0 ? path.slice(0, firstRoad + 1) : path
      const smoothed = smoothPath(trimmed, sizeX, impassable, roadSmoothWindow)
      const joined = roadIdByNode.get(smoothed[smoothed.length - 1])
      const roadId = joined ?? (rng() < stoneRoadChance ? 2 : 1)
      for (const node of smoothed) { if (!roadNodes.has(node)) { roadNodes.add(node); roadIdByNode.set(node, roadId) } }
    }
    if (unconnectedCities > 0) logWarn(`Random map generation: ${unconnectedCities} city/cities could not get a road to their entrance`)
  }

  // Mirrored map: the roads (and the ramps they needed) of the left half, plus their mirror images.
  const mirrorRoads = (): void => {
    if (!mirrored) return
    const kept = [...roadNodes].filter((node) => isLeftNode(node, sizeX)).map((node) => [node, roadIdByNode.get(node) ?? 1] as const)
    roadNodes.clear()
    roadIdByNode.clear()
    for (const [node, roadId] of kept) {
      for (const n of [node, mirrorNode(node, sizeX)]) { roadNodes.add(n); roadIdByNode.set(n, roadId) }
    }
    const climbs = mirrorChanges(roadClimbChanges, sizeX)
    roadClimbChanges.length = 0
    roadClimbChanges.push(...climbs)
  }
  mirrorRoads()
  if (roadClimbChanges.length > 0) block2 = paintClimbTiles(block2, roadClimbChanges)
  // Treasure and its guards, now that the roads are laid: road tiles count as
  // blocked, so no pile or guard lands on a road or is placed over it.
  await reportProgress(i18n.t('rmg.progress.placingTreasure'), 55)
  // Remembered so rivers, which may cross a road, don't see these as blocked.
  const roadOnlyBlocked = new Set<number>()
  for (const node of roadNodes) {
    if (!state.blocked.has(node)) { state.blocked.add(node); roadOnlyBlocked.add(node) }
  }
  const { templateContentZoneIds, mandatoryReport } = zonePopulator.populateTreasure()
  const unplaced = [...mandatoryReport].filter(([, row]) => row.placed < row.requested)
  if (unplaced.length > 0) logWarn(`Random map generation: template content without a spot or a placeable object: ${unplaced.map(([sid, row]) => `${sid} ${row.placed}/${row.requested}`).join(', ')}`)
  // populateZones' own minimum per-zone attempt count (player zones attempt exactly 3; neutral zones attempt 3 + extra treasure piles, which count as bonus, not a shortfall); concrete-squad guard slots count as filled, not skipped
  const skippedScatter = graph.zones.length * 3 - placements.length - concreteSquads.length
  if (skippedScatter > 0) {
    logWarn(`Random map generation: ${skippedScatter} scatter object(s) skipped — no free tile found in a crowded zone`)
  }
  // A road runs INTO the building it serves, as in hand-drawn maps: from the
  // road tile in front of an entrance it goes onto the entrance cell and one
  // solid cell behind it, instead of stopping at the door.
  for (const obj of [...players.filter((p) => p.sid === 'city-spawner'), ...placements.filter((p) => isNotableSid(p.sid))]) {
    const cells = computeFootprintTiles(catalogById.get(obj.sid), obj.node % sizeX, Math.floor(obj.node / sizeX))
      .filter((c) => c.value !== 0 && c.x >= 0 && c.x < sizeX && c.z >= 0 && c.z < sizeZ)
    const nodeOf = (c: { x: number; z: number }): number => c.z * sizeX + c.x
    const footprint = new Set(cells.map(nodeOf))
    const solid = new Set(cells.filter((c) => c.value === 1).map(nodeOf))
    if ([...solid].some((n) => roadNodes.has(n))) continue
    for (const entrance of cells.filter((c) => c.value === 2)) {
      const feeder = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][])
        .map(([dx, dz]): [number, number, number] => [dx, dz, (entrance.z - dz) * sizeX + entrance.x - dx])
        .find(([dx, dz, n]) => entrance.x - dx >= 0 && entrance.x - dx < sizeX && entrance.z - dz >= 0 && entrance.z - dz < sizeZ && !footprint.has(n) && roadNodes.has(n))
      if (!feeder) continue
      const [dx, dz, from] = feeder
      const straight = (entrance.z + dz) * sizeX + entrance.x + dx
      const inside = solid.has(straight) ? straight : [...solid].find((n) => Math.abs((n % sizeX) - entrance.x) + Math.abs(Math.floor(n / sizeX) - entrance.z) === 1)
      if (inside === undefined) continue
      const roadId = roadIdByNode.get(from) ?? 1
      for (const n of [nodeOf(entrance), inside]) { roadNodes.add(n); roadIdByNode.set(n, roadId) }
      break
    }
  }
  mirrorRoads() // the connectors above may have added road tiles on the right
  if (roadNodes.size > 0) {
    block2 = paintRoadTiles(block2, [...roadNodes].map((node) => ({ node, roadId: roadIdByNode.get(node) ?? 1 })))
  }

  // One natural river (zone-rivers.ts): from a mountain on a hill, over
  // one waterfall, downhill to a lake, the sea or the map edge — never
  // uphill, never across another hill or a ramp. Shape codes are the real
  // per-node connectivity bitmask river-shape.ts derives from sample maps;
  // the waterfall tile uses the game's own waterfall encoding.
  await reportProgress(i18n.t('rmg.progress.carvingRivers'), 62)
  let riverNodes = new Set<number>()
  const riverPaths: number[][] = []
  const riverMouths: number[] = []
  const riverMountainSpots: { node: number; biome: BiomeId; cluster?: number }[] = []
  // A river can end in a decorative pool of its zone's biome: 2×2 or 3×3, alone or in a cluster.
  const poolsByBiome = new Map<BiomeId, Record<2 | 3, string[]>>()
  const fuzzyPools = buildFuzzyObstaclePools(catalog.mapObjects)
  const fuzzyTrees = buildTreePools(catalog.mapObjects)
  for (const [biome, pool] of Object.entries(fuzzyPools)) {
    const bySize = (size: number): string[] => pool.pools.filter((sid) => catalogById.get(sid)?.sizeX === size && catalogById.get(sid)?.sizeZ === size)
    poolsByBiome.set(Number(biome) as BiomeId, { 2: bySize(2), 3: bySize(3) })
  }
  const riverPoolPlacements: ZonePlacement[] = []
  // Pools in the game's maps come in groups: of 426, a third have a neighbour touching them and a
  // small pool next to a big one is the commonest pair. A river-end pool gets 1-2 neighbours with
  // this chance, each at a gap of 0 (touching), 1, 2 or 3 tiles.
  const POOL_CLUSTER_CHANCE = 0.4
  const POOL_GAP_WEIGHTS = [0.55, 0.2, 0.15, 0.1]
  const placePoolNeighbours = (mainSid: string, mainAnchor: number, biome: BiomeId, riverTiles: ReadonlySet<number>): { sid: string; anchor: number }[] => {
    const placed: { sid: string; anchor: number }[] = []
    if (rng() >= POOL_CLUSTER_CHANCE) return placed
    const cellsOf = (sid: string, anchor: number): number[] =>
      computeFootprintTiles(catalogById.get(sid), anchor % sizeX, Math.floor(anchor / sizeX)).filter((c) => c.value !== 0).map((c) => c.z * sizeX + c.x)
    const taken = new Set<number>(cellsOf(mainSid, mainAnchor))
    const mainSize = catalogById.get(mainSid)?.sizeX === 2 ? 2 : 3
    const wanted = rng() < 0.25 ? 2 : 1
    const bySize = poolsByBiome.get(biome)
    if (!bySize) return placed
    for (let k = 0; k < wanted; k++) {
      // A small pool next to a big one is the commonest pair.
      const size: 2 | 3 = rng() < 0.55 ? (mainSize === 2 ? 3 : 2) : mainSize
      const sids = bySize[size]
      if (sids.length === 0) continue
      const roll = rng()
      let gap = 0
      for (let acc = 0, g = 0; g < POOL_GAP_WEIGHTS.length; g++) { acc += POOL_GAP_WEIGHTS[g]; if (roll < acc) { gap = g; break } }
      const sid = sids[Math.floor(rng() * sids.length)]
      const gapOf = (cells: number[]): number => {
        let best = 99
        for (const c of cells) for (const t of taken) best = Math.min(best, Math.max(Math.abs((c % sizeX) - (t % sizeX)), Math.abs(Math.floor(c / sizeX) - Math.floor(t / sizeX))) - 1)
        return best
      }
      const mx = mainAnchor % sizeX
      const mz = Math.floor(mainAnchor / sizeX)
      const candidates: number[] = []
      for (let az = mz - 7; az <= mz + 7; az++) {
        for (let ax = mx - 7; ax <= mx + 7; ax++) {
          if (ax < 1 || az < 1 || ax >= sizeX - 1 || az >= sizeZ - 1) continue
          const anchor = az * sizeX + ax
          const cells = cellsOf(sid, anchor)
          const ok = cells.every((q) => {
            const qx = q % sizeX
            const qz = Math.floor(q / sizeX)
            return qx >= 1 && qz >= 1 && qx <= sizeX - 2 && qz <= sizeZ - 2 && !riverTiles.has(q) && levelsMapFinal[q] === 0 && climbsMapFinal[q] === 0 &&
              !waterNodesAll.has(q) && !elevationWallNodesAll.has(q) && !roadNodes.has(q) && !state.blocked.has(q)
          })
          if (ok && gapOf(cells) === gap) candidates.push(anchor)
        }
      }
      while (candidates.length > 0) {
        const anchor = candidates.splice(Math.floor(rng() * candidates.length), 1)[0]
        if (tryPlaceAt(sid, anchor, sizeX, sizeZ, catalogById, state)) {
          placed.push({ sid, anchor })
          for (const c of cellsOf(sid, anchor)) taken.add(c)
          break
        }
      }
    }
    return placed
  }
  const riverTerrain: RiverTerrain = {
    sizeX, sizeZ, levels: levelsMapFinal, climbs: climbsMapFinal, water: waterNodesAll, blocked: { has: (n: number) => state.blocked.has(n) && !roadOnlyBlocked.has(n) },
    usedAnchors: state.usedAnchors, wallNodes: elevationWallNodesAll, roadNodes, riverNodes,
    sourceOk: (node: number) => {
      const biome = zoneBiome.get(zoneIdByNode[node])
      const sid = biome === undefined ? undefined : fuzzyPools[biome].mountains[0]
      if (!sid) return false
      const objectBiome = sidBiome(sid, catalogById)
      for (let oz = -1; oz <= 1; oz++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (violatesIsolation(objectBiome, state.tileBiome?.[node + oz * sizeX + ox])) return false
        }
      }
      return true
    },
    poolMouth: (anchor: number, size: 2 | 3) => {
      const biome = zoneBiome.get(zoneIdByNode[anchor])
      const sid = biome === undefined ? undefined : poolsByBiome.get(biome)?.[size][0]
      if (!sid) return false
      // The pool must not stand on ground its biome is isolated from (Snow, Sand, Lava).
      const objectBiome = sidBiome(sid, catalogById)
      for (let oz = -1; oz <= 1; oz++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (violatesIsolation(objectBiome, state.tileBiome?.[anchor + oz * sizeX + ox])) return false
        }
      }
      return true
    },
  }
  // The shape code painted on each river tile (waterfalls left out) — road bridges sit on straight ones.
  const riverShapeByNode = new Map<number, number>()
  const paintRiver = (route: RiverRoute): void => {
    for (const node of route.path) riverNodes.add(node)
    for (const node of route.widening ?? []) riverNodes.add(node)
    // The river runs on into the water: those tiles count as river for the
    // land tiles' shape codes.
    for (const { node } of route.mouthWater ?? []) riverNodes.add(node)
    const changes = [...route.path, ...(route.widening ?? []), ...(route.joinsAt !== undefined ? [route.joinsAt] : [])].map((node, i) => {
      if (i === route.waterfallIndex) return { node, s: waterfallShapeCode(node, route.path[i - 1], sizeX), isWaterfall: true }
      const { dirs } = classifyRiverNode(node, riverNodes, sizeX, sizeZ)
      return { node, s: deriveRealShapeCode(dirs) }
    })
    for (const { node, upstream } of route.mouthWater ?? []) changes.push({ node, s: waterfallShapeCode(node, upstream, sizeX), isWaterfall: true })
    for (const change of changes) {
      if ('isWaterfall' in change) riverShapeByNode.delete(change.node)
      else riverShapeByNode.set(change.node, change.s)
    }
    block2 = paintRiverTiles(block2, changes)
  }
  // How many: each land zone adds one river with the tuning's chance.
  const riverChance = tuning.rivers?.chancePerZone ?? DEFAULT_RIVER_CHANCE_PER_ZONE
  const riverMeander = tuning.rivers?.meander ?? DEFAULT_RIVER_MEANDER
  const riverClearance = tuning.rivers?.cliffClearance ?? DEFAULT_RIVER_CLIFF_CLEARANCE
  const riverWidening = tuning.rivers?.mouthWidening ?? DEFAULT_RIVER_MOUTH_WIDENING
  const riverConfluence = tuning.rivers?.confluenceChance ?? DEFAULT_RIVER_CONFLUENCE_CHANCE
  // (A mirrored map has no rivers yet: their shape codes are not mirrored.)
  const riverCount = mirrored ? 0 : graph.zones.filter((z) => !islandZoneIds.has(z.id) && rng() < riverChance).length
  carveRivers(riverTerrain, riverCount, rng, riverMeander, (route) => {
    riverPaths.push(route.path)
    if (route.poolAnchor !== undefined && route.poolSize !== undefined) {
      const biome = zoneBiome.get(zoneIdByNode[route.poolAnchor]) as BiomeId
      const sids = poolsByBiome.get(biome)?.[route.poolSize] ?? []
      const sid = sids[Math.floor(rng() * sids.length)]
      if (sid && tryPlaceAt(sid, route.poolAnchor, sizeX, sizeZ, catalogById, state)) {
        const riverTiles = new Set([...route.path, ...(route.widening ?? []), ...(route.mouthWater ?? []).map((w) => w.node)])
        const pools = [{ sid, anchor: route.poolAnchor }, ...placePoolNeighbours(sid, route.poolAnchor, biome, riverTiles)]
        for (const p of pools) riverPoolPlacements.push({ tempId: state.nextTempId++, sid: p.sid, node: p.anchor, rotation: decorRotation(p.sid, catalogById, rng) })
        // Pools in the game's maps are always ringed by trees, grass, rocks...; the river's own tiles stay free.
        for (const p of pools) {
          addPoolSurround(p.sid, p.anchor, sizeX, sizeZ, fuzzyPools[biome], fuzzyTrees[biome].obstacles, catalogById, state, rng, riverPoolPlacements, riverTiles)
        }
      }
    }
    // A river ending at a tributary join has no mouth.
    if (route.joinsAt === undefined) riverMouths.push(route.path[route.path.length - 1])
    paintRiver(route)
    if (route.waterfallIndex !== null || route.mountainSource) {
      const biome = zoneBiome.get(zoneIdByNode[route.path[0]])
      // A river on level ground starts at a cluster of 2-3 mountains, a hill river at one.
      if (biome !== undefined) riverMountainSpots.push({ node: route.path[0], biome, cluster: route.mountainSource ? 2 + Math.floor(rng() * 2) : 1 })
    }
  }, (n) => graph.zones[zoneIdByNode[n]]?.kind === 'neutral', riverClearance, riverWidening, riverConfluence)

  // Intra-island rivers — same size-scaled chance as intra-island roads
  // above, but no "needs a city" gate (a purely decorative water feature
  // crossing the island, not a connection to anything) and its own
  // endpoints: a cheap approximate-diameter pair within the island's own
  // tile list (pick a random tile, find the island tile farthest from it,
  // then the tile farthest from THAT one — two linear passes, good enough
  // for a decorative path, not a real shortest-path/farthest-pair search).
  const MIN_ISLAND_RIVER_TILES = 40
  const farthestIslandTile = (from: number, tiles: number[]): number => {
    const fx = from % sizeX, fz = Math.floor(from / sizeX)
    let best = tiles[0]
    let bestDist = -1
    for (const n of tiles) {
      const nx = n % sizeX, nz = Math.floor(n / sizeX)
      const d = (nx - fx) ** 2 + (nz - fz) ** 2
      if (d > bestDist) { bestDist = d; best = n }
    }
    return best
  }
  for (const islandZoneId of islandZoneIds) {
    const islandTiles = islandLandmassByZone.get(islandZoneId) ?? []
    if (islandTiles.length < MIN_ISLAND_RIVER_TILES) continue
    const chance = avgIslandSize > 0 ? Math.max(0, Math.min(1, islandTiles.length / (avgIslandSize * 2))) : 0
    if (riverChance <= 0 || rng() >= chance) continue
    const seed = islandTiles[Math.floor(rng() * islandTiles.length)]
    const riverFrom = farthestIslandTile(seed, islandTiles)
    const riverTo = farthestIslandTile(riverFrom, islandTiles)
    if (riverFrom === riverTo) continue
    // Level ground only, like the lowland main river.
    const route = routeRiver({ ...riverTerrain, cliffClearance: riverClearance }, riverFrom, null, (n) => n === riverTo, 2, rng, 0, riverMeander)
    if (route) paintRiver(route)
  }

  // Road/river tiles join `state.blocked` here (water already did, right
  // after it was painted above) — a real bug found this session's own
  // validation sweep: `scatterZoneObstacles`'s `excludedNodes` only ever
  // filtered a CANDIDATE's anchor tile before the anchor was even chosen,
  // so a multi-tile obstacle (a real mountain/tree-cluster footprint, not a
  // 1-tile placeholder) could still land with a NON-anchor cell overlapping
  // a road/river tile — confirmed on a real generated map (dead_shadowy_
  // hill, mountain_lava_big_2, dirt_rock_1, and others, each with an
  // off-road anchor but an on-road secondary cell). Adding these nodes to
  // `state.blocked` itself makes `tryPlaceAt`'s own existing full-footprint
  // check (already used for every other collision kind) cover this too,
  // rather than adding a second parallel check. Deliberately doesn't affect
  // the road/river computation above (each already ran before this point).
  for (const node of roadNodes) state.blocked.add(node)
  for (const node of gateCorridorNodes) state.blocked.add(node)
  for (const node of riverNodes) state.blocked.add(node)
  // Bridges where a road crosses a straight river.
  const bridgePlacements = placeRoadBridges({ sizeX, sizeZ, roadNodes, roadIdByNode, riverShapeByNode, waterNodes: waterNodesAll, catalogById, state })

  // Empty land specks cut off inside water (issue #248) — runs after roads/
  // rivers (so a road's own land bridge is never flooded) and before any
  // decoration/fauna placement (nothing can be standing on a speck yet).
  {
    const occupied = new Set<number>([...state.blocked, ...state.usedAnchors, ...roadNodes, ...riverNodes, ...zoneAnchorNode.values()])
    const specks = findEmptyLandSpecks(sizeX, sizeZ, waterNodesAll, occupied, levelsMapFinal, climbsMapFinal)
    if (specks.length > 0) {
      const changes = specks.map((node) => {
        const x = node % sizeX
        const z = Math.floor(node / sizeX)
        let waterId = 1
        for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
          const w = waterMapFinal[nz * sizeX + nx]
          if (w) { waterId = w; break }
        }
        return { node, waterId }
      })
      block2 = paintWaterTiles(block2, changes)
      block2 = paintLevelTiles(block2, changes.map(({ node }) => ({ node, level: -1 })))
      for (const { node, waterId } of changes) {
        waterMapFinal[node] = waterId
        levelsMapFinal[node] = -1
        waterNodesAll.add(node)
        state.blocked.add(node)
        state.usedAnchors.add(node)
      }
    }
  }

  // Guarded zone boundaries (issue #210 Milestone 6) — runs BEFORE the
  // density-based interior obstacle scattering below so its own wall
  // placements claim their border tiles first; `scatterZoneObstacles`'s own
  // `tryPlaceAt` collision check then naturally skips them, same as any
  // other already-placed object. See zone-boundary.ts's own header comment
  // for the full design; a no-op (empty results) when `boundaryGuardStrength`
  // is `'none'` (the default).
  await reportProgress(i18n.t('rmg.progress.fortifyingBoundaries'), 68)
  const boundaryResult = fortifyZoneBoundaries({
    sizeX, sizeZ, zones: graph.zones, zoneIdByNode, zoneBiome,
    roadPaths: [...roadPathsByEdge.values(), ...gatePaths, ...riverPaths],
    pathScale: [...roadPathsByEdge.keys()].map((k) => options.guardScale?.byEdge[k] ?? 1),
    zoneScale: options.guardScale?.byZone,
    zoneDistances, catalogById, mapObjects: catalog.mapObjects,
    catalog, objectVariety, strength: boundaryGuardStrength, state, rng,
    islandZoneIds, waterNodes: waterNodesAll, symmetricZones: !gameTemplateJson,
    difficulty: difficultyValues,
  })

  // Obstacle scattering — fills whatever each zone has left over, sharing
  // the same collision state so it never overlaps a real object, a road,
  // the river, or the water.
  await reportProgress(i18n.t('rmg.progress.scatteringObstacles'), 73)
  const { densityByZone, ambientPickupByZone } = deriveObstacleOverrides(zoneLayoutByZoneId)
  // Real distance-to-road field (issue #224) — only computed when actually
  // needed; `roadNodes` is already fully populated and painted by this
  // point (road-painting stage above), same source zone-decoration.ts's own
  // doc comment expects.
  const roadDistanceField = decorationRoadDecayStrength > 0 && roadNodes.size > 0
    ? computeRoadDistanceField(roadNodes, sizeX, sizeZ, 30)
    : undefined
  // Trees and mountains fence in the map edge, like the game's own maps.
  const edgeFramePlacements = scatterEdgeFrame({
    sizeX, sizeZ, zoneIdByNode, zoneBiome, catalogById, mapObjects: catalog.mapObjects, state,
    waterNodes: waterNodesAll, walkableNodes: new Set([...roadNodes, ...riverNodes]), rng,
    strength: tuning.edges?.frame ?? DEFAULT_EDGE_FRAME, rmgEnvironmentAssets: catalog.rmgEnvironmentAssets,
  })
  // Trees beside wood mines, rock beside ore (and half the gold) mines, placed
  // before the random scenery so they get the tiles next to each mine first.
  const mineSurroundPlacements = scatterMineSurroundings({
    sizeX, sizeZ, mines: placements.filter((p) => MINE_SIDS_LOCAL.has(p.sid)), zoneBiome, zoneIdByNode, catalogById,
    mapObjects: catalog.mapObjects, state, rng,
  })
  const obstaclePlacements = edgeFramePlacements.concat(riverPoolPlacements, bridgePlacements, mineSurroundPlacements, scatterZoneObstacles({
    sizeX, sizeZ, zones: graph.zones, centers, tilesByZone, zoneBiome, catalogById,
    mapObjects: catalog.mapObjects, excludedNodes: new Set([...roadNodes, ...riverNodes, ...waterNodesAll]), state, rng,
    density: obstacleDensity, densityByZone, densityScale: obstacleScale, ambientPickupByZone,
    roadDistanceField, roadDecayStrength: decorationRoadDecayStrength, coOccurrenceStrength: decorationCoOccurrenceStrength,
    levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, elevationDecayStrength: decorationElevationDecayStrength,
    rmgEnvironmentAssets: catalog.rmgEnvironmentAssets,
    forcedMountainSpots: riverMountainSpots, walkableNodes: new Set([...roadNodes, ...riverNodes]),
  }))
  // Water mountains, mostly on the water beside land (water-mountains.ts). They follow the obstacle density: none when scenery is off.
  if (obstacleDensity !== 0) {
    obstaclePlacements.push(...scatterWaterMountains({
      sizeX, sizeZ, catalog, waterNodes: waterNodesAll, occupied: new Set([...[...state.blocked].filter((n) => !waterNodesAll.has(n)), ...roadNodes, ...riverNodes, ...obstaclePlacements.map((p) => p.node)]), rng, nextTempId: () => state.nextTempId++,
    }))
    // Water is already blocked in the state, so the footprints are kept from the fish and anything else that anchors on water later.
    for (const p of obstaclePlacements) {
      if (!p.sid.startsWith('mountain_water')) continue
      for (const cell of computeFootprintTiles(catalogById.get(p.sid), p.node % sizeX, Math.floor(p.node / sizeX))) state.usedAnchors.add(cell.z * sizeX + cell.x)
    }
  }

  // Resources and items still standing bare after all the scenery get a little (zone-companions.ts); sparse, and never on or beside an entrance.
  const artifactSidSet = new Set(collectArtifactSids(catalog))
  const companionExcluded = new Set([...roadNodes, ...riverNodes, ...waterNodesAll])
  if (obstacleDensity !== 0) {
    obstaclePlacements.push(...scatterCompanions({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, catalog, catalogById, state, rng, excludedNodes: companionExcluded,
      decorationNodes: sceneryAnchorNodes(obstaclePlacements, catalogById),
      anchors: placements.filter((p) => { const c = guardCategoryOf(p.sid, artifactSidSet); return c === 'resource' || c === 'artifact' }).map((p) => ({ sid: p.sid, node: p.node })),
    }))
  }

  // Dedicated interactable scatter (issue #237 parts 1/2) — runs after
  // obstacles so it only fills tiles obstacles left free, same collision
  // state. See zone-interactables.ts's own header comment for why this is
  // independent of (not layered onto) `treasureDensity`'s own interactable
  // share.
  // What each zone already holds, so the scatter respects a game template's per-zone caps.
  const zoneOfNode = new Map<number, number>()
  for (const [zoneId, nodes] of tilesByZone) for (const node of nodes) zoneOfNode.set(node, zoneId)
  const zoneObjectCounts = new Map<number, Map<string, number>>()
  for (const p of placements) {
    const zoneId = zoneOfNode.get(p.node)
    if (zoneId === undefined) continue
    const counts = zoneObjectCounts.get(zoneId) ?? new Map<string, number>()
    counts.set(p.sid, (counts.get(p.sid) ?? 0) + 1)
    zoneObjectCounts.set(zoneId, counts)
  }
  const interactablePlacements = scatterZoneInteractables({
    sizeX, sizeZ, zones: graph.zones, tilesByZone, catalogById,
    excludedNodes: new Set([...roadNodes, ...riverNodes, ...waterNodesAll]), state, rng, riverNodes,
    density: interactableDensity, disabledInteractableSids: disabledInteractableSidSet, symmetricZones: !gameTemplateJson,
    rarity: buildInteractableRarity(catalog, tuning.interactables?.weightBySid, powerAwareInteractables),
    pandoraChancePerNeutralZone: includePandoraBox ? PANDORA_CHANCE_PER_NEUTRAL_ZONE : 0,
    skipZoneIds: templateContentZoneIds,
    zoneCaps: new Map([...contentCountLimitsByZoneId].map(([zoneId, rows]) => [zoneId, new Map(rows.map((r) => [r.sid, r.maxCount]))])),
    zoneCounts: zoneObjectCounts,
  })

  // Ambient animal/fx decoration (issue #210 follow-up) — real-map-
  // calibrated density, see zone-fauna.ts's own header comment. Runs after
  // obstacles so it only fills tiles obstacles left free; every placement
  // is non-blocking, so this can never introduce a new reachability or
  // water-isolation problem for anything else.
  await reportProgress(i18n.t('rmg.progress.addingWildlife'), 78)
  const faunaPlacements = scatterZoneFauna({
    sizeX, sizeZ, zones: graph.zones, tilesByZone, zoneBiome, waterNodes: waterNodesAll, catalogById,
    mapObjects: catalog.mapObjects, excludedNodes: new Set([...roadNodes, ...riverNodes]), state, rng,
  })

  // Beaches (user-requested) — runs here specifically because `waterNodesAll`
  // is in its final, fully-repaired state by this point (the road-partition
  // water-reclaim repair above has already run) — see zone-beaches.ts's own
  // header comment for the full design.
  const taggedObjectBiome = new Map<number, number>()
  for (const placement of [...placements, ...obstaclePlacements, ...interactablePlacements, ...faunaPlacements, ...portalPlacements, ...boundaryResult.wallPlacements]) {
    const biome = sidBiome(placement.sid, catalogById)
    if (biome === null) continue
    // Every cell of the footprint, not just the anchor: a beach must not turn
    // the ground under part of a mountain or hill into Sand.
    for (const cell of computeFootprintTiles(catalogById.get(placement.sid), placement.node % sizeX, Math.floor(placement.node / sizeX))) {
      if (cell.x >= 0 && cell.x < sizeX && cell.z >= 0 && cell.z < sizeZ) taggedObjectBiome.set(cell.z * sizeX + cell.x, biome)
    }
  }
  const beachResult = scatterBeaches({ sizeX, sizeZ, waterNodes: waterNodesAll, zoneIdByNode, zoneBiome, tileBiome, taggedObjectBiome, catalogById, state, rng })
  if (beachResult.terrainChanges.length > 0) block2 = paintTerrainTiles(block2, beachResult.terrainChanges)
  // Later placements (river banks, guards) must see the beach sand.
  if (state.tileBiome) for (const change of beachResult.terrainChanges) state.tileBiome[change.node] = change.biomeId

  // Water tiles that already hold something (a water mountain, a bridge, a road, a river): weed and reeds stay off them.
  const waterTaken = new Set<number>([...roadNodes, ...riverNodes])
  for (const placement of [...placements, ...obstaclePlacements, ...interactablePlacements, ...bridgePlacements, ...boundaryResult.wallPlacements]) {
    for (const cell of computeFootprintTiles(catalogById.get(placement.sid), placement.node % sizeX, Math.floor(placement.node / sizeX))) {
      if (cell.value !== 0 && cell.x >= 0 && cell.x < sizeX && cell.z >= 0 && cell.z < sizeZ) waterTaken.add(cell.z * sizeX + cell.x)
    }
  }

  // River banks — walkable stones and tufts in clumps along every river, plus the water plants at river mouths.
  const bankPlacements = scatterRiverBanks({
    sizeX, sizeZ, riverNodes, excludedNodes: new Set([...roadNodes, ...waterNodesAll]), zoneIdByNode, zoneBiome, catalogById, state, rng,
    density: tuning.rivers?.bankDecoration ?? DEFAULT_RIVER_BANK_DENSITY,
    mouthNodes: riverMouths, waterNodes: waterNodesAll, waterTaken,
  })
  // Weed and reeds in the water along the other shorelines too; counted with the bank decoration from here on.
  bankPlacements.push(...scatterCoastMarsh({
    sizeX, sizeZ, waterNodes: waterNodesAll, excludedNodes: new Set([...roadNodes, ...riverNodes]), zoneIdByNode, zoneBiome, catalogById, taken: waterTaken,
    nextTempId: () => state.nextTempId++, rng,
  }))

  // Proximity guards — LAST of the object passes, so every guardable object
  // exists: zone population's mines/dwellings/resources/artifacts AND the
  // interactables pass's objects. Each one rolls its tuned chance (per sid,
  // else category, else `squadDensity`) and the guard stands on the tile
  // `tryPlaceAt` reserved in front of its entrance (kept free of water,
  // cliffs, walls, rivers and solid objects since), blocking it. Objects
  // `populateZones` already decided (neutral mines, guarded treasure, neutral
  // cities — `decidedNodes`) are skipped. Runs before the reachability pass
  // below so that pass sees the guards.
  await reportProgress(i18n.t('rmg.progress.placingGuards'), 82)
  const playerZoneIds = graph.zones.filter((z) => z.kind === 'player').map((z) => z.id)
  const proximityGuards = scatterProximityGuards({
    sizeX, sizeZ, placements, zoneIdByNode, zoneBiome, zoneDistances, playerZoneIds,
    catalogById, catalog, objectVariety, squadDensity, state, rng, symmetricZones: !gameTemplateJson,
    difficulty: difficultyValues,
    guardTuning: tuning.guards,
    decidedNodes,
    laterPlacements: interactablePlacements,
    loneGuardChance: gameTemplateJson ? 0 : tuning.guards.loneGuardChancePerZone ?? DEFAULT_LONE_GUARD_CHANCE,
  })

  // Guards that stand alone get a little scenery too; decorative, so the reachability pass below may still remove one.
  if (obstacleDensity !== 0) {
    obstaclePlacements.push(...scatterCompanions({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, catalog, catalogById, state, rng, excludedNodes: companionExcluded,
      decorationNodes: sceneryAnchorNodes([...obstaclePlacements, ...faunaPlacements, ...bankPlacements, ...beachResult.placements], catalogById),
      anchors: [...proximityGuards.guardPlacements, ...proximityGuards.concreteSquads].map((p) => ({ sid: p.sid, node: p.node, single: true })),
    }))
  }

  // Reachability guarantee (issue #210's "connectivity-guaranteeing terrain
  // carving" milestone item) — reuses the H3-import accessibility pass
  // verbatim rather than inventing a second flood-fill repair algorithm.
  // Obstacle placements are marked decorative (deletable if they seal off a
  // real target); every dwelling/mine/guard/item/spawner is not, so the
  // pass can only ever nudge one of those, never delete it.
  const objectGroups = new Map<string, ObjectPlacementGroup>([[playerSpawnerSid, spawnerGroup]])
  const tempIdToPlacement = new Map<number, ZonePlacement>()
  const decorativeIds = new Set<number>()
  const allConcreteSquads = [...concreteSquads, ...boundaryResult.concreteSquads, ...proximityGuards.concreteSquads]
  // Backstop for biome isolation (biome-isolation.ts): every placement path
  // already refuses a violating spot in `tryPlaceAt`, so this should drop
  // nothing; it keeps a future path (or a late terrain repaint) from leaking.
  if (state.tileBiome) {
    const tileBiomeFinal = state.tileBiome
    let dropped = 0
    for (const list of [obstaclePlacements, faunaPlacements, bankPlacements, beachResult.placements]) {
      for (let i = list.length - 1; i >= 0; i--) {
        if (violatesIsolationFor(list[i].sid, sidBiome(list[i].sid, catalogById), tileBiomeFinal[list[i].node], state.isolationExceptions)) { list.splice(i, 1); dropped++ }
      }
    }
    if (dropped > 0) logWarn(`Random map generation: dropped ${dropped} decoration(s) that broke biome isolation`)
  }
  // Plug every gap left in the zone walls, now that all objects are down. A mirrored map copies its left half and seals its borders itself.
  if (!mirrored && boundaryGuardStrength !== 'none') {
    const placedNow = [...placements, ...obstaclePlacements, ...interactablePlacements, ...faunaPlacements, ...beachResult.placements, ...bankPlacements, ...portalPlacements, ...boundaryResult.wallPlacements, ...boundaryResult.guardPlacements, ...proximityGuards.guardPlacements]
    const solid = buildBlockedTileSet({
      sizeX, sizeZ, levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal,
      placedObjects: placedNow.map((p) => ({ key: '', type: 0, id: p.tempId, sid: p.sid, x: p.node % sizeX, z: Math.floor(p.node / sizeX), node: p.node, rotation: p.rotation ?? 0 }) as PlacedObject),
    }, catalog)
    for (const squad of allConcreteSquads) solid.add(squad.node)
    const borderKeepOpen = new Set([...boundaryResult.gateNodes, ...roadNodes, ...gateCorridorNodes, ...riverNodes])
    boundaryResult.wallPlacements.push(...sealBoundaryBand({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects: catalog.mapObjects, catalogById,
      isBlocked: (node) => solid.has(node),
      keepOpen: borderKeepOpen,
      importantNodes: new Set([...placements, ...bankPlacements, ...portalPlacements, ...interactablePlacements, ...boundaryResult.guardPlacements, ...proximityGuards.guardPlacements].map((p) => p.node).concat(allConcreteSquads.map((s) => s.node))),
      islandZoneIds, state, rng,
    }))
    // The rings around the sealed core (zone-border-bands.ts): scenery only, so a gap is never a leak; the accessibility pass may delete one that shuts a target in.
    boundaryResult.wallPlacements.push(...placeBorderScenery({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects: catalog.mapObjects, catalogById, state, rng,
      keepOpen: borderKeepOpen, waterNodes: waterNodesAll, islandZoneIds,
    }))
  }
  for (const placement of [...placements, ...obstaclePlacements, ...interactablePlacements, ...faunaPlacements, ...beachResult.placements, ...bankPlacements, ...portalPlacements, ...boundaryResult.wallPlacements, ...boundaryResult.guardPlacements, ...proximityGuards.guardPlacements]) {
    tempIdToPlacement.set(placement.tempId, placement)
    let group = objectGroups.get(placement.sid)
    if (!group) { group = { ids: [], nodes: [], rotations: [], levels: [] }; objectGroups.set(placement.sid, group) }
    group.ids.push(placement.tempId)
    group.nodes.push(placement.node)
    group.rotations.push(placement.rotation ?? 0)
    group.levels.push(0)
  }
  for (const placement of obstaclePlacements) decorativeIds.add(placement.tempId)
  for (const placement of faunaPlacements) decorativeIds.add(placement.tempId)
  for (const placement of beachResult.placements) decorativeIds.add(placement.tempId)
  for (const placement of bankPlacements) decorativeIds.add(placement.tempId)
  // Wall obstacles are decorative too (deletable if one seals off a real
  // target) — gate GUARDS are deliberately NOT, matching every other real
  // guard this generator places (a dwelling/mine/treasure guard is never
  // decorative either).
  // (On a mirrored map the zone walls stay: the reachability pass moves a cut-off pickup instead of opening the border.)
  if (!mirrored) for (const placement of boundaryResult.wallPlacements) decorativeIds.add(placement.tempId)

  // Mirrored map: from here on the right half is a copy of the left, so the repair passes below see the final objects.
  const mirrorAllObjects = (): void => {
    mirrorObjects({
      sizeX, sizeZ, objectGroups, tempIdToPlacement, squads: allConcreteSquads, decorativeIds, catalogById,
      spawnerSid: playerSpawnerSid, nextTempId: () => state.nextTempId++,
    })
  }
  // Copy the left half's tile layers onto the right half (also repainted into the container).
  const mirrorLayers = (): void => {
    const rightNodes: number[] = []
    for (let node = 0; node < tileCount; node++) if (!isLeftNode(node, sizeX)) rightNodes.push(node)
    for (const node of rightNodes) {
      const other = mirrorNode(node, sizeX)
      waterMapFinal[node] = waterMapFinal[other]
      levelsMapFinal[node] = levelsMapFinal[other]
      climbsMapFinal[node] = climbsMapFinal[other]
    }
    block2 = paintWaterTiles(block2, rightNodes.map((node) => ({ node, waterId: waterMapFinal[node] })))
    block2 = paintLevelTiles(block2, rightNodes.map((node) => ({ node, level: levelsMapFinal[node] })))
    block2 = paintClimbTiles(block2, rightNodes.map((node) => ({ node, climb: climbsMapFinal[node] as 0 | 1 })))
    if (state.tileBiome) {
      const biomes = state.tileBiome
      block2 = paintTerrainTiles(block2, rightNodes.map((node) => ({ node, biomeId: biomes[mirrorNode(node, sizeX)] })))
    }
  }
  if (mirrored) {
    mirrorAllObjects()
    mirrorLayers()
  }

  await reportProgress(i18n.t('rmg.progress.checkingReachability'), 84)
  const wallBand = boundaryBand(zoneIdByNode, sizeX, sizeZ)
  // The zone walls, and any other decoration standing in the wall band. Deleting one opens a hole between two zones, so the first pass leaves
  // them standing and moves a stranded pickup instead; only what that cannot fix (a whole zone with no way in) may cost a wall.
  const wallIds = new Set([...boundaryResult.wallPlacements, ...obstaclePlacements.filter((p) => wallBand.has(p.node))].map((p) => p.tempId))
  const accessibilityArgs = [
    objectGroups, sizeX, sizeZ,
    { levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal },
    catalog, catalogById, decorativeIds, portalAdjacency, boundaryResult.gateNodes, new Set([...roadNodes, ...riverNodes]),
  ] as const
  // Concrete squads are not in objectGroups, so the pass is told where they stand.
  const squadAnchors = (): Set<number> => new Set(allConcreteSquads.map((s) => s.node))
  applyAccessibilityPass(...accessibilityArgs, wallIds, wallIds, squadAnchors())
  const report = applyAccessibilityPass(...accessibilityArgs, wallIds, new Set(), squadAnchors())
  if (report.stillUnreachable > 0) {
    logWarn(`Random map generation: ${report.stillUnreachable} placed object(s) remained unreachable after the accessibility pass`)
  }

  // Post-generation validation & repair (real user report: "the validation
  // pass must really look for impossible cases... quality over speed") —
  // see zone-validation.ts's own header comment for the full design. Runs
  // here, after every placement/nudge decision is final but BEFORE anything
  // is committed to the real container, so a repair is just "don't place
  // this after all" rather than needing to edit an already-serialized chunk.
  const allZoneIds = graph.zones.map((z) => z.id)
  const sealedResult = repairSealedZones({
    sizeX, sizeZ, zoneIds: allZoneIds, zoneIdByNode, objectGroups,
    decorativePlacements: [...obstaclePlacements, ...boundaryResult.wallPlacements],
    spawnerSid: playerSpawnerSid,
    catalog, catalogById, levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal,
    portalAdjacency, noRampNodes: riverNodes,
  })
  // A zone repairSealedZones opened by adding a ramp (its own second repair
  // tactic, for the case decorative-obstacle removal alone can't fix — a
  // real elevation wall, not a decorative object) needs that ramp painted
  // into the actual container too, same as every other climb tile above.
  if (sealedResult.addedClimbChanges.length > 0) {
    block2 = paintClimbTiles(block2, sealedResult.addedClimbChanges)
    for (const { node } of sealedResult.addedClimbChanges) climbsMapFinal[node] = 1
  }
  if (sealedResult.sealedZoneIds.length > 0) {
    logWarn(`Random map generation: ${sealedResult.sealedZoneIds.length} zone(s) had no reachable opening at all — repaired by removing bordering decorative obstacles`)
  }
  if (sealedResult.stillSealedZoneIds.length > 0) {
    logWarn(`Random map generation: ${sealedResult.stillSealedZoneIds.length} zone(s) remained sealed even after decorative-obstacle removal (nothing removable bordered them — a real, non-decorative placement is the blocker) — a genuinely degenerate case`)
  }

  // repairSealedZones' own blind spot, confirmed on a real generated map
  // (user-reported): a specific player's own spawner can sit in a small
  // local pocket fully walled off by elevation while the rest of that same
  // zone stays reachable via a different route, so the zone-level check
  // above never fires even though that player's own start genuinely
  // shipped unreachable. See zone-validation.ts's own doc comment.
  const isolatedStartResult = repairIsolatedPlayerStarts({
    sizeX, sizeZ, players, objectGroups, catalog, catalogById,
    levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal,
    portalAdjacency, noRampNodes: riverNodes,
  })
  if (isolatedStartResult.addedClimbChanges.length > 0) {
    block2 = paintClimbTiles(block2, isolatedStartResult.addedClimbChanges)
    for (const { node } of isolatedStartResult.addedClimbChanges) climbsMapFinal[node] = 1
  }
  if (isolatedStartResult.isolatedOwners.length > 0) {
    logWarn(`Random map generation: ${isolatedStartResult.isolatedOwners.length} player start(s) were isolated by elevation from every other player — repaired by punching a ramp through the bordering wall`)
  }
  if (isolatedStartResult.stillIsolatedOwners.length > 0) {
    logWarn(`Random map generation: ${isolatedStartResult.stillIsolatedOwners.length} player start(s) remained isolated (no legal, unoccupied ramp spot bordered their own local pocket) — the last pass below tries a corridor through trees and rocks`)
  }

  const waterCollisionResult = reclaimWaterCollisions({
    objectGroups, concreteSquads: allConcreteSquads, waterNodes: waterNodesAll,
    // The water mountains stand in water on purpose (water-mountains.ts); reclaiming the tile under one would turn it into a land patch.
    waterCompatibleSids: new Set([...WATER_COMPATIBLE_FAUNA_SIDS, ...WATER_PLANT_SIDS, ...catalog.mapObjects.filter((o) => o.id.startsWith('mountain_water')).map((o) => o.id)]),
  })
  if (waterCollisionResult.reclaimedNodes.size > 0) {
    logWarn(`Random map generation: ${waterCollisionResult.reclaimedNodes.size} placed object/squad(s) ended up on a water tile — reclaimed that tile back to land`)
    for (const node of waterCollisionResult.reclaimedNodes) {
      waterMapFinal[node] = 0
      levelsMapFinal[node] = 0
    }
  }

  // The description asked for less of a scenery family (see `sceneryKeep`): thin it here, before the border closing below, so the walls that matter
  // are plugged afterwards. Only decorative placements are touched.
  if (sceneryKeep) {
    for (const [sid, group] of objectGroups) {
      const family = sceneryFamily(sid)
      const share = family ? sceneryKeep[family] : undefined
      if (share === undefined || share >= 1) continue
      for (let i = group.ids.length - 1; i >= 0; i--) {
        if (!decorativeIds.has(group.ids[i]) || rng() < share) continue
        tempIdToPlacement.delete(group.ids[i])
        group.ids.splice(i, 1)
        group.nodes.splice(i, 1)
        group.rotations.splice(i, 1)
        group.levels.splice(i, 1)
      }
    }
  }

  // Walk the finished map like a hero and close whatever way between two zones is still open (zone-boundary.ts closeBorderLeaks).
  if (!mirrored && boundaryGuardStrength !== 'none') {
    const guardTemplates = boundaryResult.guardPlacements.flatMap((g) => (g.randomSquadOverrides ? [{ node: g.node, overrides: g.randomSquadOverrides }] : []))
    const guardNodes = new Set<number>([...(objectGroups.get('random-squad')?.nodes ?? []), ...allConcreteSquads.map((s) => s.node)])
    const importantNodes = new Set<number>(allConcreteSquads.map((s) => s.node))
    for (const [sid, group] of objectGroups) {
      if (sid === 'random-squad') continue
      group.ids.forEach((id, i) => { if (!decorativeIds.has(id)) importantNodes.add(group.nodes[i]) })
    }
    const leaks = closeBorderLeaks({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, mapObjects: catalog.mapObjects, catalogById,
      blocked: buildBlockedTileSet({ sizeX, sizeZ, levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal, placedObjects: buildFlatPlaced(objectGroups, sizeX) }, catalog),
      guardNodes, importantNodes, islandZoneIds,
      keepOpen: new Set([...boundaryResult.gateNodes, ...roadNodes, ...gateCorridorNodes, ...riverNodes]),
      guardTemplates, state, rng,
    })
    for (const placement of [...leaks.plugs, ...leaks.guards]) {
      tempIdToPlacement.set(placement.tempId, placement)
      let group = objectGroups.get(placement.sid)
      if (!group) { group = { ids: [], nodes: [], rotations: [], levels: [] }; objectGroups.set(placement.sid, group) }
      group.ids.push(placement.tempId)
      group.nodes.push(placement.node)
      group.rotations.push(placement.rotation ?? 0)
      group.levels.push(0)
    }
    for (const plug of leaks.plugs) decorativeIds.add(plug.tempId)
    if (leaks.plugs.length + leaks.guards.length > 0) {
      // A plug may have shut in a pickup: move the pickup out, leave the plug and the walls standing.
      applyAccessibilityPass(...accessibilityArgs, new Set(), new Set([...wallIds, ...leaks.plugs.map((p) => p.tempId)]), squadAnchors())
      logInfo(`Random map generation: closed ${leaks.plugs.length} wall gap(s) and ${leaks.guards.length} unguarded crossing(s) between zones${leaks.unclosed > 0 ? `, ${leaks.unclosed} could not be closed` : ''}`)
    }
  }

  // Last word on playability: the border closing above decides which ways between zones stay open, and on some graphs it leaves a start
  // cut off (the walls are trees and rocks, so there is no elevation wall to ramp through). Such a start gets the cheapest corridor
  // through removable trees or rocks to another player's side: an unguarded way beats a map nobody can finish. Not for a mirrored map.
  if (!mirrored) {
    const removable: { tempId: number; node: number }[] = []
    for (const group of objectGroups.values()) group.ids.forEach((id, i) => { if (decorativeIds.has(id)) removable.push({ tempId: id, node: group.nodes[i] }) })
    const lastResort = repairIsolatedPlayerStarts({
      sizeX, sizeZ, players, objectGroups, catalog, catalogById,
      levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal,
      portalAdjacency, noRampNodes: riverNodes, decorativePlacements: removable,
    })
    if (lastResort.addedClimbChanges.length > 0) {
      block2 = paintClimbTiles(block2, lastResort.addedClimbChanges)
      for (const { node } of lastResort.addedClimbChanges) climbsMapFinal[node] = 1
    }
    if (lastResort.carvedPlacementCount > 0) {
      logWarn(`Random map generation: cleared ${lastResort.carvedPlacementCount} trees/rocks to open an unguarded way to a player start the zone borders had cut off`)
    }
    if (lastResort.stillIsolatedOwners.length > 0) {
      logWarn(`Random map generation: ${lastResort.stillIsolatedOwners.length} player start(s) are still cut off from every other player (no route even through trees and rocks)`)
    }
  }

  // The repair passes above moved things on either half (a ramp, water, a pickup): the left half is the truth, so copy it
  // over again, then seal the borders on the finished map. (The sealing is last, so nothing but the final auto-fix can undo it.)
  if (mirrored) {
    mirrorAllObjects()
    mirrorLayers()

    // The gates the boundary pass cut leave a gap beside each guard, and the walls that straddled the middle
    // line were dropped by the copy: seal the zone borders up to the guarded roads (zone-mirror-border.ts).
    const flat: { sid: string; node: number; rotation: number }[] = []
    for (const [sid, group] of objectGroups) group.nodes.forEach((node, i) => flat.push({ sid, node, rotation: group.rotations[i] ?? 0 }))
    const border = closeMirroredBorders({
      sizeX, sizeZ, zoneIdByNode, zoneBiome, catalogById, mapObjects: catalog.mapObjects, objects: flat,
      guardNodes: [...allConcreteSquads.map((s) => s.node), ...(objectGroups.get('random-squad')?.nodes ?? [])],
      roadNodes, waterMap: waterMapFinal, levelsMap: levelsMapFinal, climbsMap: climbsMapFinal,
      tileBiome: state.tileBiome, mountainDensity, rng, nextTempId: () => state.nextTempId++,
      guardOverrides: boundaryResult.guardPlacements.find((g) => g.randomSquadOverrides)?.randomSquadOverrides,
    })
    // Pickups and guards a wall sealed into a pocket are given up (the auto-fix would otherwise take the wall down again).
    if (border.removeNodes.length > 0) {
      const gone = new Set(border.removeNodes)
      for (const [sid, group] of objectGroups) {
        if (!NON_BLOCKING_SPAWNER_SIDS.has(sid)) continue
        for (let i = group.ids.length - 1; i >= 0; i--) {
          if (!gone.has(group.nodes[i])) continue
          tempIdToPlacement.delete(group.ids[i])
          group.ids.splice(i, 1)
          group.nodes.splice(i, 1)
          group.rotations.splice(i, 1)
          group.levels.splice(i, 1)
        }
      }
      for (let i = allConcreteSquads.length - 1; i >= 0; i--) if (gone.has(allConcreteSquads[i].node)) allConcreteSquads.splice(i, 1)
    }
    for (const placement of [...border.walls, ...border.guards]) {
      tempIdToPlacement.set(placement.tempId, placement)
      let group = objectGroups.get(placement.sid)
      if (!group) { group = { ids: [], nodes: [], rotations: [], levels: [] }; objectGroups.set(placement.sid, group) }
      group.ids.push(placement.tempId)
      group.nodes.push(placement.node)
      group.rotations.push(placement.rotation ?? 0)
      group.levels.push(0)
    }
    // Last: any route between two starts that is still free of guards gets one (and its mirror image) on its narrowest stretch.
    const sealed: { sid: string; node: number; rotation: number }[] = []
    for (const [sid, group] of objectGroups) group.nodes.forEach((node, i) => sealed.push({ sid, node, rotation: group.rotations[i] ?? 0 }))
    const routes = closeGuardFreeRoutes({
      sizeX, sizeZ, catalogById, objects: sealed, startSid: playerSpawnerSid,
      guardNodes: [...allConcreteSquads.map((s) => s.node), ...(objectGroups.get('random-squad')?.nodes ?? [])],
      waterMap: waterMapFinal, levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, nextTempId: () => state.nextTempId++,
      guardOverrides: boundaryResult.guardPlacements.find((g) => g.randomSquadOverrides)?.randomSquadOverrides,
    })
    for (const placement of routes.guards) {
      tempIdToPlacement.set(placement.tempId, placement)
      let group = objectGroups.get(placement.sid)
      if (!group) { group = { ids: [], nodes: [], rotations: [], levels: [] }; objectGroups.set(placement.sid, group) }
      group.ids.push(placement.tempId)
      group.nodes.push(placement.node)
      group.rotations.push(0)
      group.levels.push(0)
    }
    logInfo(`Mirrored map: ${routes.guards.length} guard(s) added on routes between starts that had none, ${routes.remaining} route(s) left unguarded`)
    logInfo(`Mirrored map: sealed the zone borders with ${border.walls.length} wall object(s) and ${border.guards.length} gate guard(s), ${border.gateRows} row(s) on the middle line left open for roads, ${border.gaps} border tile(s) no wall fitted on, ${border.removeNodes.length} pickup(s) or guard(s) given up`)
  }

  await reportProgress(i18n.t('rmg.progress.writingPlacements'), 90)
  const additions: { sid: string; node: number; rotation?: number; randomSquadOverrides?: { requestedValue: number; fraction: string; weeklyIncrementBonus?: number }; randomItemOverrides?: { rarity: number }; randomCityOverrides?: { factionSid: string; spawnHero: boolean }; randomHireOverrides?: { tier: number } }[] = []
  const additionTempIds: number[] = [] // parallel to additions — needed to remap portal temp ids to real ids below
  for (const [sid, group] of objectGroups) {
    if (sid === playerSpawnerSid) continue // already committed to the container by buildBlankMap
    for (let i = 0; i < group.ids.length; i++) {
      const tempId = group.ids[i]
      const placement = tempIdToPlacement.get(tempId)
      if (!placement) continue
      additions.push({ sid, node: group.nodes[i], rotation: placement.rotation, randomSquadOverrides: placement.randomSquadOverrides, randomItemOverrides: placement.randomItemOverrides, randomCityOverrides: placement.randomCityOverrides, randomHireOverrides: placement.randomHireOverrides })
      additionTempIds.push(tempId)
    }
  }

  const { block2Chunk, newIds } = addObjectInstances(block2, additions)
  let finalBlock1 = container.chunks[0]
  let finalBlock2 = block2Chunk

  // Concrete-squad guards (zone-population.ts's `placeGuard` variety roll,
  // plus zone-boundary.ts's own gate-guard variety roll) — real `squads[]`
  // (entityType 2) army placements, written one at a time via
  // `addObjectInstance` since `addObjectInstances`'s bulk path is
  // `objectsFreeId`/type-0-only. These never went through `objectGroups`/
  // the accessibility pass above (squads aren't terrain in this codebase's
  // own passability model, so they have nothing for that pass to nudge or
  // check), so they're added here, after it, exactly like `setCityFaction`
  // and `upsertPropPortals` below are.
  for (const squad of allConcreteSquads) {
    const result = addObjectInstance(finalBlock1, finalBlock2, 2, squad.sid, squad.node)
    finalBlock1 = result.block1Chunk
    finalBlock2 = result.block2Chunk
  }

  // Portal linkage — real propPortals rows, reusing the exact same
  // adjacency `applyAccessibilityPass` above already validated reachability
  // against, remapped from temp ids to the real ids `addObjectInstances`
  // just assigned (a placed-but-unlinked portal is very likely inert
  // in-game — see portal-links.ts's own header comment on why this isn't
  // optional).
  if (portalAdjacency.size > 0) {
    const tempIdToFinalId = new Map<number, number>()
    newIds.forEach((finalId, i) => { if (finalId >= 0) tempIdToFinalId.set(additionTempIds[i], finalId) })
    for (const [fromTempId, toTempId] of portalAdjacency) {
      const fromId = tempIdToFinalId.get(fromTempId)
      const toId = tempIdToFinalId.get(toTempId)
      if (fromId === undefined || toId === undefined) continue
      finalBlock2 = upsertPropPortals(finalBlock2, 0, fromId, { targetIdx: toId, isActive: true })
    }
  }

  // Town/faction matching — a player zone's own biome determines its
  // city-spawner's real faction, rather than leaving it unconfigured. Each
  // player also gets a real starting hero matching that faction (see below) —
  // playerSpawnerSid === 'hero-spawner' (a separate, rarer player-start kind)
  // has no equivalent here; CLAUDE.md documents "random" as GME's own real
  // default for an unconfigured hero-spawner, unlike city-spawner's own
  // unconfigured state.
  // Player slot = rank by playerIndex (a mirrored layout numbers its sectors in another order).
  const playerZoneIndex = new Map<number, number>()
  graph.zones
    .filter((zone) => zone.kind === 'player')
    .sort((a, b) => (a.playerIndex ?? 0) - (b.playerIndex ?? 0))
    .forEach((zone, index) => playerZoneIndex.set(zone.id, index))
  if (playerSpawnerSid === 'city-spawner') {
    // The faction and named hero every start needs (see start-heroes.ts for why; an empty propHeroes froze the game).
    const started = assignStartFactionsAndHeroes({
      block1: finalBlock1, block2: finalBlock2, catalog, randomFaction: randomPlayerFaction, banned: bannedFactionSet, rng,
      starts: [...playerZoneIndex].map(([zoneId, playerId]) => ({ spawnerId: playerId, biome: zoneBiome.get(zoneId) ?? ZONE_BIOMES[0] })),
    })
    finalBlock1 = started.block1
    finalBlock2 = started.block2
  }

  // Patch the real container with any water tile the validation pass above
  // reclaimed back to land (`waterMapFinal`/`levelsMapFinal` were already
  // updated at the point of reclaim — this just makes the actual `.map`
  // bytes agree with them, same two-call pattern the road generator's own
  // water-partition repair already uses).
  if (waterCollisionResult.reclaimedNodes.size > 0) {
    const reclaimed = [...(mirrored ? mirrorNodeSet(waterCollisionResult.reclaimedNodes, sizeX) : waterCollisionResult.reclaimedNodes)]
    finalBlock2 = paintWaterTiles(finalBlock2, reclaimed.map((node) => ({ node, waterId: 0 })))
    finalBlock2 = paintLevelTiles(finalBlock2, reclaimed.map((node) => ({ node, level: 0 })))
  }

  // areas[] recomputation — each zone becomes a real region (issue #210's
  // own flagged gap), replacing buildBlankMap's single whole-map
  // placeholder. Player zones get their own spawner as `keyObjectId` (a
  // real, already-known id — buildBlankMap assigns city/hero-spawner ids
  // 0..playerCount-1 in player order); neutral zones stay -1 rather than
  // chase a specific placed object's id through the accessibility pass's
  // own possible nudges (see zone-areas.ts's own doc comment on how
  // sparse real `keyObjectId` usage already is).
  //
  // Deliberately rebuilds each zone's own FULL tile list from `zoneIdByNode`
  // here rather than reusing `tilesByZone` — islands mode shrinks that map's
  // entries to just each island's landmass (for population purposes), and
  // every real sample map's own areas[] cover 100% of tiles with no gaps;
  // reusing the shrunk version would silently orphan every flooded tile
  // from any area at all.
  const tilesByZoneFull = new Map<number, number[]>(graph.zones.map((z) => [z.id, []]))
  for (let node = 0; node < tileCount; node++) tilesByZoneFull.get(zoneIdByNode[node])!.push(node)
  const zoneBiomeName = new Map<number, string>()
  for (const [zoneId, biomeId] of zoneBiome) zoneBiomeName.set(zoneId, BLANK_MAP_BIOME_NAMES[biomeId] ?? 'Grass')
  // A player zone's `zoneAnchorNode` IS that player's own city-spawner/
  // hero-spawner footprint tile (see generate-terrain.ts's own comment) —
  // a genuinely solid/blocked tile, never a legal `areas[].rootNode` value
  // (issue #237 real crash: the AI's own per-player "areas" territory check
  // hit a repeatable `IndexOutOfRangeException` on every load attempt).
  // Recomputed fresh here (not reusing `state.blocked`, which stops
  // updating after the last obstacle-scatter pass) so it reflects every
  // repair/reclaim above.
  const finalBlocked = buildBlockedTileSet(
    { sizeX, sizeZ, placedObjects: buildFlatPlaced(objectGroups, sizeX), levelsMap: levelsMapFinal, climbsMap: climbsMapFinal, waterMap: waterMapFinal },
    catalog,
  )
  const areas = computeZoneAreas(sizeX, sizeZ, zoneIdByNode, tilesByZoneFull, zoneAnchorNode, zoneBiomeName, playerZoneIndex, finalBlocked)
  finalBlock2 = setAreas(finalBlock2, areas)

  // Auto-paint each player zone's own `customAreasPainting` color (issue
  // #237 part 3) — the Map Grid's own `findUnreachablePlacements` already
  // scopes its reachability check per-zone whenever this is populated
  // (`groupPlayerStartsByZone`, zone-ownership.ts), it just never had
  // anything to read before since this generator never wrote to it.
  // Neutral zones are deliberately left unpainted (0, the format's own
  // "unpainted" sentinel — zone-colors.ts's `colorForZone` doc comment),
  // matching the real user request. `+ 1` avoids colliding with that same
  // 0 sentinel for whichever player zone this generator's own zone graph
  // happened to number 0.
  const zoneAreaPaint: { node: number; zoneId: number }[] = []
  for (const zone of graph.zones) {
    if (zone.kind !== 'player') continue
    for (const node of tilesByZoneFull.get(zone.id) ?? []) zoneAreaPaint.push({ node, zoneId: zone.id + 1 })
  }
  finalBlock2 = paintZoneTiles(finalBlock2, zoneAreaPaint)
  // Logged so a map without player areas can be told apart from one whose areas were painted but not shown (the paint is silent otherwise).
  {
    const perZone = new Map<number, number>()
    for (const { zoneId } of zoneAreaPaint) perZone.set(zoneId, (perZone.get(zoneId) ?? 0) + 1)
    const summary = [...perZone].map(([area, tiles]) => `area ${area}: ${tiles} tiles`).join(', ')
    const players = graph.zones.filter((z) => z.kind === 'player').length
    if (zoneAreaPaint.length === 0) logWarn(`Random map generation: no player areas painted (${players} player zone(s) in the ${gameTemplateJson ? 'game template' : 'layout'}, ${graph.zones.length} zones in all)`)
    else logInfo(`Random map generation: painted ${perZone.size} player area(s) (${summary}) of ${graph.zones.length} zones${gameTemplateJson ? ', game template' : ''}`)
  }

  // Stage 4 (issue #210) — a game-template import's own gameRules/
  // globalBans, mapped onto Block2's `settings`/both blocks' `banInfoData`
  // (map-write.ts's own `patchGameRules` doc comment has the full field
  // mapping and why `winConditions` is deliberately never touched).
  if (gameTemplateJson) {
    const rawTemplate = parseGameTemplateJson(gameTemplateJson)
    const gameRulesPatch = extractGameRulesPatch(rawTemplate)
    const patched = patchGameRules(finalBlock1, finalBlock2, gameRulesPatch)
    finalBlock1 = patched.block1Chunk
    finalBlock2 = patched.block2Chunk
  }

  // Max heroes per player. A game template sets it itself (heroCountMax) and the game has no override for it, so the dialog's value is ignored then.
  if (options.maxHeroes !== undefined && !gameTemplateJson) {
    const maxHeroes = Math.min(10, Math.max(1, Math.round(options.maxHeroes)))
    const patched = patchGameRules(finalBlock1, finalBlock2, { heroCountMax: maxHeroes })
    finalBlock1 = patched.block1Chunk
    finalBlock2 = patched.block2Chunk
  }

  // Spells and artifacts the user banned (both blocks' `banInfoData.bannedMagics`
  // / `bannedItems`), added to whatever an imported template already bans.
  if ((options.bannedMagics?.length ?? 0) > 0 || (options.bannedItems?.length ?? 0) > 0) {
    const templateBans = gameTemplateJson ? extractGameRulesPatch(parseGameTemplateJson(gameTemplateJson)).globalBans : undefined
    const globalBans: { magics?: string[]; items?: string[] } = {}
    if (options.bannedMagics?.length) globalBans.magics = [...new Set([...(templateBans?.magics ?? []), ...options.bannedMagics])]
    if (options.bannedItems?.length) globalBans.items = [...new Set([...(templateBans?.items ?? []), ...options.bannedItems])]
    const patched = patchGameRules(finalBlock1, finalBlock2, { globalBans })
    finalBlock1 = patched.block1Chunk
    finalBlock2 = patched.block2Chunk
  }

  // Win conditions chosen by the user. City Hold needs a marked neutral city
  // (the one nearest the map centre); without a neutral city it is dropped.
  if (options.winConditions && options.winConditions.length > 0) {
    // random-city only ever lands in neutral zones; pick the one nearest the centre.
    let cityHoldId: number | undefined
    let bestDist = Infinity
    additions.forEach((add, i) => {
      if (add.sid !== 'random-city') return
      const dist = Math.hypot((add.node % sizeX) - sizeX / 2, Math.floor(add.node / sizeX) - sizeZ / 2)
      if (dist < bestDist) { bestDist = dist; cityHoldId = newIds[i] }
    })
    const chosen = options.winConditions.filter((id) => id !== 'city-hold' || (cityHoldId !== undefined && !mirrored))
    if (chosen.length < options.winConditions.length) logWarn(mirrored ? 'Random map generation: City Hold dropped, a mirrored map has no single city in the middle to hold' : 'Random map generation: City Hold dropped, the map has no neutral city to mark')
    if (cityHoldId !== undefined && chosen.includes('city-hold')) finalBlock2 = markCityHold(finalBlock2, cityHoldId)
    finalBlock2 = patchWinConditions(finalBlock2, {
      classic: chosen.includes('classic'),
      extras: chosen.filter((id) => id !== 'classic').map((id) => ({ type: winConditionById(id).type, fields: winEntryFields(id, options.winOptions ?? DEFAULT_WIN_OPTIONS) })),
    })
  }

  // Classic difficulty also becomes the map's lobby default for neutral
  // strength. `NeutralsDifficulty` indexes Core.zip DB/difficulties_lobby.json
  // `squad[]` (easy..hell) — the same six levels as every map's
  // `neutralDifficulties` flags and the RMG schema's difficulty index.
  if (difficulty) finalBlock1 = setLobbyNeutralsDifficulty(finalBlock1, difficultyIndex(difficulty))

  const finalChunks = container.chunks.slice()
  finalChunks[0] = finalBlock1
  finalChunks[1] = finalBlock2

  // Balance scoring (issue #210, Stage 0) — advisory only, ported from a
  // real third-party template editor's own heuristic
  // (github.com/GendizerGaming/olden-era-rmg-editor's balanceAnalyzer.ts —
  // see balance-analyzer.ts's own header comment for the full rationale and
  // disclosed limitations). Wealth is summed from every real guard/treasure
  // placement this generation actually made; exit-guard values come from
  // the zone-boundary chokepoint guards (empty if `boundaryGuardStrength`
  // was 'none').
  const zoneWealth = computeZoneWealth(
    // Gate guards deliberately excluded: they obstruct a passage, they aren't
    // wealth to collect, and `computeExitGuardsByZone` below already scores them
    // as the players' exits (issue #254).
    [...placements, ...proximityGuards.guardPlacements],
    zoneIdByNode,
  )
  const exitGuardsByZone = computeExitGuardsByZone(boundaryResult.guardPlacements, zoneIdByNode)
  const MINE_SIDS_FOR_STATS = new Set(['mine_wood', 'mine_ore', 'mine_gold'])
  const playerStats: PlayerStartStats[] = graph.zones.filter((z) => z.kind === 'player').map((zone) => {
    const tiles = tilesByZoneFull.get(zone.id) ?? []
    const anchor = zoneAnchorNode.get(zone.id) as number
    const ax = anchor % sizeX
    const az = Math.floor(anchor / sizeX)
    const mines = placements.filter((p) => MINE_SIDS_FOR_STATS.has(p.sid) && zoneIdByNode[p.node] === zone.id)
    const meanMineDistance = mines.length > 0
      ? mines.reduce((sum, m) => sum + Math.hypot((m.node % sizeX) - ax, Math.floor(m.node / sizeX) - az), 0) / mines.length
      : 0
    const dry = tiles.filter((n) => waterMapFinal[n] === 0)
    const elevatedFraction = dry.length > 0 ? dry.filter((n) => levelsMapFinal[n] !== 0).length / dry.length : 0
    return { zoneId: zone.id, area: tiles.length, meanMineDistance, elevatedFraction }
  })
  const balanceReport = analyzeBalance(graph, zoneWealth, exitGuardsByZone, playerStats)

  return { container: { ...container, chunks: finalChunks }, balanceReport, zoneIdByNode }
}

/** Block 1 with `startSettings.NeutralsDifficulty` set; other start
 *  settings untouched. */
export function setLobbyNeutralsDifficulty(block1: Uint8Array, level: number): Uint8Array {
  const b1 = JSON.parse(new TextDecoder('utf-8').decode(block1)) as Record<string, unknown>
  const startSettings = (b1.startSettings as Record<string, unknown> | undefined) ?? {}
  b1.startSettings = { ...startSettings, NeutralsDifficulty: level }
  return new TextEncoder().encode(JSON.stringify(b1))
}
