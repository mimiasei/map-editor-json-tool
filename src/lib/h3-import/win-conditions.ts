// ─── H3 victory condition → OE win conditions ────────────────────────────────
// An H3 map's victory condition (header: one special condition, plus a flag saying whether the normal "defeat everyone" victory still
// counts) maps onto the win conditions of the OE map settings (`settings.mapWinConditions`, rmg/win-conditions.ts) where OE has a similar one:
//
//   standard victory (WINSTANDARD, or the "allow normal victory" flag)  -> Classic
//   capture a given town (CAPTURECITY)                                  -> Capital Hold when that town is a player's start city,
//                                                                          City Hold (the town is marked) when it is neutral
//   defeat a given hero (BEATHERO)                                      -> Guardian's Demise (OE picks the hero, so this is the
//                                                                          nearest match, not the same rule)
//
// Held for 1 day, the shortest OE offers: H3 wins the moment the town is taken. Every other H3 type (gather troops or resources, build a
// grail or a city, find an artifact, take every mine or dwelling, survive N days ...) has no OE counterpart. A map that cannot be won is
// worse than one with a plain rule, so it falls back to Classic, and the import report names what was dropped.
//
// One-player maps are different: tested in the game (2026-12-30), no built-in win condition wins there. So when the map ends up with a single
// player, `planOnePlayerWin` turns the H3 victory into a hidden quest ending in `GameVictory`, built by the same code as the Win conditions script
// templates (script-templates/win-quests.ts).

import type { H3mVictoryCondition, H3mLossCondition } from './h3m-format'
import { LOSS_STANDARD, LOSS_TIMEEXPIRES, LOSS_CASTLE } from './h3m-format'
import {
  VICTORY_ARTIFACT, VICTORY_GATHERTROOP, VICTORY_GATHERRESOURCE, VICTORY_BUILDCITY, VICTORY_BUILDGRAIL, VICTORY_BEATHERO, VICTORY_CAPTURECITY,
  VICTORY_BEATMONSTER, VICTORY_TAKEDWELLINGS, VICTORY_TAKEMINES, VICTORY_TRANSPORTITEM, VICTORY_DEFEAT_ALL_MONSTERS, VICTORY_SURVIVE_TIME, VICTORY_WINSTANDARD,
} from './h3m-format'
import type { Counter, Quest } from '@/types/scenario'
import { surviveQuest, captureAllQuest, defeatSquadsQuest, gatherQuest, timeLimitLossQuest } from '@/lib/script-templates/win-quests'
import { DEFAULT_WIN_OPTIONS, type WinConditionId, type WinOptions } from '@/lib/rmg/win-conditions'

const H3_VICTORY_NAMES: Record<number, string> = {
  [VICTORY_ARTIFACT]: 'Acquire a specific artifact',
  [VICTORY_GATHERTROOP]: 'Accumulate creatures',
  [VICTORY_GATHERRESOURCE]: 'Accumulate resources',
  [VICTORY_BUILDCITY]: 'Upgrade a specific town',
  [VICTORY_BUILDGRAIL]: 'Build a grail structure',
  [VICTORY_BEATHERO]: 'Defeat a specific hero',
  [VICTORY_CAPTURECITY]: 'Capture a specific town',
  [VICTORY_BEATMONSTER]: 'Defeat a specific monster',
  [VICTORY_TAKEDWELLINGS]: 'Flag all creature dwellings',
  [VICTORY_TAKEMINES]: 'Flag all mines',
  [VICTORY_TRANSPORTITEM]: 'Transport a specific artifact',
  [VICTORY_DEFEAT_ALL_MONSTERS]: 'Defeat all monsters',
  [VICTORY_SURVIVE_TIME]: 'Survive for a time',
}

export interface H3WinPlan {
  /** The OE conditions the map gets, in the editor's order. */
  ids: WinConditionId[]
  /** Source position (x, y, z) of the town to capture, when the H3 map asks for one; the caller decides Capital Hold or City Hold. */
  captureCity: { x: number; y: number; z: number } | null
  /** Name of an H3 victory type with no OE counterpart that was dropped, or null. */
  unsupported: string | null
}

function readPosition(special: Record<string, unknown>): { x: number; y: number; z: number } | null {
  const p = special.position as { x?: number; y?: number; z?: number } | undefined
  return p && typeof p.x === 'number' && typeof p.y === 'number' ? { x: p.x, y: p.y, z: p.z ?? 0 } : null
}

/** What the H3 victory condition becomes before the town it names is looked up (see `finishH3WinPlan`). */
export function planH3WinConditions(victory: H3mVictoryCondition): H3WinPlan {
  if (victory.type === VICTORY_WINSTANDARD) return { ids: ['classic'], captureCity: null, unsupported: null }
  const classic = victory.allowNormalVictory === true
  if (victory.type === VICTORY_BEATHERO) return { ids: classic ? ['classic', 'guardians-demise'] : ['guardians-demise'], captureCity: null, unsupported: null }
  if (victory.type === VICTORY_CAPTURECITY) {
    const position = readPosition(victory.special)
    if (position) return { ids: classic ? ['classic'] : [], captureCity: position, unsupported: null }
  }
  return { ids: ['classic'], captureCity: null, unsupported: H3_VICTORY_NAMES[victory.type] ?? `H3 victory type ${victory.type}` }
}

/** Adds the condition for the captured town once the converter knows what that town became: `ownedByPlayer` (a start city) gives Capital Hold,
 *  a neutral town gives City Hold; a town that was not converted drops the condition (named in `unsupported`). */
export function finishH3WinPlan(plan: H3WinPlan, town: 'player' | 'neutral' | 'missing'): H3WinPlan {
  if (!plan.captureCity) return plan
  if (town === 'missing') {
    return { ...plan, ids: plan.ids.length > 0 ? plan.ids : ['classic'], unsupported: H3_VICTORY_NAMES[VICTORY_CAPTURECITY] }
  }
  return { ...plan, ids: [...plan.ids, town === 'player' ? 'capital-hold' : 'city-hold'] }
}

/** Held for one day: H3 wins the moment the town is taken. */
export const H3_WIN_OPTIONS: WinOptions = { ...DEFAULT_WIN_OPTIONS, capitalHoldDays: 1, cityHoldDays: 1 }

// ─── One-player maps ────────────────────────────────────────────────────────────────────────────────────────────

/** H3's resource order (wood, mercury, ore, sulfur, crystal, gems, gold) as OE's `ResCounter` ids; dust is OE's sulfur. */
const H3_RESOURCE_TO_OE = ['wood', 'mercury', 'ore', 'dust', 'crystals', 'gemstones', 'gold']

export interface OnePlayerWinContext {
  /** Entity sids and quest sids start with this (the map name, snake case + "_"). */
  prefix: string
  existingQuests: string[]
  /** The neutral town the capture-a-town victory names, as an `objects[]` id; null when it is a player's start city or was not converted. */
  captureTownId: number | null
  /** The `squads[]` id of a specific monster placed at the source position, or null. */
  monsterSquadAt: (position: { x: number; y: number; z: number }) => number | null
  mineIds: number[]
  dwellingIds: number[]
  /** Every specific monster placed as a `squads[]` entry, and how many neutral guards became random-guard objects instead (a quest cannot name those). */
  allSquadIds: number[]
  randomGuardCount: number
}

export interface OnePlayerWin {
  quest: Quest | null
  counters: Counter[]
  /** Entities the quest names (`objectsProperties.propEntities` rows). */
  entities: { type: number; id: number; sid: string }[]
  /** English, for the import report: what the quest does. */
  description: string | null
  /** The H3 victory that could not be turned into a quest, or null. */
  unsupported: string | null
}

const NONE: OnePlayerWin = { quest: null, counters: [], entities: [], description: null, unsupported: null }

/** The quest a one-player map gets for its H3 victory condition. Standard victory ("defeat every enemy") has no enemy to defeat and gets none. */
export function planOnePlayerWin(victory: H3mVictoryCondition, ctx: OnePlayerWinContext): OnePlayerWin {
  const existing = { quests: ctx.existingQuests }
  const unsupported = (): OnePlayerWin => ({ ...NONE, unsupported: H3_VICTORY_NAMES[victory.type] ?? `H3 victory type ${victory.type}` })
  const targets = (type: 0 | 2, ids: number[]): OnePlayerWin['entities'] => ids.map((id, i) => ({ type, id, sid: `${ctx.prefix}win_target_${i + 1}` }))
  const done = (built: { quest: Quest; counters?: Counter[] }, entities: OnePlayerWin['entities'], description: string): OnePlayerWin =>
    ({ quest: built.quest, counters: built.counters ?? [], entities, description, unsupported: null })

  switch (victory.type) {
    case VICTORY_SURVIVE_TIME: {
      const days = Number(victory.special.days)
      return Number.isFinite(days) && days >= 1 ? done(surviveQuest(ctx.prefix, days, existing), [], `Survive ${days} days`) : unsupported()
    }
    case VICTORY_GATHERRESOURCE: {
      const resource = H3_RESOURCE_TO_OE[Number(victory.special.resourceId)]
      const amount = Number(victory.special.count)
      return resource && Number.isFinite(amount) && amount >= 1 ? done(gatherQuest(ctx.prefix, resource, amount, existing), [], `Gather ${amount} ${resource}`) : unsupported()
    }
    case VICTORY_CAPTURECITY: {
      if (ctx.captureTownId === null) return unsupported()
      const entities = targets(0, [ctx.captureTownId])
      return done(captureAllQuest(ctx.prefix, entities.map((e) => e.sid), existing), entities, 'Capture the town')
    }
    case VICTORY_BEATMONSTER: {
      const position = readPosition(victory.special)
      const squadId = position ? ctx.monsterSquadAt(position) : null
      if (squadId === null) return unsupported()
      const entities = targets(2, [squadId])
      return done(defeatSquadsQuest(ctx.prefix, entities.map((e) => e.sid), existing), entities, 'Defeat the monster')
    }
    case VICTORY_TAKEMINES:
    case VICTORY_TAKEDWELLINGS: {
      const ids = victory.type === VICTORY_TAKEMINES ? ctx.mineIds : ctx.dwellingIds
      if (ids.length === 0) return unsupported()
      const entities = targets(0, ids)
      return done(captureAllQuest(ctx.prefix, entities.map((e) => e.sid), existing), entities, `Capture all ${ids.length} ${victory.type === VICTORY_TAKEMINES ? 'mines' : 'dwellings'}`)
    }
    case VICTORY_DEFEAT_ALL_MONSTERS: {
      if (ctx.allSquadIds.length === 0) return unsupported()
      const entities = targets(2, ctx.allSquadIds)
      const partial = ctx.randomGuardCount > 0 ? ` (the ${ctx.randomGuardCount} random guards are not counted)` : ''
      return done(defeatSquadsQuest(ctx.prefix, entities.map((e) => e.sid), existing), entities, `Defeat all ${ctx.allSquadIds.length} specific monsters${partial}`)
    }
    default:
      return victory.type === VICTORY_WINSTANDARD ? NONE : unsupported()
  }
}

// ─── Loss conditions ────────────────────────────────────────────────────────────────────────────────────────────

export interface LossPlan extends OnePlayerWin {
  /** English, for the import report: what the loss condition became or why it was dropped; null for H3's standard loss. */
  note: string | null
}

/** "Time expires" (the day count is in the header: 2 months = 56) becomes a hidden quest that loses the game on that day (any player count). Losing a given town
 *  or hero has no quest equivalent here yet and is named in the note. Untested in the game: `GameLose` from a quest. */
export function planLoss(loss: H3mLossCondition, ctx: { prefix: string; existingQuests: string[] }): LossPlan {
  if (loss.type === LOSS_STANDARD) return { ...NONE, note: null }
  if (loss.type === LOSS_TIMEEXPIRES) {
    const days = Number(loss.special.days)
    if (Number.isFinite(days) && days >= 1) {
      const built = timeLimitLossQuest(ctx.prefix, days, { quests: ctx.existingQuests })
      return { quest: built.quest, counters: built.counters ?? [], entities: [], description: null, unsupported: null, note: `Time limit: the game is lost after ${days} days` }
    }
  }
  return { ...NONE, note: `Not converted: ${loss.type === LOSS_CASTLE ? 'lose a specific town' : loss.type === LOSS_TIMEEXPIRES ? 'time limit' : 'lose a specific hero'}` }
}
