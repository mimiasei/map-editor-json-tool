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
import { extractMapContext } from '@/lib/map-extract'
import type { MapContainer } from '@/lib/map-write'
import { dedupeSid, generateDisplayNameSid } from '@/lib/slugify'
import { mapNameSnakeCase, mintCustomHeroSid } from '@/lib/zip-export'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { CustomHeroDefinition } from '@/types/hero'
import type { PlanGoalKind, ZonePlan } from './zone-plan'

export interface GoalTarget {
  kind: PlanGoalKind
  /** What a quest points at: a town's entity sid (capture), a squad's (defeat) or the enemy hero's sid (hero). */
  sid?: string
  /** The name the story uses: the goal zone's name, or the enemy hero's name for kind hero. */
  name: string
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
  /** Things the plan asked for that the map could not give (for the log). */
  notes: string[]
}

const CITY_SIDS = new Set(['city-spawner', 'random-city'])

export function dressPlannedMap(
  container: MapContainer,
  plan: ZonePlan,
  zoneIdByNode: ArrayLike<number>,
  options: { mapName: string; catalog: GameCatalog | null; existingHeroSids?: string[] },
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
  plan.zones.forEach((zone, zoneId) => {
    if (zone.role !== 'start') return
    const spawner = towns.find((t) => t.sid === 'city-spawner' && zoneIdByNode[t.node] === zoneId)
    const sourceSid = spawner?.spawnerInfo?.heroSid
    if (sourceSid && sourceSid !== 'random') heroSidByZone.set(zoneId, sourceSid)
    if (!zone.hero) return
    const base = sourceSid && sourceSid !== 'random' ? options.catalog?.heroes.find((h) => h.id === sourceSid)?.raw : undefined
    if (!spawner || !sourceSid || !base) return
    const heroSid = mintCustomHeroSid(options.mapName, [...(options.existingHeroSids ?? []), ...customHeroes.map((h) => h.heroSid)])
    result = applyMapEdit(result, { kind: 'setHeroSid', entityType: spawner.type, entityId: spawner.id, heroSid }).container
    customHeroes.push({ heroSid, sourceHeroSid: sourceSid, definition: { ...base, id: heroSid, name: nameToken(zone.hero) } })
    heroSidByZone.set(zoneId, heroSid)
  })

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
  return { container: result, named: named.size, goal, tokens, customHeroes, notes }
}
