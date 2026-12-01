// ─── Hero movement model (level-1 hero, no skills) ────────────────────────────
// What is verified and what is not (see the plan, "Hero movement in Olden Era"):
//  - In Core.zip: terrain `penalty` 0.40 (0.80 on Sand) in DB/map/tiles/tiles.json, road `bonus` 0.20 / 0.30 in DB/map/roads/roads.json, the
//    native biome of each faction (DB/fractions/*.json) and of every hero (`nativeBiome` in DB/heroes/**).
//  - Not in any data file (compiled into the game): the daily movement points, the base cost per tile, the diagonal cost, the exact native rule.
//    The defaults below come from a fan site that says it extracted them from the game files (heavenlyforge.gg, "Movement") and from the
//    developer's Steam post that confirms the two penalties. They are UNTESTED in the game; the Reach panel lets the user edit all of them.
//  - Assumed where no source speaks: a road tile costs base * (1 - bonus) whatever the terrain (the sources give road costs on native terrain only).

import type { GameCatalog } from '@/lib/catalog/types'

export interface MovementParams {
  /** Movement points a hero gets every day (unspent points are lost). */
  mpPerDay: number
  /** Cost of one straight step on native terrain. */
  stepCost: number
  /** Extra cost on terrain that is not the hero's native one (0.4 = +40 %). */
  nonNativePenalty: number
  /** Extra cost on Sand (native to nobody). */
  desertPenalty: number
  /** Cost reduction of road id 1 and road id 2. */
  roadBonus1: number
  roadBonus2: number
  /** A diagonal step costs floor(straight * this). */
  diagonalFactor: number
  allowDiagonal: boolean
  /** A diagonal step may pass between two blocked tiles. Verified in the game on the test map testDiagonal: a hero walks from (31,25) to (32,26) with
   *  (31,26) and (32,25) both blocked, while a chest with all eight neighbours blocked stays out of reach. Off: both tiles beside the step must be free. */
  diagonalSqueeze: boolean
}

export const DEFAULT_MOVEMENT: MovementParams = {
  mpPerDay: 175,
  stepCost: 10,
  nonNativePenalty: 0.4,
  desertPenalty: 0.8,
  roadBonus1: 0.2,
  roadBonus2: 0.3,
  diagonalFactor: 1.4,
  allowDiagonal: true,
  diagonalSqueeze: true,
}

/** tilesMap biome ids, from DB/map/tiles/tiles.json. */
export const BIOME_ID_BY_NAME: Record<string, number> = { Grass: 1, Sand: 2, Deathland: 3, Snow: 4, Autumn: 5, Lava: 6, Dirt: 7 }
export const SAND_BIOME = 2

/** Native biome per faction id (DB/fractions/*.json), for when the catalog is not loaded. */
const FACTION_BIOME_ID: Record<string, number> = { human: 1, undead: 3, unfrozen: 4, nature: 5, demon: 6, dungeon: 7 }

export function biomeIdOf(name: string | undefined): number | null {
  return name ? BIOME_ID_BY_NAME[name] ?? null : null
}

/** The native biome (tilesMap id) of a start: its own hero when one is named, else its faction; null when random (no native terrain is assumed). */
export function nativeBiomeOf(info: { factionSid?: string; heroSid?: string }, catalog: GameCatalog | null): number | null {
  if (info.heroSid && info.heroSid !== 'random') {
    const hero = catalog?.heroes.find((h) => h.id === info.heroSid)
    const id = biomeIdOf((hero?.raw as { nativeBiome?: string } | undefined)?.nativeBiome)
    if (id !== null) return id
  }
  if (info.factionSid) {
    const id = biomeIdOf(catalog?.factions.find((f) => f.id === info.factionSid)?.biome)
    return id ?? FACTION_BIOME_ID[info.factionSid] ?? null
  }
  return null
}

/** Faction ids a hero can belong to, for the per-player faction choice. */
export const FACTION_CHOICES = Object.keys(FACTION_BIOME_ID)
export const nativeBiomeOfFaction = (factionSid: string): number | null => FACTION_BIOME_ID[factionSid] ?? null

export interface StepCosts {
  /** Index = biome * 3 + road (road 0 none, 1, 2). */
  straight: Int32Array
  diagonal: Int32Array
}

/** Whole-point cost of entering a tile, for a hero whose native biome is `native` (null: none). */
export function buildStepCosts(params: MovementParams, native: number | null): StepCosts {
  const straight = new Int32Array(8 * 3)
  const diagonal = new Int32Array(8 * 3)
  const diag = (s: number): number => Math.floor(s * params.diagonalFactor + 1e-9)
  for (let biome = 0; biome < 8; biome++) {
    const penalty = biome === native ? 0 : biome === SAND_BIOME ? params.desertPenalty : params.nonNativePenalty
    const bare = Math.round(params.stepCost * (1 + penalty))
    for (let road = 0; road < 3; road++) {
      const bonus = road === 1 ? params.roadBonus1 : road === 2 ? params.roadBonus2 : 0
      const s = road === 0 ? bare : Math.max(1, Math.round(params.stepCost * (1 - bonus)))
      straight[biome * 3 + road] = s
      diagonal[biome * 3 + road] = diag(s)
    }
  }
  return { straight, diagonal }
}
