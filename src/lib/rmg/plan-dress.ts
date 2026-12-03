// ─── Put the plan's names on the generated map (issue #332) ─────────────────────
// The generator knows the zones only as numbers. The plan's zone order is the template's zone order, so zone N of the map is plan.zones[N]:
// each zone's first town gets the zone's name, the goal zone's town gets an entity sid so a quest can point at it, and a start zone's hero can be
// renamed. Same rules as the H3 import: a town's `customCityName` is a localization sid (plain text would show as "LOC:<text>" in the game), and a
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
import type { ZonePlan } from './zone-plan'

export interface GoalTown {
  /** The entity sid the story's capture quest points at. */
  sid: string
  /** The name the town was given (the goal zone's name). */
  name: string
}

export interface PlanDressResult {
  container: MapContainer
  /** Towns that got a zone name. */
  named: number
  goal: GoalTown | null
  /** Localization sid -> text, for the towns' and heroes' names. */
  tokens: Record<string, string>
  /** Renamed heroes, to register with the project (they ship in the publish zip). */
  customHeroes: CustomHeroDefinition[]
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
  const nameToken = (text: string): string => {
    const sid = dedupeSid(`${snake}_${generateDisplayNameSid(text, [])}`, takenTokens)
    takenTokens.push(sid)
    tokens[sid] = text
    return sid
  }
  const ctx = extractMapContext(containerToRawBlocks(container))
  const named = new Set<number>()
  let result = container
  let goal: GoalTown | null = null
  const towns = ctx.placedObjects.filter((o) => CITY_SIDS.has(o.sid) && o.type === 0)
  // player towns first, so a start zone's own city is the one that carries its name
  towns.sort((a, b) => Number(b.sid === 'city-spawner') - Number(a.sid === 'city-spawner'))
  for (const town of towns) {
    const zoneId = zoneIdByNode[town.node]
    const zone = plan.zones[zoneId]
    if (!zone || named.has(zoneId)) continue
    named.add(zoneId)
    result = applyMapEdit(result, { kind: 'setCityName', entityType: town.type, entityId: town.id, customCityName: nameToken(zone.name) }).container
    if (zone.id === plan.goal.zone) {
      const sid = `${snake}_goal_town`
      result = applyMapEdit(result, { kind: 'assignEntitySid', entityType: town.type, entityId: town.id, sid }).container
      goal = { sid, name: zone.name }
    }
  }

  // A start zone's hero: a clone of the hero the generator gave that player (same faction, skills and army) under the name the plan chose.
  const customHeroes: CustomHeroDefinition[] = []
  plan.zones.forEach((zone, zoneId) => {
    if (zone.role !== 'start' || !zone.hero) return
    const spawner = towns.find((t) => t.sid === 'city-spawner' && zoneIdByNode[t.node] === zoneId)
    const sourceSid = spawner?.spawnerInfo?.heroSid
    const base = sourceSid && sourceSid !== 'random' ? options.catalog?.heroes.find((h) => h.id === sourceSid)?.raw : undefined
    if (!spawner || !sourceSid || !base) return
    const heroSid = mintCustomHeroSid(options.mapName, [...(options.existingHeroSids ?? []), ...customHeroes.map((h) => h.heroSid)])
    result = applyMapEdit(result, { kind: 'setHeroSid', entityType: spawner.type, entityId: spawner.id, heroSid }).container
    customHeroes.push({ heroSid, sourceHeroSid: sourceSid, definition: { ...base, id: heroSid, name: nameToken(zone.hero) } })
  })
  return { container: result, named: named.size, goal, tokens, customHeroes }
}
