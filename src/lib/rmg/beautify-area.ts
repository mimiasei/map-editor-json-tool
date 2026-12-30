// ─── Beautify: make a selected area look better by the random map generator's own rules ───
// A cousin of Fill area (fill-area.ts) that adds nothing a player has to deal with: no treasure, guards, interactables, mines, lakes, hills or new
// roads and rivers. It runs, inside the area only:
//  1. the tile tidy-ups (map-grid/beautify-tidy.ts): double-painted roads, single-tile spikes;
//  2. Generate on map's decoration layers (scenery in clusters with the generator's biome, road and co-occurrence rules, forest edges, pond surrounds, animals and
//     fx, water mountains, the map-edge frame) plus the extra passes in generate-on-map.ts `layers.beautify` (ground seams, patches and beaches, scenery beside
//     mines, bridges over rivers, river banks and reeds, weed on the shores);
//  0. pickups buried under objects are freed first (so the scenery keeps off them).
// The amount of scenery follows the ground around the area, like Fill area, but only up: an area that is already as crowded as its surroundings gets little.

import type { GameCatalog } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { buildBlockedTileSet } from '@/lib/map-grid/passability'
import { shapeRoads, type RoadShapeResult } from './beautify-roads'
import { tidyAreaTiles, unburyAreaPickups, type BeautifyTidyResult } from '@/lib/map-grid/beautify-tidy'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import type { MapContainer } from '@/lib/map-write'
import { applyObjectEdits, type ObjectMoveOrDelete } from '@/lib/map-save'
import { findMapValidationIssues } from '@/lib/map-grid/map-validation'
import { computeFootprintTiles, entranceGroups } from '@/lib/map-grid/footprint'
import { DECORATION_TYPES, generateOnMap, type OnMapLayers, type OnMapResult } from './generate-on-map'
import { DEFAULT_DECORATION_DENSITY, defaultOnMapSettings } from './on-map-settings'
import { MAX_SCALE, MIN_RING_TILES, MIN_SCALE, RING, distanceOutside, groupCounts } from './fill-area'

export interface BeautifyOptions {
  /** Seams, patches and beaches repaint ground; off leaves every tile's biome as it is. */
  smoothGround: boolean
  /** Free pickups buried under objects (default on). */
  unbury?: boolean
  /** The tile tidy-ups and the road shaping (default on). Off adds scenery only: the H3 import keeps H3's own rock, floor and roads as they are. */
  tidy?: boolean
}

export interface BeautifyAreaResult extends OnMapResult {
  tidy: Omit<BeautifyTidyResult, 'container'>
  /** Straight roads bent and spurs laid to mines and dwellings. */
  roads: Omit<RoadShapeResult, 'container'>
  pickupsMoved: number
  /** New objects taken out again because they closed the entrance of one that was already there. */
  entrancesOpened: number
  /** The scenery amount the run used (1 = the generator's default), and whether it was measured from the surroundings. */
  decorationDensity: number
  measured: boolean
}

/** The least and most an area gets: Beautify tops up, it never blankets (Fill area allows up to 3x). */
const MIN_BEAUTIFY_DENSITY = 0.1
const MAX_BEAUTIFY_SCALE = 1.5

/** Scenery that closes the entrance of an object that was already on the map is taken out again: the auto-fix may only move what was just placed, and it cannot always find a way
 *  round. Objects whose entrance was blocked before the run are not this run's doing and are left alone. */
function openEntrances(container: MapContainer, catalog: GameCatalog, before: ReturnType<typeof extractMapContext>): { container: MapContainer; removed: number } {
  const known = new Set(before.placedObjects.map((o) => `${o.type}:${o.id}`))
  const baseline = new Set(findMapValidationIssues(before, catalog).filter((i) => i.kind === 'blockedEntrance').map((i) => `${i.sid}:${i.id}`))
  const catalogById = new Map(catalog.mapObjects.map((o) => [o.id, o]))
  let current = container
  let removed = 0
  for (let round = 0; round < 4; round++) {
    const ctx = extractMapContext(containerToRawBlocks(current))
    const issues = findMapValidationIssues(ctx, catalog).filter((i) => i.kind === 'blockedEntrance' && !baseline.has(`${i.sid}:${i.id}`))
    if (issues.length === 0) break
    const doomed = new Set<number>()
    for (const issue of issues) {
      const owner = ctx.placedObjects.find((o) => o.type === 0 && o.id === issue.id)
      if (!owner) continue
      const cells = computeFootprintTiles(catalogById.get(owner.sid), owner.x, owner.z, owner.rotation)
      const around = new Set<number>()
      for (const g of entranceGroups(cells, ctx.sizeX, ctx.sizeZ)) {
        for (const n of [g.entranceNode, ...g.protectedNodes]) {
          const x = n % ctx.sizeX
          const z = Math.floor(n / ctx.sizeX)
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && z + dz >= 0 && x + dx < ctx.sizeX && z + dz < ctx.sizeZ) around.add((z + dz) * ctx.sizeX + x + dx)
        }
      }
      for (const o of ctx.placedObjects) {
        if (o.type !== 0 || known.has(`0:${o.id}`)) continue
        if (computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation).some((c) => c.value === 1 && around.has(c.z * ctx.sizeX + c.x))) doomed.add(o.id)
      }
    }
    if (doomed.size === 0) break
    current = applyObjectEdits(current, [...doomed].map((id): ObjectMoveOrDelete => ({ kind: 'deleteObject', entityType: 0, entityId: id })))
    removed += doomed.size
  }
  return { container: current, removed }
}

export async function beautifyArea(
  container: MapContainer, catalog: GameCatalog, area: { mask: Uint8Array; edge: Uint8Array | null }, options: BeautifyOptions,
  rng: () => number, onProgress?: (label: string, pct: number) => void, signal?: AbortSignal,
): Promise<BeautifyAreaResult> {
  const { mask } = area
  const tidied = options.tidy === false ? { container, roadTilesFixed: 0, spikesLevelled: 0 } : tidyAreaTiles(container, catalog, mask)
  // Roads are shaped after the tidy (so a band is one line first) and before the scenery, which then keeps off the new road.
  const shaped = options.tidy === false ? { container: tidied.container, stretchesBent: 0, spursAdded: 0, tilesChanged: 0 } : shapeRoads(tidied.container, catalog, mask, rng)
  const roads: BeautifyAreaResult['roads'] = { stretchesBent: shaped.stretchesBent, spursAdded: shaped.spursAdded, tilesChanged: shaped.tilesChanged }
  const tidy: BeautifyAreaResult['tidy'] = { roadTilesFixed: tidied.roadTilesFixed, spikesLevelled: tidied.spikesLevelled }
  const tidiedContainer = shaped.container
  // Buried pickups are freed before the scenery goes in, so the scenery sees where they stand and keeps off them.
  const freed = options.unbury === false ? { container: tidiedContainer, moved: 0 } : unburyAreaPickups(tidiedContainer, catalog, mask)
  const afterTidy = freed.container

  const ctx = extractMapContext(containerToRawBlocks(afterTidy))
  const { sizeX, sizeZ } = ctx
  if (mask.length !== sizeX * sizeZ) throw new Error('The selection does not belong to this map')
  const solid = buildBlockedTileSet(ctx, catalog)
  const freeTile = (n: number): boolean => !solid.has(n) && !ctx.waterMap[n] && !ctx.roadsMap[n] && !ctx.riverNodes.has(n)
  const dist = distanceOutside(mask, sizeX, sizeZ, RING)
  let areaFree = 0
  let ringFree = 0
  for (let n = 0; n < mask.length; n++) {
    if (mask[n]) { if (freeTile(n)) areaFree++ } else if (dist[n] > 0 && freeTile(n)) ringFree++
  }

  const d = defaultOnMapSettings()
  const layersWith = (density: number, dryRun = false): OnMapLayers => ({
    dryRun,
    settings: { richness: d.richness, difficulty: d.difficulty },
    area: { mask, edge: area.edge },
    decorations: { types: new Set(DECORATION_TYPES), density, biomePurity: d.biomePurity, allowHighContrastBiomes: d.highContrast },
    beautify: { smoothGround: options.smoothGround, mineSurround: true, mountainRim: true, bridges: true, riverBanks: true, shorePlants: true },
  })

  // The dry run (no map written, no auto-fix) says how much scenery the default amount would add here; the ring says how much this ground should hold. Only an area that holds less gets more.
  let density = DEFAULT_DECORATION_DENSITY
  let measured = false
  if (ringFree >= MIN_RING_TILES && areaFree > 0) {
    const dry = await generateOnMap(afterTidy, catalog, layersWith(DEFAULT_DECORATION_DENSITY, true), rng, (label, pct) => onProgress?.(label, Math.round(pct * 0.3)), signal)
    // What the run would add, counted the way the area's own objects are (the dry run stops before the auto-fix, so it is cheap).
    const made = groupCounts(dry.dryPlaced ?? [], (n) => mask[n] === 1, catalog).decoration
    const before = groupCounts(ctx.placedObjects, (n) => mask[n] === 1, catalog).decoration
    const around = groupCounts(ctx.placedObjects, (n) => !mask[n] && dist[n] > 0, catalog).decoration
    const target = (around / ringFree) * areaFree
    const generated = made
    const scale = Math.min(MAX_BEAUTIFY_SCALE, Math.max(MIN_SCALE, (target - before) / Math.max(1, generated)))
    density = Math.min(1, Math.max(MIN_BEAUTIFY_DENSITY, DEFAULT_DECORATION_DENSITY * Math.min(MAX_SCALE, scale)))
    measured = true
  }
  const from = measured ? 30 : 0
  const result = await generateOnMap(afterTidy, catalog, layersWith(density), rng, (label, pct) => onProgress?.(label, Math.round(from + (pct / 100) * (95 - from))), signal)
  const opened = openEntrances(result.container, catalog, extractMapContext(containerToRawBlocks(container)))
  return { ...result, container: opened.container, entrancesOpened: opened.removed, tidy, roads, pickupsMoved: freed.moved, decorationDensity: density, measured }
}
