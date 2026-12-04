// ─── Put the plan's names and goal on the generated map (issue #332) ────────────
// The generator knows the zones only as numbers. The plan's zone order is the template's zone order, so zone N of the map is plan.zones[N]:
// each zone's first town gets the zone's name, a start zone's hero can be renamed, and the goal is wired up by its kind:
//   capture: the goal zone's town gets an entity sid a quest can point at;
//   defeat:  the guard squad nearest that town gets one (falls back to capture when the zone has no concrete squad);
//   hero:    the enemy start zone's hero (a quest watches it with HeroKill; the hero's own sid is the target, nothing to tag).
// Same rules as the H3 import: a town's `customCityName` is a localization sid (plain text would show as "LOC:<text>" in the game), and a
// renamed hero is a custom clone of the generated one with its own name token. The caller registers `tokens` and `customHeroes` in the project.
// Not played in the game.

import type { GameCatalog } from '@/lib/catalog/types'
import { applyMapEdit } from '@/lib/map-save'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { extractMapContext } from '@/lib/map-extract'
import type { MapContainer } from '@/lib/map-write'
import { dedupeSid, generateDisplayNameSid } from '@/lib/slugify'
import { mapNameSnakeCase, mintCustomHeroSid } from '@/lib/zip-export'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { CustomHeroDefinition } from '@/types/hero'
import type { CustomArtifactDefinition } from '@/types/custom-artifact'
import { mintCustomSid } from '@/lib/zip-export'
import { isBossZone, PLAN_FACTIONS, type PlanGoalKind, type ZonePlan } from './zone-plan'

export interface GoalTarget {
  kind: PlanGoalKind
  /** What a quest points at: a town's entity sid (capture), a squad's (defeat) or the enemy hero's sid (hero). */
  sid?: string
  /** The name the story uses: the goal zone's name, or the enemy hero's name for kind hero. */
  name: string
}

/** The entities a story's slots point at, with the names the story uses for them. */
export interface StoryBinding {
  slots: Record<string, string[]>
  names: Record<string, string>
}

export interface PlanDressResult {
  container: MapContainer
  /** Towns that got a zone name. */
  named: number
  goal: GoalTarget | null
  /** Localization sid -> text, for the towns' and heroes' names. */
  tokens: Record<string, string>
  /** Renamed heroes, to register with the project (they ship in the publish zip). */
  customHeroes: CustomHeroDefinition[]
  /** Custom items the heroes carry (their ids are in the heroes' startArtifacts), to register with the project. */
  customArtifacts: CustomArtifactDefinition[]
  /** Things the plan asked for that the map could not give (for the log). */
  notes: string[]
  /** The plan's story outline tied to entities on this map, or null when it has none or a slot found nothing to point at. */
  storyBinding: StoryBinding | null
}

/** The ring of guards around the enemy hero's city: how many, and each one's value by the zone's danger 1 to 5. */
const BOSS_GUARD_COUNT = 6
const BOSS_GUARD_VALUE = [15000, 25000, 40000, 70000, 110000]
/** A faction's real roster heroes (not campaign or tutorial ones), as start-heroes.ts picks them. */
const FACTION_HERO_ID = /^(human|necro|demon|dungeon|unfrozen|nature)_hero_\d+$/
const CITY_SIDS = new Set(['city-spawner', 'random-city'])

export function dressPlannedMap(
  container: MapContainer,
  plan: ZonePlan,
  zoneIdByNode: ArrayLike<number>,
  options: { mapName: string; catalog: GameCatalog | null; existingHeroSids?: string[]; existingArtifactIds?: string[] },
): PlanDressResult {
  const snake = mapNameSnakeCase(options.mapName)
  const tokens: Record<string, string> = {}
  const takenTokens: string[] = []
  const notes: string[] = []
  const nameToken = (text: string): string => {
    const sid = dedupeSid(`${snake}_${generateDisplayNameSid(text, [])}`, takenTokens)
    takenTokens.push(sid)
    tokens[sid] = text
    return sid
  }
  const ctx = extractMapContext(containerToRawBlocks(container))
  const named = new Set<number>()
  let result = container
  const townByZone = new Map<number, { type: number; id: number; node: number }>()
  let captureGoal: GoalTarget | null = null
  let goalTown: { node: number } | null = null
  const goalZoneId = plan.zones.findIndex((z) => z.id === plan.goal.zone)
  const towns = ctx.placedObjects.filter((o) => CITY_SIDS.has(o.sid) && o.type === 0)
  // player towns first, so a start zone's own city is the one that carries its name
  towns.sort((a, b) => Number(b.sid === 'city-spawner') - Number(a.sid === 'city-spawner'))
  for (const town of towns) {
    const zoneId = zoneIdByNode[town.node]
    const zone = plan.zones[zoneId]
    if (!zone || named.has(zoneId)) continue
    named.add(zoneId)
    townByZone.set(zoneId, town)
    result = applyMapEdit(result, { kind: 'setCityName', entityType: town.type, entityId: town.id, customCityName: nameToken(zone.name) }).container
    if (zoneId === goalZoneId && plan.goal.kind !== 'hero') {
      const sid = `${snake}_goal_town`
      result = applyMapEdit(result, { kind: 'assignEntitySid', entityType: town.type, entityId: town.id, sid }).container
      captureGoal = { kind: 'capture', sid, name: zone.name }
      goalTown = { node: town.node }
    }
  }

  // A start zone's hero: a clone of the hero the generator gave that player (same faction, skills and army) under the name the plan chose.
  const customHeroes: CustomHeroDefinition[] = []
  const heroSidByZone = new Map<number, string>()
  const rosterUsed = new Set<string>()
  plan.zones.forEach((zone, zoneId) => {
    if (zone.role !== 'start') return
    const spawner = towns.find((t) => t.sid === 'city-spawner' && zoneIdByNode[t.node] === zoneId)
    let sourceSid = spawner?.spawnerInfo?.heroSid
    // A faction the plan names: the city takes it and the hero comes from that faction's own roster (the generator gave the city the faction of its land).
    const wanted = zone.faction ? PLAN_FACTIONS[zone.faction] : undefined
    if (spawner && wanted && spawner.spawnerInfo?.factionSid !== wanted) {
      const roster = (options.catalog?.heroes ?? []).filter((h) => h.fraction === wanted && FACTION_HERO_ID.test(h.id))
      const pick = roster.find((h) => !rosterUsed.has(h.id)) ?? roster[0]
      result = applyMapEdit(result, { kind: 'setCityFaction', entityType: spawner.type, entityId: spawner.id, factionSid: wanted }).container
      if (pick) {
        rosterUsed.add(pick.id)
        result = applyMapEdit(result, { kind: 'setHeroSid', entityType: spawner.type, entityId: spawner.id, heroSid: pick.id }).container
        sourceSid = pick.id
      } else {
        notes.push(`The faction ${zone.faction} has no hero to give ${zone.name}.`)
      }
    }
    if (sourceSid && sourceSid !== 'random') heroSidByZone.set(zoneId, sourceSid)
    if (!zone.hero) return
    const base = sourceSid && sourceSid !== 'random' ? options.catalog?.heroes.find((h) => h.id === sourceSid)?.raw : undefined
    if (!spawner || !sourceSid || !base) return
    const heroSid = mintCustomHeroSid(options.mapName, [...(options.existingHeroSids ?? []), ...customHeroes.map((h) => h.heroSid)])
    result = applyMapEdit(result, { kind: 'setHeroSid', entityType: spawner.type, entityId: spawner.id, heroSid }).container
    customHeroes.push({ heroSid, sourceHeroSid: sourceSid, definition: { ...base, id: heroSid, name: nameToken(zone.hero) } })
    heroSidByZone.set(zoneId, heroSid)
  })

  // Extra heroes beside a start zone's city: a free-standing random-hero owned by that zone's player, set to a custom hero (a clone of another
  // catalog hero of the player's faction, under the plan's name), on a free tile near the city. Untested in the game.
  if (plan.heroes?.length) {
    const blocked = buildBlockedTileSet({ sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, placedObjects: ctx.placedObjects, levelsMap: ctx.levelsMap, climbsMap: ctx.climbsMap, waterMap: ctx.waterMap }, options.catalog)
    const occupied = new Set<number>(ctx.placedObjects.map((o) => o.node))
    for (const extra of plan.heroes) {
      const zoneId = plan.zones.findIndex((z) => z.id === extra.zone)
      const spawner = towns.find((t) => t.sid === 'city-spawner' && zoneIdByNode[t.node] === zoneId)
      const owner = spawner?.spawnerInfo?.owner
      const ownHero = spawner?.spawnerInfo?.heroSid
      const faction = (plan.zones[zoneId].faction ? PLAN_FACTIONS[plan.zones[zoneId].faction!] : undefined) ?? options.catalog?.heroes.find((h) => h.id === ownHero)?.fraction
      const used = new Set(customHeroes.map((h) => h.sourceHeroSid))
      const base = options.catalog?.heroes.find((h) => h.raw && !h.id.startsWith('tutorial') && h.fraction === faction && h.id !== ownHero && !used.has(h.id)) ?? options.catalog?.heroes.find((h) => h.raw && !h.id.startsWith('tutorial') && h.id !== ownHero && !used.has(h.id))
      if (!spawner || owner === undefined || !base?.raw) {
        notes.push(`The extra hero ${extra.name} could not be made: the start zone has no player city or no hero to copy.`)
        continue
      }
      // the nearest free tile at least 3 tiles from the city, in the same zone
      const tx = spawner.node % ctx.sizeX
      const tz = Math.floor(spawner.node / ctx.sizeX)
      let spot = -1
      let best = Infinity
      for (let dz = -12; dz <= 12; dz++) {
        for (let dx = -12; dx <= 12; dx++) {
          const x = tx + dx
          const z = tz + dz
          if (x < 0 || z < 0 || x >= ctx.sizeX || z >= ctx.sizeZ) continue
          const node = z * ctx.sizeX + x
          const d = Math.hypot(dx, dz)
          if (d < 3 || d >= best || zoneIdByNode[node] !== zoneId || blocked.has(node) || occupied.has(node)) continue
          best = d
          spot = node
        }
      }
      if (spot < 0) {
        notes.push(`The extra hero ${extra.name} found no free tile next to the city.`)
        continue
      }
      occupied.add(spot)
      const heroSid = mintCustomHeroSid(options.mapName, [...(options.existingHeroSids ?? []), ...customHeroes.map((h) => h.heroSid)])
      const added = applyMapEdit(result, { kind: 'addObject', entityType: 0, sid: 'random-hero', node: spot })
      result = applyMapEdit(added.container, { kind: 'setObjectOwner', entityType: 0, entityId: added.newId!, owner }).container
      result = applyMapEdit(result, { kind: 'setObjectHero', entityType: 0, entityId: added.newId!, heroSid }).container
      customHeroes.push({ heroSid, sourceHeroSid: base.id, definition: { ...base.raw, id: heroSid, name: nameToken(extra.name) } })
    }
  }

  // The boss's stronghold: the generator guards the way into a zone only where a road crosses its border, which a zone can lack, so the enemy
  // hero's city also gets a ring of strong guards of its own faction (by the zone's danger). Untested in the game.
  const boss = plan.zones.find((z) => isBossZone(plan, z))
  if (boss) {
    const zoneId = plan.zones.indexOf(boss)
    const spawner = towns.find((t) => t.sid === 'city-spawner' && zoneIdByNode[t.node] === zoneId)
    if (spawner) {
      const blocked = buildBlockedTileSet({ sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, placedObjects: ctx.placedObjects, levelsMap: ctx.levelsMap, climbsMap: ctx.climbsMap, waterMap: ctx.waterMap }, options.catalog)
      const taken = new Set<number>(ctx.placedObjects.map((o) => o.node))
      const tx = spawner.node % ctx.sizeX
      const tz = Math.floor(spawner.node / ctx.sizeX)
      const value = BOSS_GUARD_VALUE[Math.min(4, Math.max(0, boss.danger - 1))]
      const additions: { node: number; sid: string; randomSquadOverrides: { requestedValue: number; fraction: string } }[] = []
      const chosen: number[] = []
      for (let r = 5; r <= 12 && chosen.length < BOSS_GUARD_COUNT; r++) {
        for (let k = 0; k < 24 && chosen.length < BOSS_GUARD_COUNT; k++) {
          const a = (k / 24) * Math.PI * 2
          const x = Math.round(tx + Math.cos(a) * r)
          const z = Math.round(tz + Math.sin(a) * r)
          if (x < 0 || z < 0 || x >= ctx.sizeX || z >= ctx.sizeZ) continue
          const node = z * ctx.sizeX + x
          if (zoneIdByNode[node] !== zoneId || blocked.has(node) || taken.has(node)) continue
          if (chosen.some((c) => Math.hypot((c % ctx.sizeX) - x, Math.floor(c / ctx.sizeX) - z) < 4)) continue
          chosen.push(node)
          additions.push({ node, sid: 'random-squad', randomSquadOverrides: { requestedValue: value, fraction: spawner.spawnerInfo?.factionSid ?? '' } })
        }
      }
      if (additions.length > 0) result = applyMapEdit(result, { kind: 'paintObjects', additions, deletions: [] }).container
      else notes.push(`The enemy stronghold ${boss.name} found no free tile for its guards.`)
    }
  }

  // Custom items: a copy of a real item of the wanted kind (same slot, strength and icon) under the plan's name and text, given to the hero
  // on the first turn by the managed starting-items quest (hero-start-items.ts). Untested in the game.
  const customArtifacts: CustomArtifactDefinition[] = []
  const slotOfKind: Record<string, string> = { weapon: 'left_hand', offhand: 'right_hand', helmet: 'head', armor: 'armor', cloak: 'back', boots: 'boots', ring: 'ring', belt: 'belt' }
  const heroSidByName = new Map<string, string>()
  for (const h of customHeroes) {
    const token = h.definition.name as string
    const text = tokens[token]
    if (text) heroSidByName.set(text.toLowerCase(), h.heroSid)
  }
  for (const item of plan.items ?? []) {
    const heroSid = heroSidByName.get(item.hero.toLowerCase())
    const hero = customHeroes.find((h) => h.heroSid === heroSid)
    const pool = (options.catalog?.artifacts ?? []).filter((a) => a.raw && a.slot === slotOfKind[item.kind] && !/campaign|tutorial/.test(a.id))
    const wanted = item.rarity ?? 'epic'
    const swordLike = item.kind === 'weapon' ? (a: { name: string }) => /sword|blade|saber|sabre/i.test(a.name) : () => false
    const base = pool.find((a) => a.rarity === wanted && swordLike(a)) ?? pool.find((a) => swordLike(a) && a.rarity !== 'common') ?? pool.find((a) => a.rarity === wanted) ?? pool[0]
    if (!hero || !base?.raw) {
      notes.push(`The item ${item.name} could not be made: ${!hero ? 'its hero has no custom hero on the map' : 'the game has no item of that kind to copy'}.`)
      continue
    }
    const id = mintCustomSid(options.mapName, 'artifact', [...(options.existingArtifactIds ?? []), ...customArtifacts.map((a) => a.id)])
    const nameSid = nameToken(item.name)
    const descSid = nameToken(item.description ?? `${item.name}, carried by ${item.hero}.`)
    const mapObject = options.catalog?.mapObjects.find((o) => o.category === 'artifacts' && o.id === base.id)?.raw
    customArtifacts.push({
      id,
      sourceArtifactId: base.id,
      template: { ...base.raw, id, name: nameSid, description: descSid, narrativeDescription: descSid },
      ...(mapObject ? { mapObjectTemplate: { ...mapObject, id } } : {}),
    })
    hero.startArtifacts = [...(hero.startArtifacts ?? []), id]
  }

  let goal: GoalTarget | null = captureGoal
  const goalZone = plan.zones[goalZoneId]
  if (plan.goal.kind === 'defeat' && goalZone) {
    // The concrete guard squads of the goal zone (random-squad placeholders have no fixed identity to point a quest at); the one nearest the town.
    const squads = ctx.placedObjects.filter((o) => o.type === 2 && zoneIdByNode[o.node] === goalZoneId)
    const sizeX = ctx.sizeX
    const near = (node: number): number => (goalTown ? Math.hypot((node % sizeX) - (goalTown.node % sizeX), Math.floor(node / sizeX) - Math.floor(goalTown.node / sizeX)) : 0)
    const guard = [...squads].sort((a, b) => near(a.node) - near(b.node))[0]
    if (guard) {
      const sid = `${snake}_goal_guard`
      result = applyMapEdit(result, { kind: 'assignEntitySid', entityType: guard.type, entityId: guard.id, sid }).container
      goal = { kind: 'defeat', sid, name: goalZone.name }
    } else {
      notes.push(`The goal zone "${goalZone.name}" has no guard squad to defeat; the goal is its town instead.`)
    }
  } else if (plan.goal.kind === 'hero' && goalZone) {
    const heroSid = heroSidByZone.get(goalZoneId)
    if (heroSid) goal = { kind: 'hero', sid: heroSid, name: goalZone.hero || goalZone.name }
    else notes.push(`The enemy start zone "${goalZone.name}" has no hero to defeat; the story has no goal quest.`)
  }

  // The story outline: every slot points at a town, a guard squad or some sites in its zone (a slot with no zone: the goal zone).
  let storyBinding: StoryBinding | null = null
  if (plan.story) {
    const slots: Record<string, string[]> = {}
    const names: Record<string, string> = {}
    const used = new Set<number>()
    const interactable = new Set((options.catalog?.mapObjects ?? []).filter((o) => o.category === 'interactables' || o.tag === 'Interact').map((o) => o.id))
    let ok = true
    for (const slot of plan.story.slots) {
      const zoneId = slot.zone ? plan.zones.findIndex((z) => z.id === slot.zone) : goalZoneId
      const zone = plan.zones[zoneId]
      const anchor = townByZone.get(zoneId)?.node
      const distance = (node: number): number => (anchor === undefined ? 0 : Math.hypot((node % ctx.sizeX) - (anchor % ctx.sizeX), Math.floor(node / ctx.sizeX) - Math.floor(anchor / ctx.sizeX)))
      const want = slot.cardinality === 'one' ? 1 : Math.max(slot.min, 1)
      let found: { type: number; id: number; node: number }[] = []
      if (zone) {
        if (slot.entityKind === 'town') {
          const town = townByZone.get(zoneId)
          if (town) found = [town]
        } else if (slot.entityKind === 'squad') {
          found = ctx.placedObjects.filter((o) => o.type === 2 && zoneIdByNode[o.node] === zoneId && !used.has(o.node)).sort((a, b) => distance(a.node) - distance(b.node))
        } else {
          found = ctx.placedObjects.filter((o) => o.type === 0 && interactable.has(o.sid) && !CITY_SIDS.has(o.sid) && zoneIdByNode[o.node] === zoneId && !used.has(o.node)).sort((a, b) => distance(a.node) - distance(b.node))
        }
      }
      found = found.slice(0, want)
      if (found.length < Math.min(want, slot.min || 1)) {
        notes.push(`The story needs ${slot.entityKind === 'town' ? 'a town' : slot.entityKind === 'squad' ? 'guards' : 'sites'} in "${zone?.name ?? slot.zone ?? 'the goal zone'}" for "${slot.label}", and the map has none there.`)
        ok = false
        continue
      }
      slots[slot.id] = found.map((e, k) => {
        used.add(e.node)
        // a town the goal or the naming step already tagged keeps that sid
        const existing = slot.entityKind === 'town' && captureGoal && zoneId === goalZoneId ? captureGoal.sid : undefined
        const sid = existing ?? `${snake}_${slot.id}${found.length > 1 ? `_${k + 1}` : ''}`
        if (!existing) result = applyMapEdit(result, { kind: 'assignEntitySid', entityType: e.type, entityId: e.id, sid }).container
        names[sid] = zone.name
        return sid
      })
    }
    if (ok) storyBinding = { slots, names }
  }
  return { container: result, named: named.size, goal, tokens, customHeroes, customArtifacts, notes, storyBinding }
}
