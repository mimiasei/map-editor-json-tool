// ─── The map as the reach search sees it ──────────────────────────────────────

import type { GameCatalog } from '@/lib/catalog/types'
import type { MapContext } from '@/types/map-context'
import { buildPortalEdges } from '@/lib/map-grid/reachability-validation'
import { NON_BLOCKING_SPAWNER_SIDS, buildBlockedTileSet } from '@/lib/map-grid/passability'
import { groupOf } from '@/lib/map-grid/tile-index'
import type { MovementParams } from './movement-model'
import type { ReachInput } from './reach-search'
import { collectStarts, collectVisitPoints, type ReachStart, type VisitPoint } from './visit-points'

export const MAX_REACH_DAYS = 20

export interface ReachRules {
  /** Fixed encounters stop a hero (off: they never block, as in the reachability check). */
  guardsBlock: boolean
  /** Active portals link their entrances at no cost. */
  portals: boolean
}

export interface ReachWorld {
  input: ReachInput
  starts: ReachStart[]
  visitPoints: VisitPoint[]
}

export function prepareReachWorld(context: MapContext, catalog: GameCatalog | null, params: MovementParams, rules: ReachRules): ReachWorld {
  const { sizeX, sizeZ, placedObjects } = context
  const catalogById = new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o]))
  // A pickup disappears when a hero takes it, so it is not a wall (same rule as the reachability check).
  const walls = placedObjects.filter((o) => {
    if (o.type !== 0) return true
    if (NON_BLOCKING_SPAWNER_SIDS.has(o.sid)) return false
    const group = groupOf(o, catalog)
    return group !== 'artifacts' && group !== 'resources'
  })
  const blockedSet = buildBlockedTileSet({ ...context, placedObjects: walls }, catalog)
  const blocked = new Uint8Array(sizeX * sizeZ)
  for (const n of blockedSet) blocked[n] = 1
  if (rules.guardsBlock) {
    for (const o of placedObjects) if (o.type === 2 || (o.type === 0 && o.sid === 'random-squad')) blocked[o.node] = 1
  }
  const starts = collectStarts(placedObjects, catalogById, catalog, sizeX)
  // A start stands on its own entrance, which may sit inside a footprint the blocked set marks.
  for (const s of starts) blocked[s.node] = 0
  const portalEdges = rules.portals ? [...buildPortalEdges(placedObjects, catalogById, sizeX)] : []
  return {
    input: { sizeX, sizeZ, tiles: context.tilesMap, roads: context.roadsMap, blocked, portalEdges, params, maxDays: MAX_REACH_DAYS },
    starts,
    visitPoints: collectVisitPoints(placedObjects, catalogById, catalog, sizeX),
  }
}
