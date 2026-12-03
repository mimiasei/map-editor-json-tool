// ─── Put the plan's names on the generated map (issue #332) ─────────────────────
// The generator knows the zones only as numbers. The plan's zone order is the template's zone order, so zone N of the map is plan.zones[N]:
// each zone's first town gets the zone's name, and the goal zone's town gets an entity sid so a quest can point at it. Not played in the game.

import { applyMapEdit } from '@/lib/map-save'
import { extractMapContext } from '@/lib/map-extract'
import type { MapContainer } from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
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
}

const CITY_SIDS = new Set(['city-spawner', 'random-city'])

/** `mapSnake` is the map name in snake case (the story namer's prefix), so the goal sid cannot collide with another map's. */
export function dressPlannedMap(container: MapContainer, plan: ZonePlan, zoneIdByNode: ArrayLike<number>, mapSnake: string): PlanDressResult {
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
    result = applyMapEdit(result, { kind: 'setCityName', entityType: town.type, entityId: town.id, customCityName: zone.name }).container
    if (zone.id === plan.goal.zone) {
      const sid = `${mapSnake}_goal_town`
      result = applyMapEdit(result, { kind: 'assignEntitySid', entityType: town.type, entityId: town.id, sid }).container
      goal = { sid, name: zone.name }
    }
  }
  return { container: result, named: named.size, goal }
}
