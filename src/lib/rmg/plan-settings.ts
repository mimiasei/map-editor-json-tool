// ─── The description's wishes for the map, as TSE's own generator settings (issue #332) ──
// The text service only serializes: "few trees, many mountains, never any creature banks" becomes levels and category names from the closed
// lists below, and this file turns them into the numbers the generator reads. Anything not mentioned stays unset, so the dialog's own values
// (or the game template's) still decide it. Levels are loose by design: a model is good at "few" and bad at 0.35.

import type { GameCatalog } from '@/lib/catalog/types'
import type { RmgDifficulty, RmgRichness } from '@/lib/rmg/classic-presets'
import { resolveInteractableSubcategory, type InteractableSubcategory } from '@/lib/map-grid/interactable-subcategories'

export const PLAN_LEVELS = ['none', 'few', 'normal', 'many'] as const
export type PlanLevel = (typeof PLAN_LEVELS)[number]

/** Interactable families a description can ask to leave out. Mines (the zones need them), campaign-only and the catch-all families are not offered. */
export const PLAN_EXCLUDABLE: readonly InteractableSubcategory[] = [
  'creatureBanks', 'heroBoosts', 'dwellings', 'portals', 'resourceStorage', 'altarsOfMagic', 'magicAmplifiers', 'shrines', 'unitTrade', 'adventureSites', 'treasureAwards', 'marketsTrade',
]

export interface PlanSettings {
  /** Scenery families, thinned or boosted. */
  trees?: PlanLevel
  mountains?: PlanLevel
  rocks?: PlanLevel
  /** Overall amount of scenery. */
  obstacles?: PlanLevel
  /** Treasure piles and rewards. */
  treasure?: PlanLevel
  /** Interactable sites (banks, shrines, ...). */
  interactables?: PlanLevel
  /** Guards on the map. */
  guards?: PlanLevel
  /** Layout and object layers of Generate on map (the full generator ignores them). */
  water?: PlanLevel
  hills?: PlanLevel
  rivers?: PlanLevel
  roads?: PlanLevel
  mines?: PlanLevel
  /** The ids of the dialog's own richness and difficulty choices. */
  richness?: RmgRichness
  difficulty?: RmgDifficulty
  /** Interactable families to leave out entirely. */
  exclude?: InteractableSubcategory[]
}

const LEVEL_KEYS = ['trees', 'mountains', 'rocks', 'obstacles', 'treasure', 'interactables', 'guards', 'water', 'hills', 'rivers', 'roads', 'mines'] as const
const RICHNESS_IDS: readonly string[] = ['poor', 'modest', 'medium', 'rich', 'very_rich']
const DIFFICULTY_IDS: readonly string[] = ['easy', 'normal', 'hard', 'impossible', 'deadly', 'hell']

/** Keeps what is valid and drops the rest: a stray key or a level the lists do not know costs only that one wish. */
export function cleanSettings(raw: unknown): PlanSettings | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const out: PlanSettings = {}
  for (const key of LEVEL_KEYS) {
    const v = r[key]
    if (typeof v === 'string' && (PLAN_LEVELS as readonly string[]).includes(v)) out[key] = v as PlanLevel
  }
  if (typeof r.richness === 'string' && RICHNESS_IDS.includes(r.richness)) out.richness = r.richness as RmgRichness
  if (typeof r.difficulty === 'string' && DIFFICULTY_IDS.includes(r.difficulty)) out.difficulty = r.difficulty as RmgDifficulty
  const exclude = Array.isArray(r.exclude) ? r.exclude.filter((x): x is InteractableSubcategory => (PLAN_EXCLUDABLE as readonly unknown[]).includes(x)) : []
  if (exclude.length > 0) out.exclude = [...new Set(exclude)]
  return Object.keys(out).length > 0 ? out : undefined
}

export interface PlanGenerationOverrides {
  obstacleScale?: number
  sceneryKeep?: { trees?: number; mountains?: number; rocks?: number }
  treasureDensity?: number
  interactableDensity?: number
  squadDensity?: number
  disabledInteractableSids?: string[]
}

const AMOUNT = {
  // "none" is not 0: with no scatter the border closing fills the gaps with more walls, so a map with no scenery ends up with more of it
  obstacles: { none: 0.25, few: 0.5, normal: 1, many: 1.6 },
  treasure: { none: 0, few: 0.5, normal: 1, many: 2 },
  interactables: { none: 0, few: 0.1, normal: 0.25, many: 0.4 },
  guards: { none: 0, few: 0.2, normal: 0.45, many: 0.8 },
} as const

/** The generator values for a plan's settings. Only what the settings mention is set; `existingDisabled` stays disabled. */
export function settingsToOverrides(settings: PlanSettings | undefined, catalog: GameCatalog | null, existingDisabled: string[] = []): PlanGenerationOverrides {
  if (!settings) return {}
  const out: PlanGenerationOverrides = {}
  const families = [settings.trees, settings.mountains, settings.rocks]
  // "many" of one family means more scenery overall, with the families that were not asked for held at their old amount
  const boost = families.includes('many') ? 2 : 1
  const scale = (settings.obstacles ? AMOUNT.obstacles[settings.obstacles] : 1) * boost
  if (settings.obstacles || boost > 1) out.obstacleScale = scale
  const keepOf = (level: PlanLevel | undefined): number | undefined =>
    level === 'none' ? 0 : level === 'few' ? 0.3 : level === 'many' ? 1 : level === 'normal' ? 1 / boost : boost > 1 ? 1 / boost : undefined
  const keep = { trees: keepOf(settings.trees), mountains: keepOf(settings.mountains), rocks: keepOf(settings.rocks) }
  if (keep.trees !== undefined || keep.mountains !== undefined || keep.rocks !== undefined) out.sceneryKeep = keep
  if (settings.treasure) out.treasureDensity = AMOUNT.treasure[settings.treasure]
  if (settings.interactables) out.interactableDensity = AMOUNT.interactables[settings.interactables]
  if (settings.guards) out.squadDensity = AMOUNT.guards[settings.guards]
  if (settings.exclude?.length && catalog) {
    const families = new Set<string>(settings.exclude)
    const sids = catalog.mapObjects.map((o) => o.id).filter((sid) => families.has(resolveInteractableSubcategory(sid)))
    out.disabledInteractableSids = [...new Set([...existingDisabled, ...sids])]
  }
  return out
}
