// ─── A blank map built from a painted image ──────────────────────────────────────────────────────────────────────────────────────────────────
// The reader (image-legend.ts) and the zone derivation (image-zones.ts) give land, biomes, cities and zones; this writes them into a new map: terrain, water, player cities with a
// faction and a starting hero, neutral cities, the zones painted as areas, and a portal pair between landmasses that are cut off from each other. The result is a normal map with
// no objects but the cities and portals: Generate on Map ("Finish", with defined zones) fills it in.
// Untested in the game. The zones are painted as Player Areas, neutral ones too: that is what Generate on Map's borders read (the scratch runs did the same).

import type { GameCatalog } from '@/lib/catalog/types'
import type { DetailMap } from '@/lib/map-grid/image-legend'
import type { LandWaterMask } from '@/lib/map-grid/image-reduce'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import type { MapContext } from '@/types/map-context'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import { computeFootprintTiles } from '@/lib/map-grid/footprint'
import { buildBlockedTileSet, buildEntranceTileSet, footprintOnFlatGround } from '@/lib/map-grid/passability'
import { buildFuzzyObstaclePools, buildTreePools, computeFuzzyDistances, sampleFuzzyObstacles, type FuzzyObstaclePool } from '@/lib/map-grid/fuzzy-obstacle'
import { BIOME_FACTION } from '@/lib/map-grid/squad-pool'
import {
  addObjectInstances, buildBlankMap, paintLevelTiles, paintTerrainTiles, paintWaterTiles, paintZoneTiles, setSpawnerLocked, setSpawnerPlayerType,
  type MapContainer,
} from '@/lib/map-write'
import type { DerivedZones } from './image-zones'
import { addPortalsBetweenLandmasses } from './portals-on-map'
import { assignStartFactionsAndHeroes } from './start-heroes'
import { waterChangesByBody } from './zone-water'
import { decorRotation } from './zone-population'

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
  const { sizeX, sizeZ } = detail
  const tileCount = sizeX * sizeZ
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
  let container = buildBlankMap(template, { sizeX, sizeZ, biomeId: defaultBiome, players: playerCities.map((c) => ({ sid: 'city-spawner' as const, node: c.node })) })

  let [block1, block2] = [container.chunks[0], container.chunks[1]]
  const land = biomeOf.flatMap((b, node) => (b > 0 ? [{ node, biomeId: b }] : []))
  block2 = paintTerrainTiles(block2, land)
  block2 = paintWaterBodies(block2, waterNodes, sizeX, sizeZ, biomeOf)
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
  const portals = addPortalsBetweenLandmasses(container, catalogById, sizeX, sizeZ, (n) => biomeOf[n] > 0, playerCities.map((c) => c.node))
  container = portals.container
  report.portals = portals.report
  return { container, report }
}

/**
 * The same picture read onto a map that is already open: edits for the land biomes and the water, nothing else. Forest, mountain and city tiles keep the terrain the map has under them,
 * and land the picture shows where the map has water is left as it is. `landTerrain` false (nothing painted, so every land tile would just be the base biome) changes water only.
 */
export function openMapEdits(detail: DetailMap, defaultBiome: BiomeId, landTerrain: boolean): {
  terrain: { node: number; biomeId: number }[]
  levels: { node: number; level: number }[]
  water: { node: number; waterId: number }[]
} {
  const { sizeX, sizeZ } = detail
  const terrain: { node: number; biomeId: number }[] = []
  const waterNodes: number[] = []
  const biomeOf = new Array<number>(sizeX * sizeZ).fill(0)
  for (let node = 0; node < sizeX * sizeZ; node++) {
    const m = detail.legend[detail.entryOfNode[node]].meaning
    if (m.kind === 'water') { waterNodes.push(node); continue }
    biomeOf[node] = m.kind === 'biome' ? m.biomeId : defaultBiome
    if (landTerrain && m.kind === 'biome') terrain.push({ node, biomeId: m.biomeId })
  }
  return { terrain, levels: waterNodes.map((node) => ({ node, level: -1 })), water: waterChangesByBody(waterNodes, sizeX, sizeZ, biomeOf, 7) }
}

/** Most player slots a map has. */
const MAX_PLAYERS = 8
/** The share of trees and mountains that may come from another biome than the ground they stand on (high-contrast biomes never do). */
const BIOME_MIX = 0.1

export interface OpenMapScenery {
  /** Cities to add: a player city (`city-spawner`, which takes the next free player slot) or a neutral one (`random-city`), each with the faction of the ground it stands on. */
  cities: { sid: 'city-spawner' | 'random-city'; node: number; factionSid: string }[]
  /** Trees and mountains for the forest and mountain areas. */
  objects: { node: number; sid: string; rotation?: number }[]
  report: { trees: number; mountains: number; cities: number; skippedCities: number }
}

/**
 * What the picture's forest, mountain and city fills put on an open map. Forest areas get trees and mountain areas mountains, picked for the ground under them (the map's own biome, or
 * the picture's where it paints one) with `BIOME_MIX` allowed from other biomes, thinning toward the edge of each area like the Map Grid's tree and obstacle brushes. Nothing goes on water,
 * on a tile that is already blocked or an entrance, or onto ground a footprint would straddle; cities are placed first so the scenery leaves their ground alone. Pure: the caller applies it.
 * Not played in the game.
 */
export function openMapScenery(args: { detail: DetailMap; context: MapContext; catalog: GameCatalog; defaultBiome: BiomeId; rng: () => number }): OpenMapScenery {
  const { detail, context, catalog, defaultBiome, rng } = args
  const { sizeX, sizeZ } = detail
  const tiles = sizeX * sizeZ
  const meaningOf = (node: number) => detail.legend[detail.entryOfNode[node]].meaning
  const biomeOf = (node: number): BiomeId => {
    const m = meaningOf(node)
    if (m.kind === 'biome') return m.biomeId
    const own = context.tilesMap[node]
    return own >= 1 && own <= 7 ? (own as BiomeId) : defaultBiome
  }

  // Tiles nothing new may stand on: the open map's blocked tiles and entrances, its objects' own tiles, and the water the picture adds.
  const occupied = new Uint8Array(tiles)
  for (const node of buildBlockedTileSet(context, catalog)) occupied[node] = 1
  for (const node of buildEntranceTileSet(context, catalog)) occupied[node] = 1
  for (const o of context.placedObjects) if (o.x >= 0 && o.x < sizeX && o.z >= 0 && o.z < sizeZ) occupied[o.z * sizeX + o.x] = 1
  for (let node = 0; node < tiles; node++) if (meaningOf(node).kind === 'water') occupied[node] = 1

  /** Whether the solid and entrance cells all lie on free, flat, in-bounds ground (and, with `region`, inside that kind of fill); claims them when they do. */
  const claim = (cells: { x: number; z: number; value: number }[], region?: 'forest' | 'mountain'): boolean => {
    const solid = cells.filter((c) => c.value >= 1)
    for (const c of solid) {
      if (c.x < 0 || c.x >= sizeX || c.z < 0 || c.z >= sizeZ) return false
      const node = c.z * sizeX + c.x
      if (occupied[node] || (region && meaningOf(node).kind !== region)) return false
    }
    if (!footprintOnFlatGround(solid, context)) return false
    for (const c of solid) occupied[c.z * sizeX + c.x] = 1
    return true
  }
  const catalogById = new Map(catalog.mapObjects.map((o) => [o.id, o]))
  const at = (sid: string, node: number) => computeFootprintTiles(findMapObject(catalog, sid), node % sizeX, Math.floor(node / sizeX))

  const out: OpenMapScenery = { cities: [], objects: [], report: { trees: 0, mountains: 0, cities: 0, skippedCities: 0 } }
  let newPlayers = 0
  for (const c of detail.cities) {
    const player = c.owner !== 'neutral'
    const sid = player ? 'city-spawner' : 'random-city'
    if ((player && context.playersCount + newPlayers >= MAX_PLAYERS) || !claim(at(sid, c.node))) { out.report.skippedCities++; continue }
    if (player) newPlayers++
    out.cities.push({ sid, node: c.node, factionSid: BIOME_FACTION[biomeOf(c.node)] ?? BIOME_FACTION[defaultBiome] ?? '' })
    out.report.cities++
  }

  const treePools = buildTreePools(catalog.mapObjects)
  // Mountain areas: the mountains of each biome in the obstacle slots too, so the sampler still has something to borrow from another biome.
  const mountainPools = Object.fromEntries(Object.entries(buildFuzzyObstaclePools(catalog.mapObjects)).map(([biome, p]) => [biome, { obstacles: p.mountains, clutter: [], mountains: p.mountains, pools: [] } as FuzzyObstaclePool])) as Record<BiomeId, FuzzyObstaclePool>

  const blobsOf = (kind: 'forest' | 'mountain'): number[][] => {
    const seen = new Uint8Array(tiles)
    const blobs: number[][] = []
    for (let start = 0; start < tiles; start++) {
      if (seen[start] || meaningOf(start).kind !== kind) continue
      const blob: number[] = []
      const queue = [start]
      seen[start] = 1
      for (let head = 0; head < queue.length; head++) {
        const node = queue[head]
        blob.push(node)
        const x = node % sizeX, z = Math.floor(node / sizeX)
        for (const [nx, nz] of [[x - 1, z], [x + 1, z], [x, z - 1], [x, z + 1]]) {
          if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
          const next = nz * sizeX + nx
          if (!seen[next] && meaningOf(next).kind === kind) { seen[next] = 1; queue.push(next) }
        }
      }
      blobs.push(blob)
    }
    return blobs
  }
  const scatter = (kind: 'forest' | 'mountain') => {
    const pools = kind === 'forest' ? treePools : mountainPools
    for (const blob of blobsOf(kind)) {
      const free = blob.filter((node) => !occupied[node])
      // Shuffled, so big objects do not always claim the same side of an area first.
      for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [free[i], free[j]] = [free[j], free[i]] }
      const sampled = sampleFuzzyObstacles(computeFuzzyDistances(free, sizeX), biomeOf, pools, {
        crossBiomeChance: BIOME_MIX, allowHighContrastBiomes: false, mountainChance: kind === 'mountain' ? 1 : 0, rng,
      })
      for (const a of sampled) {
        if (!claim(at(a.sid, a.node), kind)) continue
        out.objects.push({ ...a, rotation: decorRotation(a.sid, catalogById, rng) })
        if (kind === 'forest') out.report.trees++; else out.report.mountains++
      }
    }
  }
  // Mountains first: they are the big ones; trees fill what is left of the forest areas.
  scatter('mountain')
  scatter('forest')
  return out
}
