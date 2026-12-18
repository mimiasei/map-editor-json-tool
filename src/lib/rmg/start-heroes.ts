// ─── A faction and a named starting hero for every player city ───────────────────────────────────────────────────────────────────────────────
// Shared by the full random map generator and the map built from an image: a player city placed by the editor has neither, and the map must not go to the game that way.

import type { GameCatalog } from '@/lib/catalog/types'
import { setCityFaction, setCitySpawnHero, upsertPropHero } from '@/lib/map-write'
import { BIOME_FACTION } from '@/lib/map-grid/squad-pool'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'

export interface PlayerStart {
  /** The city spawner's object id (entityType 0): the blank map numbers them 0.. in player order. */
  spawnerId: number
  /** The biome whose faction the city gets. A biome without a faction (Sand) leaves the start unconfigured, so callers pass the biome of the land around it instead. */
  biome: BiomeId
  /** A faction the user already chose for this city: it keeps it and only gets the hero. */
  faction?: string
}

export function assignStartFactionsAndHeroes(options: {
  block1: Uint8Array
  block2: Uint8Array
  catalog: GameCatalog
  starts: PlayerStart[]
  /** Every start gets the random faction and a random hero (the game picks) instead of the faction of its land. */
  randomFaction: boolean
  /** Faction sids a start may not get: a start whose land belongs to one (or that is random) gets a random allowed faction instead; a faction the user chose is kept. */
  banned?: ReadonlySet<string>
  rng: () => number
}): { block1: Uint8Array; block2: Uint8Array } {
  const { catalog, starts, randomFaction, rng } = options
  let block1 = options.block1
  let block2 = options.block2
  // Every real player city on every known-working sample map (Broken_Alliance,
  // Stormlight) ships with a real, named starting hero (propHeroes isDefined:true)
  // — RMG previously gave none at all (propHeroes stayed completely empty), which
  // is what actually froze the game at 100% load: real player.log testing showed
  // the AI's per-frame hero-resolution pass fails identically for all 177 catalog
  // heroes when propHeroes has zero entries (Stormlight, with 5 real entries,
  // fails for none), crashing with an uncaught exception in AI area-processing
  // code. A prior fix attempt only synced the propCities.spawnHero flag to match
  // the (still-empty) propHeroes table — that kept the flag/table consistent but
  // never put real data in the table, so it didn't change the crash at all.
  // Assigning every player a real hero is also a deliberate design choice, not
  // just a crash workaround — a template-driven generation may override this.
  const usedHeroSids = new Set<string>()
  for (const { spawnerId, biome, faction: chosen } of starts) {
    // Random faction: the city (and its starting hero) stay "random" for the game to pick.
    let faction = chosen ?? (randomFaction ? '' : BIOME_FACTION[biome])
    if (chosen === undefined && options.banned && options.banned.size > 0 && faction !== undefined && (faction === '' || options.banned.has(faction))) {
      const allowed = Object.values(BIOME_FACTION).filter((f) => !options.banned?.has(f))
      if (allowed.length > 0) faction = allowed[Math.floor(rng() * allowed.length)]
    }
    if (faction === undefined) continue
    const result = setCityFaction(block1, block2, 0, spawnerId, faction)
    block1 = result.block1Chunk
    block2 = result.block2Chunk
    if (faction === '') {
      // A random-faction start keeps a hero slot (a real propHeroes row, "random") so the game still picks one.
      const randomHero = setCitySpawnHero(block1, block2, 0, spawnerId, true)
      block1 = randomHero.block1Chunk
      block2 = randomHero.block2Chunk
      continue
    }

    // A plain /^[a-z]+_hero_\d+$/ shape isn't enough — Core/DB/heroes/campaign_tutorial
    // ships e.g. "tutorial_hero_2" and Core/DB/heroes/campaign ships e.g.
    // "campaign_hero_4", both matching that shape too. Only these 6 real per-faction
    // roster prefixes (Core/DB/heroes/humans|necros|demons|dungeon|unfrozen|nature)
    // are meant for a generic skirmish/random-map start; confirmed via every real
    // sample's own sids (e.g. Stormlight's human_hero_9/nature_hero_10/demon_hero_9/necro_hero_9).
    const factionHeroes = catalog.heroes.filter((h) => h.fraction === faction && /^(human|necro|demon|dungeon|unfrozen|nature)_hero_\d+$/.test(h.id))
    const unusedFactionHeroes = factionHeroes.filter((h) => !usedHeroSids.has(h.id))
    const heroPool = unusedFactionHeroes.length > 0 ? unusedFactionHeroes : factionHeroes
    if (heroPool.length === 0) continue // no catalog heroes for this faction — leave unconfigured rather than guess
    const hero = heroPool[Math.floor(rng() * heroPool.length)]
    usedHeroSids.add(hero.id)

    const spawnResult = setCitySpawnHero(block1, block2, 0, spawnerId, true)
    block1 = spawnResult.block1Chunk
    block2 = spawnResult.block2Chunk
    const heroResult = upsertPropHero(block1, block2, 0, spawnerId, hero.id)
    block1 = heroResult.block1Chunk
    block2 = heroResult.block2Chunk
  }
  return { block1, block2 }
}
