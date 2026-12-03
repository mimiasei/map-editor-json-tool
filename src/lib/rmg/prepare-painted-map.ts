// ─── Getting a painted map ready for Generate on map ─────────────────────────────────────────────────────────────────────────────────────────────
// A map made from a picture and painted by hand has land, biomes and cities but none of what the layers lean on: zones, a way across the sea, a hero for every start. This adds them on the
// open map, once, before the layers run: zones derived from the cities, landmasses and biomes (image-zones.ts) and painted as the map's player areas (what the borders read), a portal
// pair between landmasses the sea cuts off (portals-on-map.ts), and a faction with a named hero for every player city that has none (start-heroes.ts: a start without one froze the game).
// It never overwrites the user's own work: painted areas are kept unless asked to be replaced, a map that already has portals gets no more, a city that has a hero keeps it.
// Untested in the game.

import type { GameCatalog } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { resolveDecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { paintZoneTiles, type MapContainer } from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { MapContext } from '@/types/map-context'
import { deriveZones, type DerivedZones, type ZoneInput, type ZoneIssue } from './image-zones'
import { addPortalsBetweenLandmasses, type PortalReport } from './portals-on-map'
import { assignStartFactionsAndHeroes } from './start-heroes'
import { REGION_MOUNTAIN } from '@/store/useRegionHintsStore'

export interface PaintedMapReport {
  /** The zones were derived and painted (false: the map's own areas were kept). */
  zonesPainted: boolean
  zoneCount: number
  issues: ZoneIssue[]
  portals: PortalReport | null
  /** The map already had portals, so none were added. */
  portalsKept: boolean
  /** Player cities that were given a faction and a hero. */
  heroesAssigned: number
}

export interface PreparedPaintedMap {
  container: MapContainer
  report: PaintedMapReport
  /** False when the zones have an error (a city in water, a zone too thin for the border band): nothing was changed. */
  ok: boolean
}

const MAX_BIOME = 7

/** The zone derivation's input read from the open map: land from the water map, biomes from the terrain, mountains from mountain objects and the Regions hints, cities from the city spawners and the neutral cities. */
export function zoneInputFromMapContext(ctx: MapContext, catalogById: Map<string, { category?: string }>, mountainHints?: Uint8Array): ZoneInput {
  const { sizeX, sizeZ } = ctx
  const tiles = sizeX * sizeZ
  const land = new Uint8Array(tiles)
  const biome = new Uint8Array(tiles)
  const mountain = new Uint8Array(tiles)
  for (let n = 0; n < tiles; n++) {
    land[n] = ctx.waterMap[n] === 0 ? 1 : 0
    const b = ctx.tilesMap[n]
    if (land[n] && b >= 1 && b <= MAX_BIOME) biome[n] = b
    if (mountainHints?.length === tiles && mountainHints[n] === REGION_MOUNTAIN) mountain[n] = 1
  }
  for (const o of ctx.placedObjects) {
    if (o.type !== 0 || resolveDecorationSubcategory(o.sid, catalogById.get(o.sid)?.category) !== 'mountains') continue
    for (const c of computeFootprintTiles(catalogById.get(o.sid) as never, o.x, o.z, o.rotation)) {
      if (c.value >= 1 && c.x >= 0 && c.z >= 0 && c.x < sizeX && c.z < sizeZ) mountain[c.z * sizeX + c.x] = 1
    }
  }
  const cities: ZoneInput['cities'] = []
  for (const o of ctx.placedObjects) {
    if (o.type !== 0) continue
    if (o.sid === 'city-spawner' && o.spawnerInfo?.spawnPointType === 0) cities.push({ node: o.node, owner: o.spawnerInfo.owner })
    else if (o.sid === 'random-city' || o.isCity) cities.push({ node: o.node, owner: 'neutral' })
  }
  return { sizeX, sizeZ, land, biome, mountain, cities }
}

export function preparePaintedMap(options: {
  container: MapContainer
  catalog: GameCatalog
  rng: () => number
  /** The Regions tool's mountain marks (one byte per tile) widen the derivation's mountain edges; forest marks do not matter to it. */
  hints?: Uint8Array
  /** Derive the zones even when the map already has painted areas, replacing them. */
  replaceAreas: boolean
}): PreparedPaintedMap {
  const { catalog, rng } = options
  let container = options.container
  const catalogById = new Map(catalog.mapObjects.map((o) => [o.id, o]))
  const ctx = extractMapContext(containerToRawBlocks(container))
  const { sizeX, sizeZ } = ctx
  const report: PaintedMapReport = { zonesPainted: false, zoneCount: 0, issues: [], portals: null, portalsKept: false, heroesAssigned: 0 }

  // Zones: derived from the map unless the user painted their own areas.
  const hasAreas = ctx.customAreasPainting.some((id) => id !== 0)
  let zones: DerivedZones | null = null
  if (!hasAreas || options.replaceAreas) {
    zones = deriveZones(zoneInputFromMapContext(ctx, catalogById, options.hints))
    report.issues = zones.issues
    report.zoneCount = zones.zones.length
    if (!zones.ok) return { container, report, ok: false }
    const painted = zones.zoneOfNode
    // Every tile is painted (the old areas are cleared where the new zones say nothing: none, as every tile gets a zone), ids from 1 as the Player Areas tool numbers them.
    container = { ...container, chunks: [container.chunks[0], paintZoneTiles(container.chunks[1], Array.from(painted, (zone, node) => ({ node, zoneId: zone >= 0 ? zone + 1 : 0 }))), ...container.chunks.slice(2)] }
    report.zonesPainted = true
  }

  // A faction and a named hero for every player city without a hero. A city the user gave a faction keeps it.
  const afterZones = extractMapContext(containerToRawBlocks(container))
  const needy = afterZones.placedObjects.filter((o) => o.type === 0 && o.sid === 'city-spawner' && o.spawnerInfo?.spawnPointType === 0 && !o.spawnerInfo.heroSid)
  if (needy.length > 0) {
    const biomeAround = (node: number): BiomeId => {
      // The land of the city's own zone decides the faction, like the full generator; a tile of water or of a biome without a faction falls back to Grass.
      const counts = new Map<number, number>()
      const zone = zones?.zoneOfNode[node]
      for (let n = 0; n < sizeX * sizeZ; n++) {
        const sameZone = zone !== undefined ? zones?.zoneOfNode[n] === zone : Math.abs((n % sizeX) - (node % sizeX)) <= 12 && Math.abs(Math.floor(n / sizeX) - Math.floor(node / sizeX)) <= 12
        if (sameZone && afterZones.waterMap[n] === 0 && afterZones.tilesMap[n] >= 1) counts.set(afterZones.tilesMap[n], (counts.get(afterZones.tilesMap[n]) ?? 0) + 1)
      }
      return ([...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1) as BiomeId
    }
    const started = assignStartFactionsAndHeroes({
      block1: container.chunks[0], block2: container.chunks[1], catalog, randomFaction: false, rng,
      starts: needy.map((o) => ({ spawnerId: o.id, biome: biomeAround(o.node), faction: o.spawnerInfo?.factionSid || undefined })),
    })
    container = { ...container, chunks: [started.block1, started.block2, ...container.chunks.slice(2)] }
    report.heroesAssigned = needy.length
  }

  // Portals between landmasses the sea cuts off, unless the map already has some.
  if (afterZones.placedObjects.some((o) => o.type === 0 && o.sid.startsWith('portal_'))) {
    report.portalsKept = true
  } else {
    const startNodes = afterZones.placedObjects.filter((o) => o.type === 0 && o.sid === 'city-spawner').map((o) => o.node)
    const placed = addPortalsBetweenLandmasses(container, catalogById, sizeX, sizeZ, (n) => afterZones.waterMap[n] === 0, startNodes)
    container = placed.container
    report.portals = placed.report
  }
  return { container, report, ok: true }
}
