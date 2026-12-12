// ─── Portal pairs as lines on the Map Grid ────────────────────────────────────────────────────────────────────────────────────────────────
// One line per linked pair of portals, from the middle of one portal to the middle of the other. Which way a portal warps comes from `portalInfo` (map-extract.ts):
// an inactive portal is receive-only (the official guide's "exit portal"), so a pair with one inactive end is a one-way link from the active end to the inactive one.
// A pair whose ends both work and point at each other is two-way. A pair with both ends active where only one points at the other is one-way from the one that points.
// A pair with both ends inactive warps nobody anywhere, so it gets no line.

import { footprintIconBounds, type FootprintCell } from '@/lib/map-grid/footprint'
import type { PlacedObject } from '@/types/map-context'

export interface PortalLine {
  key: string
  /** Where the line starts and ends, in tiles: x to the right, z up, the middle of the portal's picture (a tile's middle is +0.5). */
  from: { x: number; z: number }
  to: { x: number; z: number }
  /** One-way links run from `from` (the active end) to `to`. */
  oneWay: boolean
}

function centreOf(obj: PlacedObject, cells: FootprintCell[] | undefined): { x: number; z: number } {
  const bounds = cells ? footprintIconBounds(cells) : null
  return bounds ? { x: (bounds.minX + bounds.maxX) / 2 + 0.5, z: (bounds.minZ + bounds.maxZ) / 2 + 0.5 } : { x: obj.x + 0.5, z: obj.z + 0.5 }
}

export function buildPortalLines(placedObjects: PlacedObject[], footprintCellsByKey: Map<string, FootprintCell[]>): PortalLine[] {
  // Portal linkage joins objects[] instances only (the same assumption as buildPortalEdges).
  const portals = new Map<number, PlacedObject>()
  for (const o of placedObjects) if (o.type === 0 && o.portalInfo) portals.set(o.id, o)
  const lines: PortalLine[] = []
  const done = new Set<string>()
  for (const a of portals.values()) {
    const targetId = a.portalInfo?.targetIdx
    const b = targetId === undefined ? undefined : portals.get(targetId)
    if (!b || !a.portalInfo || !b.portalInfo) continue
    const pair = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`
    if (done.has(pair)) continue
    done.add(pair)
    const aActive = a.portalInfo.isActive
    const bActive = b.portalInfo.isActive
    if (!aActive && !bActive) continue
    const mutual = b.portalInfo.targetIdx === a.id
    // `a` holds the link here; it is the start unless only `b` works.
    const [start, end] = aActive ? [a, b] : [b, a]
    lines.push({ key: pair, from: centreOf(start, footprintCellsByKey.get(start.key)), to: centreOf(end, footprintCellsByKey.get(end.key)), oneWay: !(aActive && bActive && mutual) })
  }
  return lines
}
