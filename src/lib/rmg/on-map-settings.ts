// ─── Every value of the Generate on this map dialog, in one object ───────────────────────────────────────────────
// One object so an AI plan can set the whole dialog at once (planToOnMapSettings in plan-on-map.ts) and Clear plan can put the user's own values back.

import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import type { RmgDifficulty, RmgRichness } from './classic-presets'
import { DECORATION_TYPES, TREASURE_TYPES, type DecorationType, type TreasureType } from './generate-on-map'

export const ALL_BIOMES: readonly BiomeId[] = [1, 2, 3, 4, 5, 6, 7]
export const DEFAULT_DECORATION_DENSITY = 0.35

export interface OnMapSettings {
  richness: RmgRichness
  difficulty: RmgDifficulty
  terrainOn: boolean
  terrainMode: 'zones' | 'patches' | 'defined'
  terrainScope: 'unpainted' | 'all'
  terrainBiomes: Set<BiomeId>
  bordersOn: boolean
  waterOn: boolean
  waterChance: number
  elevationOn: boolean
  hillChance: number
  minesOn: boolean
  roadsOn: boolean
  spurChance: number
  riversOn: boolean
  riverCount: number
  treasuresOn: boolean
  treasureDensity: number
  treasureTypes: Set<TreasureType>
  decorationsOn: boolean
  decorationTypes: Set<DecorationType>
  decorationDensity: number
  biomePurity: number
  highContrast: boolean
  interactablesOn: boolean
  interactableDensity: number
  disabledSids: Set<string>
  encountersOn: boolean
  encounterDensity: number
  guardExisting: boolean
}

/** A fresh object each time: the Sets are never shared between callers. */
export const defaultOnMapSettings = (): OnMapSettings => ({
  richness: 'medium',
  difficulty: 'normal',
  terrainOn: false,
  terrainMode: 'zones',
  terrainScope: 'unpainted',
  terrainBiomes: new Set(ALL_BIOMES),
  bordersOn: false,
  waterOn: false,
  waterChance: 0.4,
  elevationOn: false,
  hillChance: 0.5,
  minesOn: false,
  roadsOn: false,
  spurChance: 0.8,
  riversOn: false,
  riverCount: 2,
  treasuresOn: true,
  treasureDensity: 1,
  treasureTypes: new Set(TREASURE_TYPES),
  decorationsOn: true,
  decorationTypes: new Set(DECORATION_TYPES),
  decorationDensity: DEFAULT_DECORATION_DENSITY,
  biomePurity: 0.9,
  highContrast: false,
  interactablesOn: true,
  interactableDensity: 0.25,
  disabledSids: new Set(),
  encountersOn: true,
  encounterDensity: 0.45,
  guardExisting: false,
})
