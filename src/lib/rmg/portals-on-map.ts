// ─── Portal pairs between the landmasses of a map ────────────────────────────────────────────────────────────────────────────────────────────
// Olden Era has no boats, so land the sea cuts off is reached by a portal pair (island-portals.ts decides where). This reads the map's objects for what is already standing on the
// land (solid cells, entrances and the tiles around them), places the pairs and links them. Shared by the map built from a legend image and by Generate on map's painted-map step.

import type { CatalogMapObject } from '@/lib/catalog/types'
import { computeFootprintTiles, entranceGroups } from '@/lib/map-grid/footprint'
import { extractMapContext } from '@/lib/map-extract'
import { addObjectInstances, linkPortalPair, type MapContainer } from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { buildIslandPortals } from './island-portals'
import { PORTAL_SIDS } from './zone-islands'

export interface PortalReport {
  /** Landmasses that needed a portal, pairs placed, landmasses that found no room for one and stay cut off. */
  landmasses: number
  pairs: number
  unpaired: number
}

export function addPortalsBetweenLandmasses(container: MapContainer, catalogById: Map<string, CatalogMapObject>, sizeX: number, sizeZ: number, isLand: (node: number) => boolean, startNodes: number[]): { container: MapContainer; report: PortalReport } {
  const context = extractMapContext(containerToRawBlocks(container))
  const solidClaimed = new Set<number>()
  const entranceNodes = new Set<number>()
  const avoidNodes = new Set<number>()
  for (const o of context.placedObjects) {
    const cells = computeFootprintTiles(catalogById.get(o.sid), o.x, o.z, o.rotation)
    for (const c of cells) if (c.value >= 1) solidClaimed.add(c.z * sizeX + c.x)
    for (const g of entranceGroups(cells, sizeX, sizeZ)) {
      entranceNodes.add(g.entranceNode)
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) avoidNodes.add(g.entranceNode + dz * sizeX + dx)
    }
  }
  let block2 = container.chunks[1]
  const portals = buildIslandPortals({
    width: sizeX, height: sizeZ, catalogById, isLand, solidClaimed, entranceNodes, avoidNodes, startNodes,
    portalSid: (i) => PORTAL_SIDS[i % PORTAL_SIDS.length],
    place: (sid, node) => { const r = addObjectInstances(block2, [{ sid, node }]); block2 = r.block2Chunk; return r.newIds[0] },
  })
  for (const [a, b] of portals.links) block2 = linkPortalPair(block2, { entityType: 0, entityId: a }, { entityType: 0, entityId: b })
  return {
    container: { ...container, chunks: [container.chunks[0], block2, ...container.chunks.slice(2)] },
    report: { landmasses: portals.landmasses, pairs: portals.links.length, unpaired: portals.unpaired },
  }
}
