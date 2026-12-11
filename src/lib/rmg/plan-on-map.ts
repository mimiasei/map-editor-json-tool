// ─── A zone plan on a map painted from a picture (issue #332, picture + plan) ──────────────────────────────────────────────────────
// The picture gives the map its shape (land, water, biomes, cities: read from its pixels by TSE); the plan gives it meaning: names, danger, the goal, heroes, items, the
// story. Each plan zone says where it lies on the picture (`at`, 0 to 1000 from the left and from the top), which is matched to the map's own regions, and Generate on map then
// runs as usual. What the plan adds afterwards, on the finished map:
//   * guards the run placed are scaled by the danger of the region they stand in (their number comes from the dialog's encounter amount, which the plan set);
//   * the same dressing as a generated map (plan-dress.ts): town and hero names, the goal quest, the enemy stronghold, extra heroes, items, the story;
//   * a town for the goal zone when the picture gave it none (the run places cities only for the players).
// Not played in the game.

import type { GameCatalog } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { applyMapEdit } from '@/lib/map-save'
import type { MapContainer } from '@/lib/map-write'
import { settingsToOverrides, type PlanLevel } from './plan-settings'
import { ALL_BIOMES, DEFAULT_DECORATION_DENSITY, defaultOnMapSettings, type OnMapSettings } from './on-map-settings'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { MapContext, PlacedObject } from '@/types/map-context'
import { dressPlannedMap, type PlanDressResult } from './plan-dress'
import { PLAN_BIOMES, type ZonePlan } from './zone-plan'
import { zonesFromTerrain } from './zones-from-terrain'

/** How much a guard's value is scaled by the danger (1 to 5) of the region it stands in. */
const GUARD_SCALE_BY_DANGER = [0.5, 0.8, 1, 1.5, 2.2]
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
  const entries: { entityType: number; entityId: number; requestedValue: number }[] = []
  for (const o of after.placedObjects) {
    if (o.type !== 0 || o.sid !== 'random-squad' || known.has(o.id) || !o.randomSquadValue) continue
    const zone = match.planZoneByNode[o.node]
    const danger = zone >= 0 ? plan.zones[zone].danger : 3
    const value = Math.min(MAX_GUARD_VALUE, Math.round(o.randomSquadValue * GUARD_SCALE_BY_DANGER[danger - 1]))
    if (value !== o.randomSquadValue) entries.push({ entityType: 0, entityId: o.id, requestedValue: value })
  }
  if (entries.length === 0) return { container, scaled: 0 }
  return { container: applyMapEdit(container, { kind: 'setRandomSquadValues', entries }).container, scaled: entries.length }
}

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
  holdDays?: number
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
  if (goalIdx >= 0 && (plan.goal.kind === 'capture' || plan.goal.kind === 'defeat') && plan.zones[goalIdx].role !== 'start') {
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

  const dressed = dressPlannedMap(container, plan, match.planZoneByNode, { mapName: args.mapName, catalog, existingHeroSids: args.existingHeroSids, existingArtifactIds: args.existingArtifactIds, holdDays: args.holdDays })
  notes.push(...dressed.notes)
  return { container: dressed.container, dressed, notes, guardsScaled: scaledResult.scaled }
}

/** What each level of the plan sets for the dialog's layout controls; a level the plan leaves out counts as "normal". */
const LAYOUT_LEVEL = {
  water: { few: 0.15, normal: 0.4, many: 0.8 },
  hills: { few: 0.25, normal: 0.5, many: 0.9 },
  rivers: { few: 1, normal: 2, many: 4 },
  roads: { few: 0.3, normal: 0.8, many: 1 },
} as const

/**
 * The dialog's values for a plan: the plan sets the switches, amounts, scenery kinds, excluded sites, richness, difficulty and the biomes of the terrain layer, so the
 * dialog shows exactly what the run will do (nothing is multiplied behind the sliders). It starts from the defaults, not from the user's values, so a plan means the same
 * thing every time; a level it leaves out is "normal". Only the terrain and borders switches (and the terrain's mode and scope) stay as `base` has them: they decide whether the
 * map's own painting is kept.
 */
export function planToOnMapSettings(plan: ZonePlan, catalog: GameCatalog | null, base: OnMapSettings): OnMapSettings {
  const out = defaultOnMapSettings()
  out.terrainOn = base.terrainOn
  out.terrainMode = base.terrainMode
  out.terrainScope = base.terrainScope
  out.bordersOn = base.bordersOn
  const st = plan.settings
  out.richness = st?.richness ?? out.richness
  out.difficulty = st?.difficulty ?? out.difficulty
  const biomes = new Set<BiomeId>()
  for (const z of plan.zones) for (const b of z.biomes) { const i = PLAN_BIOMES.indexOf(b); if (i >= 0) biomes.add((i + 1) as BiomeId) }
  out.terrainBiomes = biomes.size > 0 ? biomes : new Set(ALL_BIOMES)

  // Layout: all four default to "normal", i.e. on at the dialog's own amount.
  const layout = (level: PlanLevel | undefined, table: Record<string, number>): { on: boolean; value: number } => (level === 'none' ? { on: false, value: table.normal } : { on: true, value: table[level ?? 'normal'] })
  const water = layout(st?.water, LAYOUT_LEVEL.water)
  out.waterOn = water.on; out.waterChance = water.value
  const hills = layout(st?.hills, LAYOUT_LEVEL.hills)
  out.elevationOn = hills.on; out.hillChance = hills.value
  const rivers = layout(st?.rivers, LAYOUT_LEVEL.rivers)
  out.riversOn = rivers.on; out.riverCount = rivers.value
  const roads = layout(st?.roads, LAYOUT_LEVEL.roads)
  out.roadsOn = roads.on; out.spurChance = roads.value
  out.minesOn = st?.mines !== 'none'

  // Objects: the amounts are the ones settingsToOverrides gives the full generator, which fit the sliders' ranges.
  const o = settingsToOverrides(st, catalog)
  out.treasuresOn = st?.treasure !== 'none'
  if (st?.treasure && st.treasure !== 'none') out.treasureDensity = o.treasureDensity ?? out.treasureDensity
  out.interactablesOn = st?.interactables !== 'none'
  if (st?.interactables && st.interactables !== 'none') out.interactableDensity = o.interactableDensity ?? out.interactableDensity
  out.encountersOn = st?.guards !== 'none'
  if (st?.guards && st.guards !== 'none') out.encounterDensity = o.squadDensity ?? out.encounterDensity
  out.disabledSids = new Set(o.disabledInteractableSids ?? [])
  // Scenery: "none" of the whole keeps a little (settingsToOverrides explains why), a family asked for as none leaves the kinds.
  out.decorationDensity = Math.min(1, Math.round(DEFAULT_DECORATION_DENSITY * (o.obstacleScale ?? 1) * 100) / 100)
  for (const [key, level] of [['trees', st?.trees], ['mountains', st?.mountains], ['rocks', st?.rocks]] as const) if (level === 'none') out.decorationTypes.delete(key)
  if (out.decorationTypes.size === 0) out.decorationsOn = false
  return out
}
