// ─── RMG proximity guards (issue #210, user-reported) ───────────────────────
// A real user request: a random chance of a guard squad next to a real
// resource/artifact/mine/dwelling/interactable — on top of each zone's own
// single mine/treasure guard (zone-population.ts) and each zone-boundary
// gate's own guard (zone-boundary.ts). Runs as its own pass AFTER `populateZones` (the
// user's own explicit ordering: "add squads as a pass after resources and
// artifacts have been placed"), scanning its real placements for candidates
// rather than re-deriving what got placed where.
//
// Difficulty also scales with how close the candidate's own zone is to the
// nearest player start (a real user request: a mine/resource right next to
// a player's own city shouldn't roll a brutal guard) — zones 0-1 hops from
// a player start are restricted to Easy/Normal only; anything 2+ hops out
// gets the full weighted difficulty spread `squad-pool.ts` already defines.

import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import {
  pickSquadRange,
  randomInRange,
  sampleFraction,
} from '@/lib/map-grid/squad-pool'
import { createSeededRng } from './seeded-rng'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { GUARD_CONCRETE_SQUAD_CHANCE_SCALE, GUARD_VALUE_CUTOFF, RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS } from './guard-value-bands'
import type { RmgDifficultyValues } from './rmg-schema'
import type { GuardCategory, RmgTuning } from './rmg-tuning'
import {
  STORAGE_SIDS,
  RESOURCE_SIDS,
  INTERACTABLE_COMMON_SIDS,
  INTERACTABLE_UNCOMMON_SIDS,
  INTERACTABLE_RARE_SIDS,
  collectArtifactSids,
  pickSquadTemplate,
} from './object-variety'
import {
  entranceGuardTile,
  tryPlaceAt,
  ZONE_BIOMES,
  type ConcreteSquadPlacement,
  type PlacementState,
  type ZonePlacement,
} from './zone-population'

const MINE_SIDS = new Set(['mine_wood', 'mine_ore', 'mine_gold', 'mine_gemstones', 'mine_crystals', 'mine_mercury'])

/** Placeholders the generator places that resolve to a dwelling / an
 *  artifact in-game — guarded like those (guardCategoryOf), but not counted
 *  as concrete "sites" by the map statistics and fairness score
 *  (isGuardCandidate, map-stats.ts / player-balance.ts). */
const PLACEHOLDER_CATEGORY: Record<string, GuardCategory> = { 'random-hire': 'dwelling', 'random-item': 'artifact' }

/** Whether `sid` is a real "worth guarding" candidate — mine, dwelling
 *  (`barracks_*`), resource pile/pickup, interactable building, or
 *  artifact. `random-item`/`random-hire`/`random-squad` placeholders are
 *  excluded here (used for map statistics and the fairness score). */
export function isGuardCandidate(sid: string, artifactSids: Set<string>): boolean {
  return !(sid in PLACEHOLDER_CATEGORY) && guardCategoryOf(sid, artifactSids) !== null
}

/** The tuning category (rmg-tuning.ts `guards.chance`) of an object the
 *  guard pass may guard, or null when it isn't one. Every interactable
 *  `object-variety.ts`'s `pickInteractableSid` can place is one (issue #210
 *  follow-up), as are resource pickups besides storage piles, and the
 *  `random-hire` (dwelling) / `random-item` (artifact) placeholders. */
export function guardCategoryOf(sid: string, artifactSids: Set<string>): GuardCategory | null {
  if (sid in PLACEHOLDER_CATEGORY) return PLACEHOLDER_CATEGORY[sid]
  if (MINE_SIDS.has(sid)) return 'mine'
  if (sid.startsWith('barracks_')) return 'dwelling'
  if (STORAGE_SIDS.includes(sid) || (RESOURCE_SIDS as readonly string[]).includes(sid)) return 'resource'
  if ((INTERACTABLE_COMMON_SIDS as readonly string[]).includes(sid)) return 'interactableCommon'
  if ((INTERACTABLE_UNCOMMON_SIDS as readonly string[]).includes(sid)) return 'interactableUncommon'
  if ((INTERACTABLE_RARE_SIDS as readonly string[]).includes(sid)) return 'interactableRare'
  if (artifactSids.has(sid)) return 'artifact'
  return null
}

function difficultyLabelsForDepth(depth: number): string[] {
  // Beltway and Tale of Two Lands (official, Dec 2026): guards within about 4-17 tiles of a start have a median of 7-12k, the next band 13-16k.
  if (depth <= 0) return ['Normal']
  if (depth === 1) return ['Normal', 'Difficult']
  return ['Random']
}

export interface ScatterProximityGuardsOptions {
  sizeX: number
  sizeZ: number
  /** `populateZones`' own return value — the real resources/mines/
   *  dwellings/artifacts this pass scans for candidates. */
  placements: ZonePlacement[]
  zoneIdByNode: number[]
  zoneBiome: Map<number, BiomeId>
  /** All-pairs zone-graph hop distance (`zoneDistanceMatrix`), for the
   *  distance-scaled difficulty above. */
  zoneDistances: number[][]
  playerZoneIds: number[]
  catalogById: Map<string, CatalogMapObject>
  catalog?: GameCatalog
  objectVariety?: number
  /** 0-1 chance a given candidate gets a nearby guard. 0 = none (this
   *  pass is fully opt-in via the default). */
  squadDensity: number
  state: PlacementState
  rng: () => number
  /** Built-in ring layout (no imported template): every player zone replays
   *  the same roll sequence, in candidate order, so equivalent mines/
   *  dwellings get equivalent guards (issue #254: random per-candidate rolls
   *  left one player's start with no proximity guards at all and another's
   *  with 68k worth). Neutral zones roll independently: replaying them too
   *  made a guard chance all-or-nothing across every neutral zone of a map.
   *  Tile positions stay independent. */
  symmetricZones?: boolean
  /** Object anchor nodes whose guard was already decided elsewhere
   *  (populateZones' neutral mines and guarded treasure) — skipped here so a
   *  chance isn't rolled twice. */
  decidedNodes?: Set<number>
  /** Classic mode's difficulty (game RMG schema values): zone guard
   *  multiplier and weekly growth. Omitted: values unchanged. */
  difficulty?: RmgDifficultyValues
  /** Tuning-file guard chances (rmg-tuning.ts): per object sid, else per
   *  category; unset ones use `squadDensity`. */
  guardTuning?: RmgTuning['guards']
  /** Objects placed by passes after zone population (the interactables
   *  pass, ...). Guarded like `placements`, but always with the positional
   *  rng — their own placement is random per zone, so a replayed player-zone
   *  roll sequence wouldn't line up with them anyway. */
  laterPlacements?: ZonePlacement[]
  /** Chance per neutral zone of one guard standing on its own, at least
   *  LONE_GUARD_MIN_DISTANCE tiles from every object entrance. Omitted: 0. */
  loneGuardChance?: number
  /** How far a candidate is from the start, in guard-difficulty steps (0 = Easy only, 1 = Easy/Normal, 2+ = the full spread). Omitted: from the zone graph. A map without a zone graph has no hop distances. */
  depthOfNode?: (node: number) => number
}

/** A lone guard keeps at least this many tiles (Chebyshev) from every
 *  object's entrance cells, so it never reads as guarding something. */
export const LONE_GUARD_MIN_DISTANCE = 6

export interface ScatterProximityGuardsResult {
  guardPlacements: ZonePlacement[]
  concreteSquads: ConcreteSquadPlacement[]
}

export function scatterProximityGuards(options: ScatterProximityGuardsOptions): ScatterProximityGuardsResult {
  const guardPlacements: ZonePlacement[] = []
  const concreteSquads: ConcreteSquadPlacement[] = []
  const { sizeX, sizeZ, placements, zoneIdByNode, zoneBiome, zoneDistances, playerZoneIds, catalogById, catalog, objectVariety, squadDensity, state, rng: posRng, symmetricZones = false, difficulty, guardTuning, decidedNodes, laterPlacements = [], loneGuardChance = 0, depthOfNode } = options
  const tunedChances = guardTuning ? [...Object.values(guardTuning.chance), ...Object.values(guardTuning.chanceBySid)] : []
  if (squadDensity <= 0 && loneGuardChance <= 0 && !tunedChances.some((c) => c !== undefined && c > 0)) return { guardPlacements, concreteSquads }
  const playerZoneSet = new Set(playerZoneIds)
  const kindSeed = { player: Math.floor(posRng() * 0x7fffffff), neutral: Math.floor(posRng() * 0x7fffffff) }
  const zoneRolls = new Map<number, () => number>()
  const rollsFor = (zoneId: number): (() => number) => {
    if (!symmetricZones || !playerZoneSet.has(zoneId)) return posRng
    let r = zoneRolls.get(zoneId)
    if (!r) { r = createSeededRng(kindSeed.player); zoneRolls.set(zoneId, r) }
    return r
  }
  const artifactSids = new Set(catalog ? collectArtifactSids(catalog) : [])

  const depthByZone = new Map<number, number>()
  const depthOf = (zoneId: number): number => {
    let cached = depthByZone.get(zoneId)
    if (cached !== undefined) return cached
    let best = Infinity
    for (const playerId of playerZoneIds) best = Math.min(best, zoneDistances[zoneId][playerId])
    cached = Number.isFinite(best) ? best : 0
    depthByZone.set(zoneId, cached)
    return cached
  }

  const candidates = [
    ...placements.map((p) => ({ p, replay: true })),
    ...laterPlacements.map((p) => ({ p, replay: false })),
  ]
  for (const { p: candidate, replay } of candidates) {
    const category = guardCategoryOf(candidate.sid, artifactSids)
    if (category === null || decidedNodes?.has(candidate.node)) continue
    const guardChance = guardTuning?.chanceBySid[candidate.sid] ?? guardTuning?.chance[category] ?? squadDensity
    const zoneId = zoneIdByNode[candidate.node]
    const rng = replay ? rollsFor(zoneId) : posRng
    // Every roll happens BEFORE the (non-deterministic) position search, so a
    // failed position can never desync a zone's replayed roll sequence.
    if (rng() >= guardChance) continue
    const depth = depthOfNode ? depthOfNode(candidate.node) : depthOf(zoneId)
    const labels = difficultyLabelsForDepth(depth)
    const range = pickSquadRange(labels, RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS, rng)
    const baseValue = randomInRange(range.min, range.max, rng)
    const requestedValue = difficulty ? Math.round(baseValue * difficulty.zoneGuardMultiplier) : baseValue
    const biome = zoneBiome.get(zoneId) ?? ZONE_BIOMES[0]
    const fraction = sampleFraction(biome, 0.7, rng)
    const wantsConcrete = !!catalog && objectVariety !== undefined && rng() < objectVariety * GUARD_CONCRETE_SQUAD_CHANCE_SCALE
    if (requestedValue < GUARD_VALUE_CUTOFF) continue

    const guardNode = entranceGuardTile(candidate.sid, candidate.node, sizeX, sizeZ, catalogById, state, posRng)
    if (guardNode === null) continue

    if (wantsConcrete && catalog) {
      const template = pickSquadTemplate(catalog, fraction, requestedValue, rng)
      if (template) {
        state.usedAnchors.add(guardNode)
        concreteSquads.push({ tempId: state.nextTempId++, sid: template.id, node: guardNode })
        continue
      }
    }
    if (tryPlaceAt('random-squad', guardNode, sizeX, sizeZ, catalogById, state)) {
      guardPlacements.push({ tempId: state.nextTempId++, sid: 'random-squad', node: guardNode, randomSquadOverrides: { requestedValue, fraction, weeklyIncrementBonus: difficulty?.zoneGuardWeeklyIncrement } })
    }
  }

  // Rare deliberate lone guards (everything else stands at an entrance).
  // Last, on the positional stream, so they never shift any roll above.
  if (loneGuardChance > 0) {
    const nearEntrance = new Uint8Array(sizeX * sizeZ)
    const r = LONE_GUARD_MIN_DISTANCE - 1
    for (const p of [...placements, ...laterPlacements]) {
      if (p.sid === 'random-squad') continue
      for (const c of computeFootprintTiles(catalogById.get(p.sid), p.node % sizeX, Math.floor(p.node / sizeX))) {
        if (c.value !== 2) continue
        for (let z = Math.max(0, c.z - r); z <= Math.min(sizeZ - 1, c.z + r); z++) {
          for (let x = Math.max(0, c.x - r); x <= Math.min(sizeX - 1, c.x + r); x++) nearEntrance[z * sizeX + x] = 1
        }
      }
    }
    const tilesByZone = new Map<number, number[]>()
    for (let n = 0; n < zoneIdByNode.length; n++) {
      const zoneId = zoneIdByNode[n]
      if (zoneId < 0 || playerZoneSet.has(zoneId)) continue
      let list = tilesByZone.get(zoneId)
      if (!list) { list = []; tilesByZone.set(zoneId, list) }
      list.push(n)
    }
    for (const [zoneId, tiles] of [...tilesByZone].sort((a, b) => a[0] - b[0])) {
      if (posRng() >= loneGuardChance) continue
      const free = tiles.filter((n) => !nearEntrance[n] && !state.blocked.has(n) && !state.usedAnchors.has(n) && !state.reservedGuardTiles.has(n))
      if (free.length === 0) continue
      const range = pickSquadRange(difficultyLabelsForDepth(depthOf(zoneId)), RMG_GUARD_DIFFICULTY_RANGES, RMG_GUARD_RANDOM_WEIGHTS, posRng)
      const baseValue = randomInRange(range.min, range.max, posRng)
      const requestedValue = difficulty ? Math.round(baseValue * difficulty.zoneGuardMultiplier) : baseValue
      if (requestedValue < GUARD_VALUE_CUTOFF) continue
      const fraction = sampleFraction(zoneBiome.get(zoneId) ?? ZONE_BIOMES[0], 0.7, posRng)
      for (let attempt = 0; attempt < 10; attempt++) {
        const node = free[Math.floor(posRng() * free.length)]
        if (tryPlaceAt('random-squad', node, sizeX, sizeZ, catalogById, state)) {
          guardPlacements.push({ tempId: state.nextTempId++, sid: 'random-squad', node, randomSquadOverrides: { requestedValue, fraction, weeklyIncrementBonus: difficulty?.zoneGuardWeeklyIncrement } })
          break
        }
      }
    }
  }

  return { guardPlacements, concreteSquads }
}
