// ─── Beautify: the tile tidy-ups, limited to the selected area ───────────────
// Runs before the scenery, so what is placed afterwards sees the tidied roads, ground and water. Each step is a fixer the editor already has,
// kept to the area: double-painted roads become one line (road-tidy.ts), single-tile spikes and pits are levelled (elevation-spike-autofix.ts),
// Dry specks inside a lake are NOT flooded: an island that is only scenery looks like a speck, and Beautify turned a whole painted island into water. Pickups buried under objects are freed after the scenery (pickup-unbury.ts).

import type { GameCatalog } from '@/lib/catalog/types'
import { extractMapContext } from '@/lib/map-extract'
import { applyMapEdit } from '@/lib/map-save'
import type { MapContainer } from '@/lib/map-write'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { computeElevationSpikeAutoFix } from './elevation-spike-autofix'
import { tidyRoadsOnMap } from './road-tidy-map'
import { unburyPickups } from './pickup-unbury'

export interface BeautifyTidyResult {
  container: MapContainer
  roadTilesFixed: number
  spikesLevelled: number
}

export function tidyAreaTiles(container: MapContainer, catalog: GameCatalog, mask: Uint8Array): BeautifyTidyResult {
  let current = container
  const read = () => extractMapContext(containerToRawBlocks(current))
  const inside = (node: number): boolean => mask[node] === 1
  const out: BeautifyTidyResult = { container, roadTilesFixed: 0, spikesLevelled: 0 }

  const roads = tidyRoadsOnMap(read(), catalog, mask)
  if (roads.ok && roads.changes.length > 0) {
    current = applyMapEdit(current, { kind: 'paintRoad', changes: roads.changes }).container
    out.roadTilesFixed = roads.changes.length
  }

  const spikes = computeElevationSpikeAutoFix(read())
  const levelChanges = spikes.levelChanges.filter((c) => inside(c.node))
  if (levelChanges.length > 0) {
    current = applyMapEdit(current, { kind: 'paintLevel', changes: levelChanges }).container
    const clears = spikes.climbClears.filter(inside)
    if (clears.length > 0) current = applyMapEdit(current, { kind: 'paintClimb', changes: clears.map((node) => ({ node, climb: 0 as const })) }).container
    out.spikesLevelled = levelChanges.length
  }

  out.container = current
  return out
}

/** After the scenery: pickups that ended up under an object, inside the area only. */
export function unburyAreaPickups(container: MapContainer, catalog: GameCatalog, mask: Uint8Array): { container: MapContainer; moved: number } {
  const ctx = extractMapContext(containerToRawBlocks(container))
  const inArea = new Set(ctx.placedObjects.filter((o) => mask[o.node] === 1).map((o) => `${o.type}:${o.id}`))
  const r = unburyPickups(container, catalog, (type, id) => inArea.has(`${type}:${id}`))
  return { container: r.container, moved: r.moved }
}
