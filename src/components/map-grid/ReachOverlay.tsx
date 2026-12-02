// ─── Map Grid: hero reach overlay (range, day lines, routes) ──────────────────
// Lives inside the scaled content div, like the blocked-tiles canvas: a 1-px-per-tile canvas for the range and one SVG with non-scaling strokes
// for the day lines, routes and arrows, so they stay thin at any zoom. Visit-point markers are a separate layer (ReachMarkers).

import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import type { ReachData } from '@/hooks/useHeroReach'
import { buildRouteTree } from '@/lib/map-grid/hero-reach/route-tree'
import { hexToRgb, reachColor } from '@/lib/map-grid/hero-reach/reach-colors'
import { maskOutline } from '@/lib/map-grid/selection-mask'
import type { ReachSettings } from '@/store/useReachStore'

interface Props {
  data: ReachData
  settings: ReachSettings
  sizeX: number
  sizeZ: number
  /** Pixels per tile at zoom 1 (the dialog's BASE_CELL_PX). */
  cellPx: number
  /** The dialog's zoom, only to keep the arrowheads a steady size on screen. */
  scale: number
}

/** Below this zoom (50 %) the route lines stop flowing and keep their size on screen. */
const STILL_BELOW_ZOOM = 0.5
/** Above this many route steps the dashes stop flowing (a huge animated path repaints too slowly). */
const MAX_ANIMATED_STEPS = 20000

export default function ReachOverlay({ data, settings, sizeX, sizeZ, cellPx, scale }: Props) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const visible = useMemo(() => data.players.filter((p) => !settings.hidden.includes(p.start.key)), [data.players, settings.hidden])
  // Dragging the slider must stay smooth on a big map: the lines and routes catch up when the drag pauses.
  const days = useDeferredValue(settings.days)

  // Range: each tile takes the colour of the player who gets there first, fainter the later the day.
  useEffect(() => {
    if (!canvas) return
    canvas.width = sizeX
    canvas.height = sizeZ
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, sizeX, sizeZ)
    if (!settings.range) return
    const image = ctx.createImageData(sizeX, sizeZ)
    const rgb = visible.map((p) => hexToRgb(reachColor(p.colorIndex)))
    for (let node = 0; node < sizeX * sizeZ; node++) {
      let best = -1
      let bestDay = 0
      let bestSpent = 0
      for (let i = 0; i < visible.length; i++) {
        const r = visible[i].result
        const d = r.day[node]
        if (d === 0 || d > days) continue
        if (best < 0 || d < bestDay || (d === bestDay && r.spent[node] < bestSpent)) { best = i; bestDay = d; bestSpent = r.spent[node] }
      }
      if (best < 0) continue
      const x = node % sizeX
      const z = (node - x) / sizeX
      const at = ((sizeZ - 1 - z) * sizeX + x) * 4
      image.data[at] = rgb[best][0]
      image.data[at + 1] = rgb[best][1]
      image.data[at + 2] = rgb[best][2]
      image.data[at + 3] = Math.round(150 - (110 * (bestDay - 1)) / Math.max(1, days - 1))
    }
    ctx.putImageData(image, 0, 0)
  }, [canvas, visible, days, settings.range, sizeX, sizeZ])

  const toPx = (x: number, z: number): string => `${(x * cellPx).toFixed(1)} ${((sizeZ - z) * cellPx).toFixed(1)}`

  // Day lines: the outline of everything a player reaches within d days, for d = 1..days.
  const dayLines = useMemo(() => {
    if (!settings.dayLines) return []
    const out: { key: string; d: string; color: string; opacity: number }[] = []
    for (const p of visible) {
      for (let day = 1; day <= days; day++) {
        const mask = new Uint8Array(sizeX * sizeZ)
        const dayArr = p.result.day
        for (let n = 0; n < mask.length; n++) if (dayArr[n] > 0 && dayArr[n] <= day) mask[n] = 1
        const d = maskOutline(mask, sizeX, sizeZ).map(([x1, z1, x2, z2]) => `M${toPx(x1, z1)}L${toPx(x2, z2)}`).join('')
        if (d) out.push({ key: `${p.start.key}:${day}`, d, color: reachColor(p.colorIndex), opacity: day === days ? 0.95 : 0.55 })
      }
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, days, settings.dayLines, sizeX, sizeZ, cellPx])

  // Routes: to every visit point the player reaches first within the shown days, and optionally to the other players' starts.
  const routes = useMemo(() => {
    if (!settings.routes && !settings.routesToPlayers) return []
    return visible.map((p) => {
      const targets: number[] = []
      if (settings.routes) {
        for (const v of data.visits) {
          if (!settings.visit[v.point.kind]) continue
          if (!settings.routesAll) {
            // A route is drawn only for the player who gets there first.
            if (v.player < 0 || data.players[v.player] !== p || v.day > days) continue
            targets.push(v.node)
            continue
          }
          let bestDay = 0
          let bestNode = -1
          for (const n of v.point.accessNodes) {
            const d = p.result.day[n]
            if (d > 0 && (bestDay === 0 || d < bestDay)) { bestDay = d; bestNode = n }
          }
          if (bestNode >= 0 && bestDay <= days) targets.push(bestNode)
        }
      }
      if (settings.routesToPlayers) {
        for (const other of visible) if (other !== p && p.result.day[other.start.node] > 0 && data.players.indexOf(p) < data.players.indexOf(other)) targets.push(other.start.node)
      }
      return { player: p, tree: buildRouteTree(p.result.parent, sizeX, targets) }
    })
  }, [visible, data.visits, data.players, days, settings.routes, settings.routesAll, settings.routesToPlayers, settings.visit, sizeX])

  const steps = routes.reduce((sum, r) => sum + r.tree.segments.length / 4, 0)
  // Zoomed out past this the routes sit still: the flow is too small to read and costs repaints, and the lines and arrows keep the size they have here.
  // Zoomed far out the route lines are plain black, with no outline, so they read against the tinted range.
  // (4 px: the width the coloured line and its outline add up to above 50 %, so the line does not get thinner as the outline goes.)
  const zoomedOut = scale < STILL_BELOW_ZOOM
  const flowing = settings.animate && steps <= MAX_ANIMATED_STEPS && !zoomedOut
  // Arrowheads are rebuilt only when the zoom changes by a step of a quarter of an octave, so a wheel zoom does not redo them every frame.
  const arrowScale = Math.pow(2, Math.round(Math.log2(Math.max(0.05, scale)) * 4) / 4)
  // On screen an arrowhead is 7 px (less when a tile is that small); below the still-zoom it stays what it was at that zoom instead of shrinking with the tiles.
  const arrowSize = !zoomedOut ? Math.min(cellPx * 0.6, 7 / arrowScale) : Math.min(cellPx * 0.6 * STILL_BELOW_ZOOM, 7) / arrowScale

  const routePaths = useMemo(() => routes.map(({ player, tree }) => {
    const seg = tree.segments
    let line = ''
    for (let i = 0; i < seg.length; i += 4) line += `M${toPx(seg[i], seg[i + 1])}L${toPx(seg[i + 2], seg[i + 3])}`
    let arrows = ''
    const c = tree.chevrons
    const s = arrowSize
    for (let i = 0; i < c.length; i += 3) {
      const cx = c[i] * cellPx
      const cy = (sizeZ - c[i + 1]) * cellPx
      // The tile rows run up, the screen down: flip the angle.
      const a = -c[i + 2]
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const pt = (fx: number, fy: number): string => `${(cx + fx * ca - fy * sa).toFixed(1)} ${(cy + fx * sa + fy * ca).toFixed(1)}`
      arrows += `M${pt(-s * 0.6, -s * 0.6)}L${pt(s * 0.5, 0)}L${pt(-s * 0.6, s * 0.6)}`
    }
    return { key: player.start.key, color: reachColor(player.colorIndex), line, arrows }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [routes, arrowSize, cellPx, sizeZ])

  return (
    <>
      <canvas
        ref={setCanvas}
        className="absolute top-0 left-0 pointer-events-none"
        style={{ width: sizeX * cellPx, height: sizeZ * cellPx, imageRendering: 'pixelated' }}
      />
      <svg className="absolute left-0 top-0 pointer-events-none" width={sizeX * cellPx} height={sizeZ * cellPx} style={{ overflow: 'visible' }}>
        {dayLines.map((l) => (
          <path key={l.key} d={l.d} fill="none" stroke={l.color} strokeOpacity={l.opacity} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
        ))}
        {routePaths.map((r) => (
          <g key={r.key}>
            {!zoomedOut && <path d={r.line} fill="none" stroke="#000" strokeOpacity={0.55} strokeWidth={4} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
            <path d={r.line} fill="none" stroke={zoomedOut ? '#000' : r.color} strokeWidth={zoomedOut ? 4 : 2} strokeLinecap="round" strokeDasharray={flowing ? '7 5' : undefined} className={flowing ? 'oe-reach-flow' : undefined} vectorEffect="non-scaling-stroke" />
            {zoomedOut
              ? <path d={r.arrows} fill="none" stroke="#000" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              : (
                <>
                <path d={r.arrows} fill="none" stroke="#000" strokeOpacity={0.7} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                <path d={r.arrows} fill="none" stroke="#fff" strokeWidth={1.75} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </>
              )}
          </g>
        ))}
      </svg>
    </>
  )
}
