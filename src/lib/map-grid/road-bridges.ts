// ─── Bridges for the road and river drawing tools ────────────────────────────
// Where a stroke makes a road cross a straight river, the same bridge the random map generator puts there is added: bridge_wood on dirt, bridge_stone on
// stone, turned to run over the river (rmg/zone-bridges.ts holds the rule and the evidence from the game's own maps). Only crossings next to the stroke
// are looked at, and a bridge already standing on a valid crossing is left alone unless the road under it changed type or the river changed direction.

import type { CatalogMapObject } from '@/lib/catalog/types'
import { createPlacementState } from '@/lib/rmg/zone-population'
import { placeRoadBridges } from '@/lib/rmg/zone-bridges'

const BRIDGE_SIDS = new Set(['bridge_wood', 'bridge_stone'])

export interface BridgePlan {
  add: { sid: string; node: number; rotation: number }[]
  /** Existing bridges to take down first (a wooden one over a road that is now stone, one turned the wrong way). */
  remove: { entityType: 0; entityId: number }[]
}

export function planBridges(o: {
  sizeX: number
  sizeZ: number
  /** Road id per tile as it will be after the stroke (0 = none). */
  roadIds: ArrayLike<number>
  /** Shape code of every river tile as it will be after the stroke, waterfalls left out. */
  riverShapes: ReadonlyMap<number, number>
  waterMap: ArrayLike<number>
  placedObjects: readonly { id: number; type: number; sid: string; node: number; rotation?: number }[]
  catalogById: Map<string, CatalogMapObject>
  /** The tiles the stroke painted; crossings on them and on their four neighbours are planned. */
  touched: Iterable<number>
}): BridgePlan {
  const { sizeX, sizeZ, roadIds, riverShapes, waterMap, placedObjects, catalogById } = o
  const near = new Set<number>()
  for (const node of o.touched) {
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    near.add(node)
    if (x > 0) near.add(node - 1)
    if (x < sizeX - 1) near.add(node + 1)
    if (z > 0) near.add(node - sizeX)
    if (z < sizeZ - 1) near.add(node + sizeX)
  }
  const roadNodes = new Set<number>()
  const roadIdByNode = new Map<number, number>()
  for (let node = 0; node < sizeX * sizeZ; node++) if ((roadIds[node] ?? 0) !== 0) { roadNodes.add(node); roadIdByNode.set(node, roadIds[node]) }
  const waterNodes = new Set<number>()
  for (let node = 0; node < sizeX * sizeZ; node++) if ((waterMap[node] ?? 0) !== 0) waterNodes.add(node)
  const bridges = new Map<number, (typeof placedObjects)[number]>()
  for (const obj of placedObjects) if (obj.type === 0 && BRIDGE_SIDS.has(obj.sid)) bridges.set(obj.node, obj)
  // Every anchor but a bridge's own: the rule skips anchors that are taken, and an old bridge is judged below instead.
  const state = createPlacementState(new Set(), new Set(placedObjects.filter((p) => !bridges.has(p.node) || p.type !== 0 || !BRIDGE_SIDS.has(p.sid)).map((p) => p.node)))
  const plan: BridgePlan = { add: [], remove: [] }
  for (const p of placeRoadBridges({ sizeX, sizeZ, roadNodes, roadIdByNode, riverShapeByNode: riverShapes, waterNodes, catalogById, state })) {
    if (!near.has(p.node)) continue
    const old = bridges.get(p.node)
    if (old && old.sid === p.sid && (old.rotation ?? 0) === (p.rotation ?? 0)) continue
    if (old) plan.remove.push({ entityType: 0, entityId: old.id })
    plan.add.push({ sid: p.sid, node: p.node, rotation: p.rotation ?? 0 })
  }
  return plan
}
