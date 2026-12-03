// ─── A blank map built from a painted image ──────────────────────────────────────────────────────────────────────────────────────────────────
// The reader (image-legend.ts) and the zone derivation (image-zones.ts) give land, biomes, cities and zones; this writes them into a new map: terrain, water, player cities with a
// faction and a starting hero, neutral cities, the zones painted as areas, and a portal pair between landmasses that are cut off from each other. The result is a normal map with
// no objects but the cities and portals: Generate on Map ("Finish", with defined zones) fills it in.
// Untested in the game. The zones are painted as Player Areas, neutral ones too: that is what Generate on Map's borders read (the scratch runs did the same).

import type { GameCatalog } from '@/lib/catalog/types'
import type { DetailMap } from '@/lib/map-grid/image-legend'
import type { LandWaterMask } from '@/lib/map-grid/image-reduce'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { BIOME_FACTION } from '@/lib/map-grid/squad-pool'
import { computeFootprintTiles, entranceGroups } from '@/lib/map-grid/footprint'
import { extractMapContext } from '@/lib/map-extract'
import {
  addObjectInstances, buildBlankMap, linkPortalPair, paintLevelTiles, paintTerrainTiles, paintWaterTiles, paintZoneTiles, setSpawnerLocked, setSpawnerPlayerType,
  type MapContainer,
} from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { DerivedZones } from './image-zones'
import { buildIslandPortals } from './island-portals'
import { assignStartFactionsAndHeroes } from './start-heroes'
import { PORTAL_SIDS } from './zone-islands'
import { waterChangesByBody } from './zone-water'

/** Water below the surface (level -1) over `waterNodes`, each body with the water type of the land around it (a Snow coast has Snow water; Grass water where nothing borders it). */
function paintWaterBodies(block2: Uint8Array, waterNodes: number[], width: number, height: number, biomeOf: number[]): Uint8Array {
  const levelled = paintLevelTiles(block2, waterNodes.map((node) => ({ node, level: -1 })))
  return paintWaterTiles(levelled, waterChangesByBody(waterNodes, width, height, biomeOf, 7))
}

/** A map with no objects whose land and water come from a reduced picture (image-reduce.ts): every land tile has `biomeId`, the rest is water. The user paints everything else. */
export function blankMapFromMask(template: MapContainer, mask: LandWaterMask, biomeId: BiomeId): MapContainer {
  const { sizeX, sizeZ } = mask
  const container = buildBlankMap(template, { sizeX, sizeZ, biomeId, players: [] })
  const waterNodes: number[] = []
  const biomeOf = new Array<number>(sizeX * sizeZ).fill(biomeId)
  mask.water.forEach((w, node) => { if (w) { waterNodes.push(node); biomeOf[node] = 0 } })
  const block2 = paintWaterBodies(container.chunks[1], waterNodes, sizeX, sizeZ, biomeOf)
  return { ...container, chunks: [container.chunks[0], block2, ...container.chunks.slice(2)] }
}

export interface MapFromImageReport {
  /** Per player city, in slot order: the player number it had in the image (slots are renumbered 1..n when numbers were skipped) and the slot. */
  players: { owner: number; slot: number; node: number; zone: number; biome: BiomeId }[]
  neutralCities: number
  /** Landmasses that needed a portal, pairs placed, landmasses that found no room for one and stay cut off. */
  portals: { landmasses: number; pairs: number; unpaired: number }
}

export function buildMapFromImage(options: {
  template: MapContainer
  catalog: GameCatalog
  detail: DetailMap
  zones: DerivedZones
  /** The ground under forest and mountain hints, and the biome a player or neutral city takes its faction from when its own land has no faction (Sand). */
  defaultBiome?: BiomeId
  /** Player numbers (as in the image) that only the AI plays and humans cannot pick: spawnType bot, slot locked (as GME wrote it in testBotCity.map). */
  aiOnlyOwners?: ReadonlySet<number>
  randomPlayerFaction?: boolean
  rng: () => number
}): { container: MapContainer; report: MapFromImageReport } {
  const { template, catalog, detail, zones, rng } = options
  if (!zones.ok) throw new Error('The zones have errors; fix them before building the map')
  const defaultBiome = options.defaultBiome ?? 1
  const S = detail.size
  const tileCount = S * S
  const catalogById = new Map(catalog.mapObjects.map((o) => [o.id, o]))

  const meaningAt = (n: number) => detail.legend[detail.entryOfNode[n]].meaning
  const biomeOf = new Array<number>(tileCount).fill(0)
  const waterNodes: number[] = []
  for (let n = 0; n < tileCount; n++) {
    const m = meaningAt(n)
    if (m.kind === 'water') waterNodes.push(n)
    else biomeOf[n] = m.kind === 'biome' ? m.biomeId : defaultBiome
  }

  // Player cities in player-number order become the slots 1..n of the blank map; neutral cities are placed afterwards.
  const playerCities = detail.cities.flatMap((c) => (c.owner === 'neutral' ? [] : [{ ...c, owner: c.owner }])).sort((a, b) => a.owner - b.owner)
  const neutralCities = detail.cities.filter((c) => c.owner === 'neutral')
  let container = buildBlankMap(template, { sizeX: S, sizeZ: S, biomeId: defaultBiome, players: playerCities.map((c) => ({ sid: 'city-spawner' as const, node: c.node })) })

  let [block1, block2] = [container.chunks[0], container.chunks[1]]
  const land = biomeOf.flatMap((b, node) => (b > 0 ? [{ node, biomeId: b }] : []))
  block2 = paintTerrainTiles(block2, land)
  block2 = paintWaterBodies(block2, waterNodes, S, S, biomeOf)
  block2 = paintZoneTiles(block2, [...zones.zoneOfNode].flatMap((zone, node) => (zone >= 0 ? [{ node, zoneId: zone + 1 }] : [])))

  // Faction and hero per player city, from the land of its zone (the most common biome there; a biome without a faction falls back to the default biome).
  const zoneBiome = new Map<number, BiomeId>()
  for (const zone of zones.zones) {
    const counts = new Map<number, number>()
    for (let n = 0; n < tileCount; n++) if (zones.zoneOfNode[n] === zone.id && biomeOf[n] > 0) counts.set(biomeOf[n], (counts.get(biomeOf[n]) ?? 0) + 1)
    const top = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] as BiomeId | undefined
    zoneBiome.set(zone.id, top && BIOME_FACTION[top] !== undefined ? top : defaultBiome)
  }
  const report: MapFromImageReport = { players: [], neutralCities: 0, portals: { landmasses: 0, pairs: 0, unpaired: 0 } }
  const starts = playerCities.map((c, slot) => {
    const zone = zones.zoneOfNode[c.node]
    const biome = zoneBiome.get(zone) ?? defaultBiome
    report.players.push({ owner: c.owner, slot: slot + 1, node: c.node, zone, biome })
    return { spawnerId: slot, biome }
  })
  const started = assignStartFactionsAndHeroes({ block1, block2, catalog, starts, randomFaction: options.randomPlayerFaction ?? false, rng })
  block1 = started.block1
  block2 = started.block2
  playerCities.forEach((c, slot) => {
    if (!options.aiOnlyOwners?.has(c.owner)) return
    const typed = setSpawnerPlayerType(block1, block2, 0, slot, 1)
    const locked = setSpawnerLocked(typed.block1Chunk, typed.block2Chunk, 0, slot, true)
    block1 = locked.block1Chunk
    block2 = locked.block2Chunk
  })

  // Neutral cities: a real faction is required at placement (a blank one is the never-verified GME state), taken from the biome of the zone like the full generator's.
  if (neutralCities.length > 0) {
    const added = addObjectInstances(block2, neutralCities.map((c) => {
      const biome = zoneBiome.get(zones.zoneOfNode[c.node]) ?? defaultBiome
      return { sid: 'random-city', node: c.node, randomCityOverrides: { factionSid: BIOME_FACTION[biome] ?? '', spawnHero: false } }
    }))
    block2 = added.block2Chunk
    report.neutralCities = neutralCities.length
  }
  container = { ...container, chunks: [block1, block2, ...container.chunks.slice(2)] }

  // Portals between landmasses. Placed before Generate on Map so its layers see them: a lake or an obstacle can still close one in, which that pass reports.
  const context = extractMapContext(containerToRawBlocks(container))
  const solidClaimed = new Set<number>()
  const entranceNodes = new Set<number>()
  const avoidNodes = new Set<number>()
  for (const o of context.placedObjects) {
    const cells = computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation)
    for (const c of cells) if (c.value >= 1) solidClaimed.add(c.z * S + c.x)
    for (const g of entranceGroups(cells, S, S)) {
      entranceNodes.add(g.entranceNode)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) avoidNodes.add(g.entranceNode + dz * S + dx)
    }
  }
  let portalBlock = container.chunks[1]
  const portals = buildIslandPortals({
    width: S, height: S, catalogById, isLand: (n) => biomeOf[n] > 0, solidClaimed, entranceNodes, avoidNodes,
    startNodes: playerCities.map((c) => c.node), portalSid: (i) => PORTAL_SIDS[i % PORTAL_SIDS.length],
    place: (sid, node) => { const r = addObjectInstances(portalBlock, [{ sid, node }]); portalBlock = r.block2Chunk; return r.newIds[0] },
  })
  for (const [a, b] of portals.links) portalBlock = linkPortalPair(portalBlock, { entityType: 0, entityId: a }, { entityType: 0, entityId: b })
  report.portals = { landmasses: portals.landmasses, pairs: portals.links.length, unpaired: portals.unpaired }
  container = { ...container, chunks: [container.chunks[0], portalBlock, ...container.chunks.slice(2)] }
  return { container, report }
}
