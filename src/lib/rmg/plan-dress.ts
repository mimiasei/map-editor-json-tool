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
import { DEFAULT_WIN_OPTIONS } from './win-conditions'
import { buildBorderBands } from './zone-border-bands'
import { addPortalsBetweenLandmasses } from './portals-on-map'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { extractMapContext } from '@/lib/map-extract'
import type { MapContainer } from '@/lib/map-write'
import { dedupeSid, generateDisplayNameSid } from '@/lib/slugify'
import { mapNameSnakeCase, mintCustomHeroSid } from '@/lib/zip-export'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { CustomHeroDefinition } from '@/types/hero'
import type { CustomArtifactDefinition } from '@/types/custom-artifact'
import { mintCustomSid } from '@/lib/zip-export'
import { createSeededRng } from './seeded-rng'
import { isBossZone, PLAN_FACTIONS, type PlanGoalKind, type ZonePlan } from './zone-plan'

export interface GoalTarget {
  kind: PlanGoalKind
  /** What a quest points at: a town's entity sid (capture), a squad's (defeat) or the enemy hero's sid (hero). */
  sid?: string
  /** The name the story uses: the goal zone's name, or the enemy hero's name for kind hero. */
  name: string
  /** Capture only: days the town must be held for the win (the game's City Hold rule marks the town); the story then gives no victory itself. */
  holdDays?: number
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
  /** The weekly monsters: for every week a list of squads (a squad template sid, a tile, a strength), to become one hidden quest. */
  weeklyMonsters: { squad: string; node: number; value: number }[][] | null
  /** The plan's story outline tied to entities on this map, or null when it has none or a slot found nothing to point at. */
  storyBinding: StoryBinding | null
}

/** The ring of guards around the enemy hero's city: how many, and each one's value by the zone's danger 1 to 5. */
const BOSS_GUARD_COUNT = 6
/** Tiles on each side of the border kept free of the portals a lone boss's zone gets. */
const PORTAL_MOAT = 3
const BOSS_GUARD_VALUE = [15000, 25000, 40000, 70000, 110000]
/** A faction's real roster heroes (not campaign or tutorial ones), as start-heroes.ts picks them. */
const FACTION_HERO_ID = /^(human|necro|demon|dungeon|unfrozen|nature)_hero_\d+$/
/** Squad templates for the factions' own monsters by unit tier (campaign and hand-made ones, squad_c_*, squad_cm_*, squad_m*, *_custom_*, are left out). */
const WEEKLY_SQUAD_ID = /^squad_(human|undead|demon|dungeon|nature|unfrozen)_(one_unit|two_unit|three_units?|td)/
/** How strong a weekly squad is by its unit tier 1 to 7: my own numbers, set against the templates' required values (tier 2 starts at about 2500, tier 4 at about 4300). Untested in the game. */
const WEEKLY_SQUAD_VALUE = [1500, 3000, 5000, 8000, 12000, 18000, 30000]
const CITY_SIDS = new Set(['city-spawner', 'random-city'])

export function dressPlannedMap(
  container: MapContainer,
  plan: ZonePlan,
  zoneIdByNode: ArrayLike<number>,
  options: { mapName: string; catalog: GameCatalog | null; existingHeroSids?: string[]; existingArtifactIds?: string[]; holdDays?: number },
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
  let goalTownId: number | null = null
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
    if (zoneId === goalZoneId && (plan.goal.kind === 'capture' || plan.goal.kind === 'defeat')) {
      const sid = `${snake}_goal_town`
      result = applyMapEdit(result, { kind: 'assignEntitySid', entityType: town.type, entityId: town.id, sid }).container
      captureGoal = { kind: 'capture', sid, name: zone.name }
      goalTown = { node: town.node }
      if (plan.goal.kind === 'capture') goalTownId = town.id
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
  const blockedTiles = buildBlockedTileSet({ sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, placedObjects: ctx.placedObjects, levelsMap: ctx.levelsMap, climbsMap: ctx.climbsMap, waterMap: ctx.waterMap }, options.catalog)
  const guardRing = (center: number, zoneId: number, danger: number, fraction: string, from: number, label: string): void => {
    const taken = new Set<number>(ctx.placedObjects.map((o) => o.node))
    const tx = center % ctx.sizeX
    const tz = Math.floor(center / ctx.sizeX)
    const value = BOSS_GUARD_VALUE[Math.min(4, Math.max(0, danger - 1))]
    const additions: { node: number; sid: string; randomSquadOverrides: { requestedValue: number; fraction: string } }[] = []
    const chosen: number[] = []
    for (let r = from; r <= from + 7 && chosen.length < BOSS_GUARD_COUNT; r++) {
      for (let k = 0; k < 24 && chosen.length < BOSS_GUARD_COUNT; k++) {
        const a = (k / 24) * Math.PI * 2
        const x = Math.round(tx + Math.cos(a) * r)
        const z = Math.round(tz + Math.sin(a) * r)
        if (x < 0 || z < 0 || x >= ctx.sizeX || z >= ctx.sizeZ) continue
        const node = z * ctx.sizeX + x
        if (zoneIdByNode[node] !== zoneId || blockedTiles.has(node) || taken.has(node)) continue
        if (chosen.some((c) => Math.hypot((c % ctx.sizeX) - x, Math.floor(c / ctx.sizeX) - z) < 4)) continue
        chosen.push(node)
        additions.push({ node, sid: 'random-squad', randomSquadOverrides: { requestedValue: value, fraction } })
      }
    }
    if (additions.length > 0) result = applyMapEdit(result, { kind: 'paintObjects', additions, deletions: [] }).container
    else notes.push(`The enemy stronghold ${label} found no free tile for its guards.`)
  }
  const boss = plan.zones.find((z) => isBossZone(plan, z) && z.role === 'start')
  if (boss) {
    const zoneId = plan.zones.indexOf(boss)
    const spawner = towns.find((t) => t.sid === 'city-spawner' && zoneIdByNode[t.node] === zoneId)
    if (spawner) guardRing(spawner.node, zoneId, boss.danger, spawner.spawnerInfo?.factionSid ?? '', 5, boss.name)
  }

  // A boss with no city: a lone hero of one player (a hero needs an owner: the player of the boss's faction, else the last player) standing in its walled-in zone,
  // with a ring of guards. The zone's links are portals; the portal ends inside the zone are switched off, so the way in is one-way and the boss cannot leave.
  // Untested in the game (an inactive portal is the official guide's "exit portal").
  let loneBossSid: string | null = null
  if (plan.boss) {
    const lone = plan.boss
    const zoneId = plan.zones.findIndex((z) => z.id === lone.zone)
    const zone = plan.zones[zoneId]
    const cities = towns.filter((t) => t.sid === 'city-spawner')
    const factionOf = (t: (typeof cities)[number]): string | undefined => {
      const z = plan.zones[zoneIdByNode[t.node]]
      return (z?.faction ? PLAN_FACTIONS[z.faction] : undefined) ?? t.spawnerInfo?.factionSid
    }
    const wanted = lone.faction ? PLAN_FACTIONS[lone.faction] : undefined
    const ownerCity = (wanted ? cities.find((t) => factionOf(t) === wanted) : undefined) ?? cities[cities.length - 1]
    const owner = ownerCity?.spawnerInfo?.owner
    const faction = wanted ?? (ownerCity ? factionOf(ownerCity) : undefined)
    const taken = new Set([...heroSidByZone.values(), ...customHeroes.map((h) => h.sourceHeroSid)])
    const heroes = (options.catalog?.heroes ?? []).filter((h) => h.raw && !h.id.startsWith('tutorial') && !taken.has(h.id))
    const base = heroes.find((h) => h.fraction === faction && FACTION_HERO_ID.test(h.id)) ?? heroes.find((h) => h.fraction === faction) ?? heroes[0]
    const zoneNodes: number[] = []
    for (let n = 0; n < ctx.sizeX * ctx.sizeZ; n++) if (zoneIdByNode[n] === zoneId) zoneNodes.push(n)

    // The way in: a portal pair from the zone next to it by the plan's link. A map that already has a portal into the zone keeps it; otherwise the pair is made
    // here, between the two zones' land with a moat of PORTAL_MOAT tiles left out of it, so no portal stands where the zone is walled.
    const endsOf = (c: typeof ctx) => c.placedObjects.filter((o) => o.portalInfo && zoneIdByNode[o.node] === zoneId && o.portalInfo.targetNode !== undefined && zoneIdByNode[o.portalInfo.targetNode] !== zoneId)
    let live = ctx
    let portalEnds = endsOf(live)
    const link = plan.links.find((l) => l.a === lone.zone || l.b === lone.zone)
    const partner = link ? plan.zones.findIndex((z) => z.id === (link.a === lone.zone ? link.b : link.a)) : -1
    if (portalEnds.length === 0 && options.catalog && partner >= 0) {
      const sizeX = ctx.sizeX
      const sizeZ = ctx.sizeZ
      const touches = (n: number, other: number): boolean => {
        for (let dz = -PORTAL_MOAT; dz <= PORTAL_MOAT; dz++) for (let dx = -PORTAL_MOAT; dx <= PORTAL_MOAT; dx++) {
          const x = (n % sizeX) + dx
          const z = Math.floor(n / sizeX) + dz
          if (x >= 0 && z >= 0 && x < sizeX && z < sizeZ && zoneIdByNode[z * sizeX + x] === other) return true
        }
        return false
      }
      const isLand = (n: number): boolean => ctx.waterMap[n] === 0 && ((zoneIdByNode[n] === zoneId && !touches(n, partner)) || (zoneIdByNode[n] === partner && !touches(n, zoneId)))
      const catalogById = new Map(options.catalog.mapObjects.map((o) => [o.id, o]))
      const starts = cities.filter((t) => zoneIdByNode[t.node] === partner).map((t) => t.node)
      const placed = addPortalsBetweenLandmasses(result, catalogById, sizeX, sizeZ, isLand, starts)
      if (placed.report.pairs > 0) {
        result = placed.container
        live = extractMapContext(containerToRawBlocks(result))
        for (const n of buildBlockedTileSet({ sizeX, sizeZ, placedObjects: live.placedObjects, levelsMap: live.levelsMap, climbsMap: live.climbsMap, waterMap: live.waterMap }, options.catalog)) blockedTiles.add(n)
        portalEnds = endsOf(live)
      }
    }

    // The zone's wall: the generator leaves gaps in it (the accessibility pass opens them), so every walkable tile of the zone that touches a walkable tile of another zone
    // gets a one-tile obstacle, but only when a portal leads in (a sealed zone with no portal could not be entered at all). The surroundings of a portal inside the zone stay open.
    if (portalEnds.length > 0 && options.catalog) {
      const catalogById = new Map(options.catalog.mapObjects.map((o) => [o.id, o]))
      const bands = buildBorderBands(options.catalog.mapObjects, catalogById)
      const portalNear = live.placedObjects.filter((o) => o.portalInfo && zoneIdByNode[o.node] === zoneId).map((o) => o.node)
      const plugs: { node: number; sid: string }[] = []
      for (const n of zoneNodes) {
        if (blockedTiles.has(n)) continue
        const x = n % ctx.sizeX
        const z = Math.floor(n / ctx.sizeX)
        let leaks = false
        for (let dz = -1; dz <= 1 && !leaks; dz++) {
          for (let dx = -1; dx <= 1 && !leaks; dx++) {
            const nx = x + dx
            const nz = z + dz
            if (nx < 0 || nz < 0 || nx >= ctx.sizeX || nz >= ctx.sizeZ) continue
            const m = nz * ctx.sizeX + nx
            if (zoneIdByNode[m] !== zoneId && !blockedTiles.has(m)) leaks = true
          }
        }
        if (!leaks || portalNear.some((p) => Math.hypot((p % ctx.sizeX) - x, Math.floor(p / ctx.sizeX) - z) < 2)) continue
        const pools = bands.pools[(ctx.tilesMap[n] >= 1 && ctx.tilesMap[n] <= 7 ? ctx.tilesMap[n] : 1) as 1]
        const pool = pools.tiny.length > 0 ? pools.tiny : pools.smallMountains.length > 0 ? pools.smallMountains : pools.rocks
        if (pool.length === 0) continue
        plugs.push({ node: n, sid: pool[plugs.length % pool.length] })
      }
      if (plugs.length > 0) {
        result = applyMapEdit(result, { kind: 'paintObjects', additions: plugs, deletions: [] }).container
        for (const p of plugs) blockedTiles.add(p.node)
      }
    } else {
      notes.push(`The boss zone ${zone.name} could not get a portal into it, so it is not walled in.`)
    }

    // the free tile of the zone nearest to where the boss stands (the plan's position on the picture, else the zone's middle)
    const portalNodes = live.placedObjects.filter((o) => o.portalInfo).map((o) => o.node)
    let tx = zoneNodes.reduce((sum, n) => sum + (n % ctx.sizeX), 0) / Math.max(1, zoneNodes.length)
    let tz = zoneNodes.reduce((sum, n) => sum + Math.floor(n / ctx.sizeX), 0) / Math.max(1, zoneNodes.length)
    if (lone.at) {
      tx = Math.min(ctx.sizeX - 1, Math.max(0, Math.floor((lone.at.x / 1000) * ctx.sizeX)))
      tz = ctx.sizeZ - 1 - Math.min(ctx.sizeZ - 1, Math.max(0, Math.floor((lone.at.y / 1000) * ctx.sizeZ)))
    }
    const occupied = new Set<number>(live.placedObjects.map((o) => o.node))
    let spot = -1
    let best = Infinity
    for (const n of zoneNodes) {
      if (blockedTiles.has(n) || occupied.has(n) || portalNodes.some((p) => Math.hypot((p % ctx.sizeX) - (n % ctx.sizeX), Math.floor(p / ctx.sizeX) - Math.floor(n / ctx.sizeX)) < 3)) continue
      const d = Math.hypot((n % ctx.sizeX) - tx, Math.floor(n / ctx.sizeX) - tz)
      if (d < best) { best = d; spot = n }
    }
    if (owner === undefined || !base?.raw || spot < 0) {
      notes.push(`The boss ${lone.name} could not be placed: ${owner === undefined ? 'there is no player city to own it' : !base?.raw ? 'the game has no hero to copy' : 'its zone has no free tile'}.`)
    } else {
      const heroSid = mintCustomHeroSid(options.mapName, [...(options.existingHeroSids ?? []), ...customHeroes.map((h) => h.heroSid)])
      const added = applyMapEdit(result, { kind: 'addObject', entityType: 0, sid: 'random-hero', node: spot })
      result = applyMapEdit(added.container, { kind: 'setObjectOwner', entityType: 0, entityId: added.newId!, owner }).container
      result = applyMapEdit(result, { kind: 'setObjectHero', entityType: 0, entityId: added.newId!, heroSid }).container
      customHeroes.push({ heroSid, sourceHeroSid: base.id, definition: { ...base.raw, id: heroSid, name: nameToken(lone.name) } })
      loneBossSid = heroSid
      guardRing(spot, zoneId, zone.danger, faction ?? '', 3, lone.name)
      // the way in is one-way: the portal ends inside the zone only receive
      for (const o of portalEnds) result = applyMapEdit(result, { kind: 'setPortalTarget', entityType: 0, entityId: o.id, isActive: false }).container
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

  // Monsters that arrive every week: one batch of squads per week, each at a free tile of its own (a quest spawns them at the same tiles every time it runs,
  // so there is a trigger per week). Tiles are free land next to no object (decorations stand all over a map, so only one tile of room is kept) and far from the players' cities. The squad is a real template of the wanted
  // unit tier (1 to 7) of a faction's own monsters, at a strength by tier within what the template allows. Untested in the game.
  const WEEKS = 12
  let weeklyMonsters: PlanDressResult['weeklyMonsters'] = null
  if (plan.weeklyMonsters && options.catalog) {
    const w = plan.weeklyMonsters
    const wanted = w.faction ? PLAN_FACTIONS[w.faction] : undefined
    const factions = wanted ? [wanted] : ['human', 'undead', 'demon', 'dungeon', 'nature', 'unfrozen']
    const templates = new Map<string, { id: string; requiredValue: number; maxValue: number }[]>()
    for (const t of options.catalog.squadTemplates) {
      if (t.tier < w.tierMin || t.tier > w.tierMax || !factions.includes(t.fraction) || !WEEKLY_SQUAD_ID.test(t.id) || t.id.includes('_custom_')) continue
      const key = `${t.fraction}|${t.tier}`
      templates.set(key, [...(templates.get(key) ?? []), t])
    }
    if (templates.size === 0) {
      notes.push('The weekly monsters found no squad of those tiers in the game data.')
    } else {
      const rng = createSeededRng((Array.from(`${options.mapName}|${plan.title}`).reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 0x7fffffff) || 1)
      const blocked = buildBlockedTileSet({ sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, placedObjects: ctx.placedObjects, levelsMap: ctx.levelsMap, climbsMap: ctx.climbsMap, waterMap: ctx.waterMap }, options.catalog)
      const taken = new Uint8Array(ctx.sizeX * ctx.sizeZ)
      const mark = (node: number, r: number) => {
        const x0 = node % ctx.sizeX
        const z0 = Math.floor(node / ctx.sizeX)
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          const x = x0 + dx
          const z = z0 + dz
          if (x >= 0 && z >= 0 && x < ctx.sizeX && z < ctx.sizeZ) taken[z * ctx.sizeX + x] = 1
        }
      }
      for (const o of ctx.placedObjects) mark(o.node, 1)
      for (const t of towns.filter((x) => x.sid === 'city-spawner')) mark(t.node, 12)
      const free: number[] = []
      for (let n = 0; n < taken.length; n++) if (!taken[n] && !blocked.has(n) && ctx.waterMap[n] === 0 && !ctx.roadsMap[n]) free.push(n)
      for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [free[i], free[j]] = [free[j], free[i]] }
      const weeks: { squad: string; node: number; value: number }[][] = Array.from({ length: WEEKS }, () => [])
      const keys = [...templates.keys()]
      let w0 = 0
      for (const node of free) {
        if (w0 >= WEEKS * w.count) break
        if (taken[node]) continue
        const key = keys[Math.floor(rng() * keys.length)]
        const list = templates.get(key)!
        const t = list[Math.floor(rng() * list.length)]
        const tier = Number(key.split('|')[1])
        const value = Math.min(t.maxValue, Math.max(t.requiredValue, Math.round(WEEKLY_SQUAD_VALUE[tier - 1] * (0.85 + rng() * 0.45))))
        weeks[w0 % WEEKS].push({ squad: t.id, node, value })
        mark(node, 2)
        w0++
      }
      if (w0 < WEEKS * w.count) notes.push(`The weekly monsters found room for ${w0} of the ${WEEKS * w.count} squads wanted.`)
      weeklyMonsters = weeks.filter((x) => x.length > 0)
    }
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
    const heroSid = loneBossSid ?? heroSidByZone.get(goalZoneId)
    if (heroSid) goal = { kind: 'hero', sid: heroSid, name: plan.boss?.name ?? (goalZone.hero || goalZone.name) }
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
  // Holding the goal town is the game's City Hold win rule (Classic stays on beside it); it marks the town itself, so the quest must not give the victory.
  const holdDays = options.holdDays ?? 0
  if (goal?.kind === 'capture' && goalTownId !== null && holdDays > 0) {
    result = applyMapEdit(result, { kind: 'setWinConditions', active: ['classic', 'city-hold'], options: { ...DEFAULT_WIN_OPTIONS, cityHoldDays: holdDays }, cityHoldId: goalTownId }).container
    goal.holdDays = holdDays
  }
  return { container: result, named: named.size, goal, tokens, customHeroes, customArtifacts, notes, weeklyMonsters, storyBinding }
}
