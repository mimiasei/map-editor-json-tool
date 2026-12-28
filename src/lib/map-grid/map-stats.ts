// ─── Map Grid statistics ──────────────────────────────────────────────────────
// Real, data-backed counts/percentages for the currently-open .map document —
// shown by the Check map window in place of the scenario-JSON stats while the Map Grid
// is open. Every category reuses an existing categorization already trusted
// elsewhere in this codebase (INTERACTABLE_SUBCATEGORY_*, RESOURCE_SIDS/
// STORAGE_SIDS, buildBlockedTileSet, ROAD_TYPE_NAMES) rather than inventing a
// new one, so these numbers stay consistent with what the grid itself shows.

import type { MapContext, PlacedObject } from '@/types/map-context'
import type { GameCatalog } from '@/lib/catalog/types'
import { factionDisplayName, factionLabel } from '@/lib/factions'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import {collectArtifactSids, RESOURCE_SIDS, STORAGE_SIDS} from '@/lib/rmg/object-variety'
import {
  resolveInteractableSubcategory,
  INTERACTABLE_SUBCATEGORY_ORDER,
  interactableSubcategoryName,
} from '@/lib/map-grid/interactable-subcategories'
import { resolveDecorationSubcategory, decorationSubcategoryName } from '@/lib/map-grid/decoration-subcategories'
import { BIOME_NAMES, type BiomeId } from '@/lib/map-grid/terrain-colors'
import {isGuardCandidate} from "@/lib/rmg/zone-guard-scatter.ts";
import i18n from '@/lib/i18n'
import { localNameById } from '@/lib/catalog/local-name'

export interface PlayerCityStat {
  owner: number
  faction: string
  hasHero: boolean
}

export interface MapStats {
  sizeX: number
  sizeZ: number
  totalTiles: number
  playerCities: PlayerCityStat[]
  randomCityCount: number
  playerHeroSpawnerCount: number
  randomSquadCount: number
  randomHireCount: number
  unitSquadCount: number
  unitFrequency: [string, number][]
  minesByType: [string, number][]
  interactableByCategory: [string, number][]
  decorationByCategory: [string, number][]
  biomePct: { id: BiomeId; label: string; pct: number }[]
  waterPct: number
  levelPct: { level: number; pct: number }[]
  roadTileCounts: { roadId: number; label: string; tiles: number }[]
  riverLength: number
  roadTileTotal: number
  resourceCounts: [string, number][]
  /** `random-res` placeholders. */
  randomResourceCount: number
  /** Real artifact pickups plus `random-item` placeholders. */
  artifactCount: number
  chestCount: number
  portalLinkCounts: { kind: string; count: number }[]
  blockingPct: number
  guardedPct: number
  /** Painted zones that hold no player start. */
  neutralZoneCount: number
}

/** Every catalog category treated as "scenery" for the decorations
 *  breakdown — the same three real, data-backed buckets the object browser
 *  already filters by (environments/animals/fxs), not an invented split. */
const DECORATION_CATEGORIES = ['environments', 'animals', 'fxs'] as const

function pct(count: number, total: number): number {
  return total > 0 ? (count / total) * 100 : 0
}

/** Zones with no player city spawner in them. A generated map lists its zones in `areas`; a hand-made one only has the painted regions. */
function countNeutralZones({ zoneAreas, customAreasPainting, placedObjects }: MapContext): number {
  const cities = placedObjects.filter((o) => o.type === 0 && o.sid === 'city-spawner')
  // A hand-made map has one `areas` entry covering every tile (mymap128): that is no zone list, the painted areas are.
  if (zoneAreas.length > 1) {
    const owned = new Set(zoneAreas.filter((a) => cities.some((c) => a.nodes.includes(c.node))).map((a) => a.id))
    return zoneAreas.length - owned.size
  }
  const painted = new Set(customAreasPainting.filter((id) => id !== 0))
  for (const c of cities) painted.delete(customAreasPainting[c.node])
  return painted.size
}

export function computeMapStats(context: MapContext, catalog: GameCatalog | null): MapStats {
  const { sizeX, sizeZ, tilesMap, waterMap, levelsMap, roadsMap, riverNodes, placedObjects } = context
  const totalTiles = sizeX * sizeZ
  const catalogById = new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o]))

  // ── Cities / heroes ──────────────────────────────────────────────────────
  const playerCities: PlayerCityStat[] = placedObjects
    .filter((o): o is PlacedObject & { spawnerInfo: NonNullable<PlacedObject['spawnerInfo']> } =>
      !!o.spawnerInfo && o.spawnerInfo.spawnPointType === 0,
    )
    .map((o) => ({
      owner: o.spawnerInfo.owner,
      faction: o.spawnerInfo.factionSid ? factionLabel(factionDisplayName(o.spawnerInfo.factionSid, catalog?.factions), catalog) : i18n.t('validate.balance.randomFaction'),
      hasHero: !!o.spawnerInfo.spawnHero,
    }))
    .sort((a, b) => a.owner - b.owner)
  const randomCityCount = placedObjects.filter((o) => o.sid === 'random-city').length
  const playerHeroSpawnerCount = placedObjects.filter((o) => o.spawnerInfo?.spawnPointType === 1).length

  // ── Squads / units ───────────────────────────────────────────────────────
  // const squads = placedObjects.filter((o) => o.type === 2)
  const concreteSquads = placedObjects.filter((o) => o.type === 2)
  const randomSquads = placedObjects.filter((o) => o.type === 0 && o.sid === 'random-squad')
  const randomHires = placedObjects.filter((o) => o.type === 0 && o.sid === 'random-hire')
  const unitFreq = new Map<string, number>()
  for (const s of concreteSquads) {
    if (!s.firstUnitSid) continue
    unitFreq.set(s.firstUnitSid, (unitFreq.get(s.firstUnitSid) ?? 0) + 1)
  }

  // ── Mines / interactables / decorations ──────────────────────────────────
  const minesByType = new Map<string, number>()
  const interactableByCategory = new Map<string, number>()
  const decorationByCategory = new Map<string, number>()
  for (const o of placedObjects) {
    if (o.type !== 0) continue
    if (o.sid.startsWith('mine_')) minesByType.set(o.sid, (minesByType.get(o.sid) ?? 0) + 1)
    const catalogObj = catalogById.get(o.sid)
    if (!catalogObj) continue
    if (catalogObj.category === 'interactables') {
      const sub = resolveInteractableSubcategory(o.sid)
      const label = interactableSubcategoryName(sub)
      interactableByCategory.set(label, (interactableByCategory.get(label) ?? 0) + 1)
    }
    if ((DECORATION_CATEGORIES as readonly string[]).includes(catalogObj.category)) {
      const sub = decorationSubcategoryName(resolveDecorationSubcategory(o.sid, catalogObj.category))
      decorationByCategory.set(sub, (decorationByCategory.get(sub) ?? 0) + 1)
    }
  }

  // ── Terrain: biomes / water / levels ─────────────────────────────────────
  const biomeCounts = new Map<BiomeId, number>()
  let waterTiles = 0
  for (let i = 0; i < tilesMap.length; i++) {
    const b = tilesMap[i] as BiomeId
    if (b >= 1 && b <= 7) biomeCounts.set(b, (biomeCounts.get(b) ?? 0) + 1)
    if ((waterMap[i] ?? 0) !== 0) waterTiles++
  }
  const biomePct = ([1, 2, 3, 4, 5, 6, 7] as BiomeId[])
    .filter((id) => (biomeCounts.get(id) ?? 0) > 0)
    .map((id) => ({ id, label: BIOME_NAMES[id], pct: pct(biomeCounts.get(id) ?? 0, totalTiles) }))

  const levelCounts = new Map<number, number>()
  for (const lvl of levelsMap) levelCounts.set(lvl, (levelCounts.get(lvl) ?? 0) + 1)
  const levelPct = [-1, 0, 1].map((level) => ({ level, pct: pct(levelCounts.get(level) ?? 0, totalTiles) }))

  // ── Roads / rivers ────────────────────────────────────────────────────────
  const roadCounts = new Map<number, number>()
  for (const r of roadsMap) { if (r) roadCounts.set(r, (roadCounts.get(r) ?? 0) + 1) }
  const roadTileCounts = [1, 2].map((roadId) => ({
    roadId,
    label: roadId === 1 ? 'Dirt' : 'Stone',
    tiles: roadCounts.get(roadId) ?? 0,
  }))

  // ── Resources / chests ────────────────────────────────────────────────────
  const resourceCounts = new Map<string, number>()
  let chestCount = 0
  let randomResourceCount = 0
  let artifactCount = 0
  const artifactPickupSids = new Set(catalog ? collectArtifactSids(catalog) : [])
  for (const o of placedObjects) {
    if (o.type !== 0) continue
    if (o.sid === 'random-res') randomResourceCount++
    if (o.sid === 'random-item' || artifactPickupSids.has(o.sid)) artifactCount++
    if ((RESOURCE_SIDS as readonly string[]).includes(o.sid) || (STORAGE_SIDS as readonly string[]).includes(o.sid)) {
      resourceCounts.set(o.sid, (resourceCounts.get(o.sid) ?? 0) + 1)
    }
  }

  // ── Portals ───────────────────────────────────────────────────────────────
  const portalKindCounts = new Map<string, number>()
  for (const o of placedObjects) {
    if (!o.portalInfo) continue
    portalKindCounts.set(o.portalInfo.linkKind, (portalKindCounts.get(o.portalInfo.linkKind) ?? 0) + 1)
  }

  // ── Blocking vs non-blocking tiles ────────────────────────────────────────
  const blocked = buildBlockedTileSet({ sizeX, sizeZ, placedObjects, levelsMap, climbsMap: context.climbsMap, waterMap }, catalog)
  const blockingPct = pct(blocked.size, totalTiles)

  // ── Guarded map objects ────────────────────────────────────────
  const squadNodes = placedObjects
    .filter((o) => o.type === 2 || (o.type === 0 && o.sid === 'random-squad'))
    .map((o) => o.node)
  const artifactSids = new Set(catalog ? collectArtifactSids(catalog) : [])
  let guardableCount = 0, guardedCount = 0
  for (const o of placedObjects) {
    if (o.type !== 0 || !isGuardCandidate(o.sid, artifactSids)) continue
    guardableCount++
    const x = o.node % sizeX, z = Math.floor(o.node / sizeX)
    const guarded = squadNodes.some((sn) => {
        const sx = sn % sizeX, sz = Math.floor(sn / sizeX)
        return Math.abs(sx - x) <= 4 && Math.abs(sz - z) <= 4
    })
    if (guarded) guardedCount++
  }

  return {
    sizeX, sizeZ, totalTiles,
    playerCities,
    randomCityCount,
    playerHeroSpawnerCount,
    randomSquadCount: randomSquads.length,
    randomHireCount: randomHires.length,
    unitSquadCount: concreteSquads.length,
    unitFrequency: [...unitFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([sid, n]) => [localNameById(catalog, 'creatures', sid, catalog?.creatures.find((c) => c.id === sid)?.name ?? sid), n] as [string, number]),
    minesByType: [...minesByType.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([sid, n]) => [catalogById.get(sid)?.name ?? sid, n] as [string, number]),
    interactableByCategory: INTERACTABLE_SUBCATEGORY_ORDER
      .map((s) => interactableSubcategoryName(s))
      .filter((label) => (interactableByCategory.get(label) ?? 0) > 0)
      .map((label) => [label, interactableByCategory.get(label) ?? 0] as [string, number]),
    decorationByCategory: [...decorationByCategory.entries()].sort((a, b) => b[1] - a[1]),
    biomePct,
    waterPct: pct(waterTiles, totalTiles),
    levelPct,
    roadTileCounts,
    riverLength: riverNodes.size,
    roadTileTotal: roadTileCounts.reduce((sum, r) => sum + r.tiles, 0),
    resourceCounts: [...resourceCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([sid, n]) => [catalogById.get(sid)?.name ?? sid, n] as [string, number]),
    randomResourceCount,
    artifactCount,
    chestCount,
    portalLinkCounts: [...portalKindCounts.entries()].map(([kind, count]) => ({ kind, count })),
    blockingPct,
    guardedPct: pct(guardedCount, guardableCount),
    neutralZoneCount: countNeutralZones(context),
  }
}
