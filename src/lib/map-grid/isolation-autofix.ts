// ─── Connecting a player start that cannot reach any other player ───────────
// findIsolatedPlayerStarts reports a start whose own flood fill reaches no other start. The reachability fixer cannot help: it only clears a chain
// of decorations and pickups, and it works on objects that are unreachable, not on a start sealed in with a few tiles of something. On The Battle of
// Daeyan's Ford (an H3 import) player 6's city was walled off from player 3's by two objects in a one-tile gap, a mountain piece and a sacrificial
// shrine; the shrine, an interactable, made the whole chain "not clearable". This pass takes the cheapest chain of objects between the start's region
// and the nearest other start and removes it (chain-clear.ts): decorations are deleted, everything else (not a player start) moves to the nearest tile
// where it fits and does not cut a passage. Terrain (water, elevation walls) is never a way through. A start with no chain, or a chain with an object
// that may not change, is left alone.

import type { MapContext } from '@/types/map-context'
import type { GameCatalog } from '@/lib/catalog/types'
import { accessNodesFor, findIsolatedPlayerStarts, floodFill, PLAYER_START_SIDS, type ReachabilityContext } from './reachability-validation'
import { buildChainContext, planChainClear } from './chain-clear'

export interface IsolationFixResult {
  deletions: { entityType: 0; id: number; sid: string }[]
  relocations: { entityType: 0; id: number; sid: string; fromNode: number; toNode: number }[]
  /** Isolated starts this pass found no usable chain for. */
  unresolved: number
}

/** Fixes ONE isolated start per call (the first with a usable chain): its changes alter what the next start's chain looks like, so the caller loops. */
export function computeIsolationFix(context: ReachabilityContext & Pick<MapContext, 'forbiddenNodes'>, catalog: GameCatalog | null, mayChange: (entityType: number, id: number) => boolean): IsolationFixResult {
  const result: IsolationFixResult = { deletions: [], relocations: [], unresolved: 0 }
  const isolated = findIsolatedPlayerStarts(context, catalog)
  if (isolated.length === 0) return result

  const { sizeX, sizeZ, placedObjects } = context
  const cc = buildChainContext(context, catalog)
  const starts = placedObjects.filter((o) => o.type === 0 && PLAYER_START_SIDS.has(o.sid))
    .map((item) => ({ item, access: accessNodesFor(item, cc.catalogById, sizeX) }))

  for (const iso of isolated) {
    const own = starts.find((s) => s.item.id === iso.id)
    if (!own) continue
    const seeds = own.access.filter((n) => !cc.blocked.has(n))
    if (seeds.length === 0) { result.unresolved += 1; continue }
    const region = floodFill(seeds, cc.blocked, sizeX, sizeZ, cc.portalEdges)
    const goals = starts.filter((s) => s.item.id !== iso.id).flatMap((s) => s.access)
    const plan = planChainClear(cc, context, catalog, mayChange, region, goals)
    if (!plan) { result.unresolved += 1; continue }
    result.deletions.push(...plan.deletions)
    result.relocations.push(...plan.relocations)
    return result
  }
  return result
}
