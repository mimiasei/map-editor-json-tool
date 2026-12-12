// ─── Map Grid: lines between linked portals ──────────────────────────────────────────────────────────────────────────────────────────────
// Lives inside the scaled content div like ReachOverlay: one SVG whose line widths, dots and arrowheads are worked out in screen pixels and divided by the zoom, so they keep the size they have at 100 % when zooming out or in. A two-way pair is one solid line; a one-way
// pair is a dotted line with arrowheads along it pointing from the active portal to the inactive one (portal-lines.ts).

import { useMemo } from 'react'
import type { PortalLine } from '@/lib/map-grid/portal-lines'

interface Props {
  lines: PortalLine[]
  sizeX: number
  sizeZ: number
  /** Pixels per tile at zoom 1 (the dialog's BASE_CELL_PX). */
  cellPx: number
  /** The dialog's zoom: line widths, dots, arrowheads and their spacing are divided by it to keep their on-screen size. */
  scale: number
}

const COLOR = '#ffb400'
const CASING = '#111827'
/** On screen, at any zoom: the line, its dark casing, a dot's gap, an arrowhead's length and the distance between arrowheads. */
const LINE_PX = 2
const CASING_PX = 4
const DOT_GAP_PX = 7
const ARROW_PX = 9
const ARROW_GAP_PX = 70

export default function PortalLinks({ lines, sizeX, sizeZ, cellPx, scale }: Props) {
  // Widths are in the scaled content's own units, so dividing by the zoom gives the same size on screen (no vector-effect: it is not relied on).
  const px = (n: number): number => n / scale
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
      const s = ARROW_PX / scale
      const count = Math.max(1, Math.round((len * scale) / ARROW_GAP_PX))
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count
        const cx = x1 + (x2 - x1) * t
        const cy = y1 + (y2 - y1) * t
        const pt = (fx: number, fy: number): string => `${(cx + fx * ca - fy * sa).toFixed(2)} ${(cy + fx * sa + fy * ca).toFixed(2)}`
        arrows += `M${pt(-s * 0.6, -s * 0.6)}L${pt(s * 0.5, 0)}L${pt(-s * 0.6, s * 0.6)}`
      }
    }
    return { key: l.key, oneWay: l.oneWay, line: `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`, arrows }
  }), [lines, cellPx, sizeZ, scale])
  // A one-way line is dotted: zero-length dashes with round caps are dots one line-width wide.
  const dots = (width: number): string => `0.01 ${px(DOT_GAP_PX + width)}`

  return (
    <svg className="absolute left-0 top-0 pointer-events-none" width={sizeX * cellPx} height={sizeZ * cellPx} style={{ overflow: 'visible' }}>
      {paths.map((p) => (
        <g key={p.key}>
          {/* a dark casing under the coloured line so it reads on any terrain */}
          <path d={p.line} fill="none" stroke={CASING} strokeOpacity={0.55} strokeWidth={px(CASING_PX)} strokeLinecap="round" strokeDasharray={p.oneWay ? dots(CASING_PX) : undefined} />
          <path d={p.line} fill="none" stroke={COLOR} strokeWidth={px(LINE_PX)} strokeLinecap="round" strokeDasharray={p.oneWay ? dots(CASING_PX) : undefined} />
          {p.arrows && (
            <>
              <path d={p.arrows} fill="none" stroke={CASING} strokeOpacity={0.55} strokeWidth={px(4.5)} strokeLinecap="round" strokeLinejoin="round" />
              <path d={p.arrows} fill="none" stroke={COLOR} strokeWidth={px(2.5)} strokeLinecap="round" strokeLinejoin="round" />
            </>
          )}
        </g>
      ))}
    </svg>
  )
}
