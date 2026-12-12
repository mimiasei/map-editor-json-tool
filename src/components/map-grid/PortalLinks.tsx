// ─── Map Grid: lines between linked portals ──────────────────────────────────────────────────────────────────────────────────────────────
// Lives inside the scaled content div like ReachOverlay: one SVG with non-scaling strokes, so the lines stay thin at any zoom. A two-way pair is one solid line; a one-way
// pair is a dotted line with arrowheads along it pointing from the active portal to the inactive one (portal-lines.ts).

import { useMemo } from 'react'
import type { PortalLine } from '@/lib/map-grid/portal-lines'

interface Props {
  lines: PortalLine[]
  sizeX: number
  sizeZ: number
  /** Pixels per tile at zoom 1 (the dialog's BASE_CELL_PX). */
  cellPx: number
  /** The dialog's zoom, only to keep the arrowheads and their spacing a steady size on screen. */
  scale: number
}

const COLOR = '#a855f7'
/** On screen: an arrowhead is this many px long, and one sits about this far from the next. */
const ARROW_PX = 9
const ARROW_GAP_PX = 70

export default function PortalLinks({ lines, sizeX, sizeZ, cellPx, scale }: Props) {
  // Rebuilt only when the zoom moves by a quarter of an octave, so a wheel zoom does not redo every arrowhead per frame.
  const arrowScale = Math.pow(2, Math.round(Math.log2(Math.max(0.05, scale)) * 4) / 4)
  const paths = useMemo(() => lines.map((l) => {
    const x1 = l.from.x * cellPx
    const y1 = (sizeZ - l.from.z) * cellPx
    const x2 = l.to.x * cellPx
    const y2 = (sizeZ - l.to.z) * cellPx
    let arrows = ''
    if (l.oneWay) {
      const len = Math.hypot(x2 - x1, y2 - y1)
      const angle = Math.atan2(y2 - y1, x2 - x1)
      const ca = Math.cos(angle)
      const sa = Math.sin(angle)
      const s = ARROW_PX / arrowScale
      const count = Math.max(1, Math.round((len * arrowScale) / ARROW_GAP_PX))
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count
        const cx = x1 + (x2 - x1) * t
        const cy = y1 + (y2 - y1) * t
        const pt = (fx: number, fy: number): string => `${(cx + fx * ca - fy * sa).toFixed(1)} ${(cy + fx * sa + fy * ca).toFixed(1)}`
        arrows += `M${pt(-s * 0.6, -s * 0.6)}L${pt(s * 0.5, 0)}L${pt(-s * 0.6, s * 0.6)}`
      }
    }
    return { key: l.key, oneWay: l.oneWay, line: `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`, arrows }
  }), [lines, cellPx, sizeZ, arrowScale])

  return (
    <svg className="absolute left-0 top-0 pointer-events-none" width={sizeX * cellPx} height={sizeZ * cellPx} style={{ overflow: 'visible' }}>
      {paths.map((p) => (
        <g key={p.key}>
          {/* a dark casing under the coloured line so it reads on any terrain */}
          <path d={p.line} fill="none" stroke="#111827" strokeOpacity={0.55} strokeWidth={4} strokeLinecap="round" strokeDasharray={p.oneWay ? '1 7' : undefined} vectorEffect="non-scaling-stroke" />
          <path d={p.line} fill="none" stroke={COLOR} strokeWidth={2} strokeLinecap="round" strokeDasharray={p.oneWay ? '1 7' : undefined} vectorEffect="non-scaling-stroke" />
          {p.arrows && (
            <>
              <path d={p.arrows} fill="none" stroke="#111827" strokeOpacity={0.55} strokeWidth={4.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              <path d={p.arrows} fill="none" stroke={COLOR} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </>
          )}
        </g>
      ))}
    </svg>
  )
}
