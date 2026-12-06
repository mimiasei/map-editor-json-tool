// ─── A zone plan on a map painted from a picture (issue #332, picture + plan) ──────────────────────────────────────────────────────
// The picture gives the map its shape (land, water, biomes, cities: read from its pixels by TSE); the plan gives it meaning: names, danger, the goal, heroes, items, the
// story. Each plan zone says where it lies on the picture (`at`, 0 to 1000 from the left and from the top), which is matched to the map's own regions, and Generate on map then
// runs as usual. What the plan adds afterwards, on the finished map:
//   * guards the run placed are scaled by the danger of the region they stand in, and by the plan's "guards" level;
//   * the same dressing as a generated map (plan-dress.ts): town and hero names, the goal quest, the enemy stronghold, extra heroes, items, the story;
//   * a town for the goal zone when the picture gave it none (the run places cities only for the players).
// Not played in the game.

import type { GameCatalog } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { applyMapEdit } from '@/lib/map-save'
import type { WinConditionId, WinOptions } from '@/lib/rmg/win-conditions'
import type { MapContainer } from '@/lib/map-write'
import type { OnMapLayers } from './generate-on-map'
import { cleanSettings, settingsToOverrides } from './plan-settings'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { MapContext, PlacedObject } from '@/types/map-context'
import { dressPlannedMap, type PlanDressResult } from './plan-dress'
import type { PlanLevel } from './plan-settings'
import type { ZonePlan } from './zone-plan'
import { zonesFromTerrain } from './zones-from-terrain'

/** How much a guard's value is scaled by the danger (1 to 5) of the region it stands in. */
const GUARD_SCALE_BY_DANGER = [0.5, 0.8, 1, 1.5, 2.2]
/** What the plan's levels for guards, treasure and sites multiply (none keeps a little). */
export const ON_MAP_LEVEL_FACTOR: Record<PlanLevel, number> = { none: 0.1, few: 0.5, normal: 1, many: 2.2 }
/** The most a scaled guard is worth: the top of the generator's own guard bands. */
const MAX_GUARD_VALUE = 150000
/** A start zone owns the ground this close to its city, so a neighbour zone's nearest-position match cannot take it. */
const CITY_CLAIM_RADIUS = 7
/** How far from a zone's position to look for land when the position falls in water. */
const LAND_SEARCH_RADIUS = 24

/** The tile a position on the picture falls on: image rows run down from the top, the map's z up from the bottom. */
export function pointToNode(at: { x: number; y: number }, sizeX: number, sizeZ: number): number {
  const x = Math.min(sizeX - 1, Math.max(0, Math.floor((at.x / 1000) * sizeX)))
  const row = Math.min(sizeZ - 1, Math.max(0, Math.floor((at.y / 1000) * sizeZ)))
  return (sizeZ - 1 - row) * sizeX + x
}

export interface OnMapPlanMatch {
  /** Plan zone index of every tile (-1: no plan zone claims it). */
  planZoneByNode: Int32Array
  /** The terrain region each plan zone's position falls in (-1: it has no position or no land near it). */
  regionOfZone: number[]
  /** The player city each start zone's position is nearest to. */
  cityOfZone: Map<number, PlacedObject>
  notes: string[]
}

/** Matches the plan's zones to the map's regions by position, and each start zone to the nearest player city. */
export function matchPlanToMap(plan: ZonePlan, ctx: MapContext): OnMapPlanMatch {
  const { sizeX, sizeZ } = ctx
  const notes: string[] = []
  const cities = ctx.placedObjects.filter((o) => o.type === 0 && o.sid === 'city-spawner')
  const terrain = zonesFromTerrain({ sizeX, sizeZ, tilesMap: ctx.tilesMap, startNodes: cities.map((c) => c.node) })
  const isWater = (n: number) => ctx.waterMap[n] !== 0
  const landNear = (node: number): number => {
    if (!isWater(node)) return node
    const x0 = node % sizeX
    const z0 = Math.floor(node / sizeX)
    let best = -1
    let bestD = Infinity
    for (let dz = -LAND_SEARCH_RADIUS; dz <= LAND_SEARCH_RADIUS; dz++) {
      for (let dx = -LAND_SEARCH_RADIUS; dx <= LAND_SEARCH_RADIUS; dx++) {
        const x = x0 + dx
        const z = z0 + dz
        if (x < 0 || z < 0 || x >= sizeX || z >= sizeZ) continue
        const n = z * sizeX + x
        const d = dx * dx + dz * dz
        if (!isWater(n) && d < bestD) { best = n; bestD = d }
      }
    }
    return best
  }
  const atNode = plan.zones.map((z) => (z.at ? landNear(pointToNode(z.at, sizeX, sizeZ)) : -1))
  const regionOfZone = atNode.map((n) => (n >= 0 ? terrain.zoneIdByNode[n] : -1))
  plan.zones.forEach((z, i) => { if (regionOfZone[i] < 0) notes.push(`The zone ${z.name} has no position on the picture, so it does not shape the map.`) })

  // Player cities: the nearest unused city to each start zone's position, closest pairs first.
  const cityOfZone = new Map<number, PlacedObject>()
  const pairs: { zone: number; city: PlacedObject; d: number }[] = []
  plan.zones.forEach((z, i) => {
    if (z.role !== 'start' || atNode[i] < 0) return
    for (const city of cities) pairs.push({ zone: i, city, d: Math.hypot((city.node % sizeX) - (atNode[i] % sizeX), Math.floor(city.node / sizeX) - Math.floor(atNode[i] / sizeX)) })
  })
  pairs.sort((a, b) => a.d - b.d)
  const usedCities = new Set<number>()
  for (const p of pairs) {
    if (cityOfZone.has(p.zone) || usedCities.has(p.city.node)) continue
    cityOfZone.set(p.zone, p.city)
    usedCities.add(p.city.node)
  }
  // A start zone with no position (a plan made without the picture) takes the next city nobody has.
  plan.zones.forEach((z, i) => {
    if (z.role !== 'start' || cityOfZone.has(i) || z.at) return
    const free = cities.find((c) => !usedCities.has(c.node))
    if (free) { cityOfZone.set(i, free); usedCities.add(free.node) }
  })
  plan.zones.forEach((z, i) => { if (z.role === 'start' && !cityOfZone.has(i)) notes.push(`The start zone ${z.name} found no player city on the map.`) })

  const planZoneByNode = new Int32Array(sizeX * sizeZ).fill(-1)
  const zonesOfRegion = new Map<number, number[]>()
  regionOfZone.forEach((r, i) => { if (r >= 0) zonesOfRegion.set(r, [...(zonesOfRegion.get(r) ?? []), i]) })
  for (let n = 0; n < planZoneByNode.length; n++) {
    const candidates = zonesOfRegion.get(terrain.zoneIdByNode[n])
    if (!candidates) continue
    if (candidates.length === 1) { planZoneByNode[n] = candidates[0]; continue }
    let best = candidates[0]
    let bestD = Infinity
    for (const i of candidates) {
      const d = Math.hypot((atNode[i] % sizeX) - (n % sizeX), Math.floor(atNode[i] / sizeX) - Math.floor(n / sizeX))
      if (d < bestD) { best = i; bestD = d }
    }
    planZoneByNode[n] = best
  }
  // The ground around a player's city belongs to that player's zone.
  for (const [zone, city] of cityOfZone) {
    const cx = city.node % sizeX
    const cz = Math.floor(city.node / sizeX)
    for (let z = Math.max(0, cz - CITY_CLAIM_RADIUS); z <= Math.min(sizeZ - 1, cz + CITY_CLAIM_RADIUS); z++) {
      for (let x = Math.max(0, cx - CITY_CLAIM_RADIUS); x <= Math.min(sizeX - 1, cx + CITY_CLAIM_RADIUS); x++) {
        if (Math.hypot(x - cx, z - cz) <= CITY_CLAIM_RADIUS) planZoneByNode[z * sizeX + x] = zone
      }
    }
  }
  return { planZoneByNode, regionOfZone, cityOfZone, notes }
}

/** The guards a run placed (random squads that were not on the map before), scaled by the danger of the plan zone they stand in. */
function scaleNewGuards(container: MapContainer, before: MapContext, plan: ZonePlan, match: OnMapPlanMatch): { container: MapContainer; scaled: number } {
  const after = extractMapContext(containerToRawBlocks(container))
  const known = new Set(before.placedObjects.filter((o) => o.type === 0 && o.sid === 'random-squad').map((o) => o.id))
  const guards = LEVEL_GUARDS(plan)
  const entries: { entityType: number; entityId: number; requestedValue: number }[] = []
  for (const o of after.placedObjects) {
    if (o.type !== 0 || o.sid !== 'random-squad' || known.has(o.id) || !o.randomSquadValue) continue
    const zone = match.planZoneByNode[o.node]
    const danger = zone >= 0 ? plan.zones[zone].danger : 3
    const value = Math.min(MAX_GUARD_VALUE, Math.round(o.randomSquadValue * GUARD_SCALE_BY_DANGER[danger - 1] * guards))
    if (value !== o.randomSquadValue) entries.push({ entityType: 0, entityId: o.id, requestedValue: value })
  }
  if (entries.length === 0) return { container, scaled: 0 }
  return { container: applyMapEdit(container, { kind: 'setRandomSquadValues', entries }).container, scaled: entries.length }
}

const LEVEL_GUARDS = (plan: ZonePlan): number => ON_MAP_LEVEL_FACTOR[plan.settings?.guards ?? 'normal']

/** A free tile close to the zone's centre for a town the picture did not give it. */
function freeTileNear(ctx: MapContext, catalog: GameCatalog | null, node: number, region: (n: number) => boolean): number {
  const blocked = buildBlockedTileSet({ sizeX: ctx.sizeX, sizeZ: ctx.sizeZ, placedObjects: ctx.placedObjects, levelsMap: ctx.levelsMap, climbsMap: ctx.climbsMap, waterMap: ctx.waterMap }, catalog)
  const occupied = new Set(ctx.placedObjects.map((o) => o.node))
  const x0 = node % ctx.sizeX
  const z0 = Math.floor(node / ctx.sizeX)
  let best = -1
  let bestD = Infinity
  for (let dz = -15; dz <= 15; dz++) {
    for (let dx = -15; dx <= 15; dx++) {
      const x = x0 + dx
      const z = z0 + dz
      if (x < 1 || z < 3 || x >= ctx.sizeX - 1 || z >= ctx.sizeZ - 1) continue
      const n = z * ctx.sizeX + x
      const d = dx * dx + dz * dz
      if (d < bestD && region(n) && !blocked.has(n) && !occupied.has(n) && ctx.waterMap[n] === 0 && !ctx.roadsMap[n]) { best = n; bestD = d }
    }
  }
  return best
}

export interface AppliedOnMapPlan {
  container: MapContainer
  dressed: PlanDressResult
  /** Lines for the log: what could not be matched or placed. */
  notes: string[]
  guardsScaled: number
}

/**
 * Puts a plan on the map Generate on map just finished. `before` is the map as it was when the run started (to tell the guards the run placed from the user's own).
 * The goal zone gets a town if it has none, then the map is dressed as a generated one is.
 */
export function applyPlanToMap(args: {
  container: MapContainer
  before: MapContainer
  plan: ZonePlan
  catalog: GameCatalog
  mapName: string
  existingHeroSids?: string[]
  existingArtifactIds?: string[]
  /** The game win conditions the plan asked for; left out while it is just Classic. */
  win?: { winConditions: WinConditionId[]; winOptions: WinOptions }
}): AppliedOnMapPlan {
  const { plan, catalog } = args
  const beforeCtx = extractMapContext(containerToRawBlocks(args.before))
  let container = args.container
  const notes: string[] = []
  let ctx = extractMapContext(containerToRawBlocks(container))
  let match = matchPlanToMap(plan, ctx)
  notes.push(...match.notes)

  const scaledResult = scaleNewGuards(container, beforeCtx, plan, match)
  container = scaledResult.container

  // The goal zone of a "take the town" or "defeat the guards" goal (which falls back to the town on a map with no fixed guard squads) needs a town; the run only places the players' cities.
  const goalIdx = plan.zones.findIndex((z) => z.id === plan.goal.zone)
  if (goalIdx >= 0 && plan.goal.kind !== 'hero' && plan.zones[goalIdx].role !== 'start') {
    const hasTown = ctx.placedObjects.some((o) => o.type === 0 && (o.sid === 'city-spawner' || o.sid === 'random-city') && match.planZoneByNode[o.node] === goalIdx)
    const region = match.regionOfZone[goalIdx]
    if (!hasTown && region >= 0) {
      const at = plan.zones[goalIdx].at
      const centre = at ? pointToNode(at, ctx.sizeX, ctx.sizeZ) : -1
      const spot = centre >= 0 ? freeTileNear(ctx, catalog, centre, (n) => match.planZoneByNode[n] === goalIdx) : -1
      if (spot >= 0) {
        container = applyMapEdit(container, { kind: 'addObject', entityType: 0, sid: 'random-city', node: spot }).container
        ctx = extractMapContext(containerToRawBlocks(container))
        match = matchPlanToMap(plan, ctx)
      } else {
        notes.push(`The goal zone ${plan.zones[goalIdx].name} has no town and no free tile for one.`)
      }
    }
  }

  const dressed = dressPlannedMap(container, plan, match.planZoneByNode, { mapName: args.mapName, catalog, existingHeroSids: args.existingHeroSids, existingArtifactIds: args.existingArtifactIds })
  notes.push(...dressed.notes)
  if (args.win) container = applyMapEdit(dressed.container, { kind: 'setWinConditions', active: args.win.winConditions, options: args.win.winOptions, cityHoldId: null }).container
  else container = dressed.container
  return { container, dressed, notes, guardsScaled: scaledResult.scaled }
}

/** The plan's wishes for amounts, applied to the layers the dialog chose: treasure, sites, encounters (guards beside new objects) and scenery, and the site families left out. */
export function adjustLayersForPlan(layers: OnMapLayers, plan: ZonePlan, catalog: GameCatalog | null): OnMapLayers {
  const settings = cleanSettings(plan.settings)
  if (!settings) return layers
  const factor = (level: PlanLevel | undefined): number => ON_MAP_LEVEL_FACTOR[level ?? 'normal']
  const scenery = { none: 0.25, few: 0.5, normal: 1, many: 1.6 }[settings.obstacles ?? 'normal']
  const disabled = settingsToOverrides(settings, catalog, [...(layers.interactables?.disabledSids ?? [])]).disabledInteractableSids
  return {
    ...layers,
    treasures: layers.treasures ? { ...layers.treasures, density: layers.treasures.density * factor(settings.treasure) } : undefined,
    interactables: layers.interactables ? { ...layers.interactables, density: layers.interactables.density * factor(settings.interactables), disabledSids: new Set(disabled ?? layers.interactables.disabledSids) } : undefined,
    encounters: layers.encounters ? { ...layers.encounters, density: layers.encounters.density * factor(settings.guards) } : undefined,
    decorations: layers.decorations ? { ...layers.decorations, density: layers.decorations.density * scenery } : undefined,
  }
}
