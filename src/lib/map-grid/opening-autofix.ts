// ─── Opening a room the map left closed ─────────────────────────────────────
// The H3 import omits Quest Guards (no quest-guard object in OE), so the room a guard stood in front of is open on paper but the corridor to it is
// plugged with what the importer placed there: decoration, and an interactable such as the Cartographer standing in the way. Where the placements
// of such a room are still unreachable after the normal fixes, this takes the cheapest chain of objects between the reachable region (every start
// and every linked portal entrance, as the reachability check counts them) and the unreachable placement, and clears it the way the isolation fix
// does (chain-clear.ts): decorations are deleted, anything else moves to the nearest tile where it fits and does not cut a passage.

import type { MapContext } from '@/types/map-context'
import type { GameCatalog } from '@/lib/catalog/types'
import { accessNodesFor, floodFill, PLAYER_START_SIDS, type ReachabilityContext } from './reachability-validation'
import { buildChainContext, planChainClear, type ChainPlan } from './chain-clear'

/** A Cartographer standing in a cave corridor is 3x3 and needs a roomy spot: look further than the isolation fix does. */
const OPENING_RELOCATION_RADIUS = 70

/** Opens ONE placement per call (the first with a usable chain): its changes alter the next one's chain, so the caller loops. */
export function computeOpeningFix(
  context: ReachabilityContext & Pick<MapContext, 'forbiddenNodes'>,
  catalog: GameCatalog | null,
  mayChange: (entityType: number, id: number) => boolean,
  targets: { entityType: 0 | 2; id: number }[],
): ChainPlan | null {
  if (targets.length === 0) return null
  const { sizeX, sizeZ, placedObjects } = context
  const cc = buildChainContext(context, catalog, false)
  const seeds = placedObjects
    .filter((o) => o.type === 0 && (PLAYER_START_SIDS.has(o.sid) || o.portalInfo !== undefined))
    .flatMap((o) => accessNodesFor(o, cc.catalogById, sizeX))
    .filter((n) => !cc.blocked.has(n))
  if (seeds.length === 0) return null
  const region = floodFill(seeds, cc.blocked, sizeX, sizeZ, cc.portalEdges)
  const byKey = new Map(placedObjects.map((o) => [`${o.type}:${o.id}`, o]))
  for (const target of targets) {
    const item = byKey.get(`${target.entityType}:${target.id}`)
    if (!item) continue
    const access = accessNodesFor(item, cc.catalogById, sizeX)
    if (access.length === 0 || access.some((n) => region.has(n))) continue
    // A plug that has nowhere to go (a 3x3 Cartographer in a one-tile-wide cave) is deleted: the room it closes is the point.
    const plan = planChainClear(cc, context, catalog, mayChange, region, access, OPENING_RELOCATION_RADIUS, true)
    if (plan) return plan
  }
  return null
}
