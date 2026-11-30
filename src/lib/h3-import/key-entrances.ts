// ─── Keeping the entrances of Border Guards and Keymaster's Tents open ───────────────────────────────────────────
// The two clones are bigger than the H3 objects (a 2x2 solid with an access cell ring against H3's single tile), and the decoration the importer laid
// around them can close the ring. The placement auto-fix would then move the object, and a guard that moves no longer stands in its passage. Here the
// decoration standing in the way is deleted instead; a blocker that is anything else is left to the auto-fix.

import type { GameCatalog } from '@/lib/catalog/types'
import type { MapContainer } from '@/lib/map-write'
import { extractMapContext } from '@/lib/map-extract'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { findBlockedEntrancePlacements, findEntranceBlockers } from '@/lib/map-grid/entrance-validation'
import { groupOf } from '@/lib/map-grid/tile-index'
import { applyMapEdit } from '@/lib/map-save'

export function clearKeyEntrances(container: MapContainer, catalog: GameCatalog, keySids: Set<string>, mayDelete: (id: number) => boolean): MapContainer {
  if (keySids.size === 0) return container
  let current = container
  // One round frees every flagged object it can; a second catches an object whose ring a first deletion did not reach.
  for (let round = 0; round < 3; round++) {
    const context = extractMapContext(containerToRawBlocks(current))
    const flagged = findBlockedEntrancePlacements(context, catalog).filter((v) => keySids.has(v.sid))
    let deleted = 0
    for (const violation of flagged) {
      const blockers = findEntranceBlockers(context, catalog, violation.id)
      if (blockers.length === 0 || blockers.some((b) => groupOf(b, catalog) !== 'decorations' || !mayDelete(b.id))) continue
      for (const blocker of blockers) {
        current = applyMapEdit(current, { kind: 'deleteObject', entityType: 0, entityId: blocker.id }).container
        deleted += 1
      }
    }
    if (deleted === 0) break
  }
  return current
}
