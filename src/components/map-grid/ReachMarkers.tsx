// ─── Map Grid: hero reach visit-point markers ─────────────────────────────────
// A screen-space layer (constant size at any zoom) over the visit points the overlay is showing. Zoomed in it is a badge with the category icon
// and the day; zoomed out, where the map shows only blocks, it is a plain coloured dot. A white ring means a second player is a day or less behind.

import { useMemo } from 'react'
import type { ComponentType } from 'react'
import type { ReachData } from '@/hooks/useHeroReach'
import { reachColor } from '@/lib/map-grid/hero-reach/reach-colors'
import type { VisitKind } from '@/lib/map-grid/hero-reach/visit-points'
import { Ban, Building2, DoorOpen, Gem, Landmark, Pickaxe, Swords, Tent, type IconProps } from '@/components/ui/icons'
import type { ReachSettings } from '@/store/useReachStore'

const KIND_ICON: Record<VisitKind, ComponentType<IconProps>> = {
  mine: Pickaxe,
  dwelling: Tent,
  interactable: Landmark,
  resource: Gem,
  randomCity: Building2,
  portal: DoorOpen,
  encounter: Swords,
}

/** More markers than this in view are not drawn (the view is too crowded to read anyway). */
const MAX_MARKERS = 2500

interface Props {
  data: ReachData
  settings: ReachSettings
  sizeX: number
  sizeZ: number
  /** The map view's pan (screen px) and the size of one tile on screen. */
  x: number
  y: number
  cellPx: number
  width: number
  height: number
  /** Zoomed in far enough that the map shows object icons. */
  iconsVisible: boolean
}

export default function ReachMarkers({ data, settings, sizeX, sizeZ, x, y, cellPx, width, height, iconsVisible }: Props) {
  const hidden = useMemo(() => new Set(settings.hidden), [settings.hidden])
  const shown = useMemo(() => data.visits.filter((v) => {
    if (!settings.visit[v.point.kind]) return false
    if (v.player < 0) return settings.showUnreachable
    return v.day <= settings.days && !hidden.has(data.players[v.player].start.key)
  }), [data.visits, data.players, settings.visit, settings.showUnreachable, settings.days, hidden])

  const inView = useMemo(() => {
    const out: { key: string; left: number; top: number; kind: VisitKind; day: number; color: string; contested: boolean }[] = []
    for (const v of shown) {
      const tx = v.point.node % sizeX
      const tz = (v.point.node - tx) / sizeX
      const left = x + (tx + 0.5) * cellPx
      const top = y + (sizeZ - tz - 0.5) * cellPx
      if (left < -24 || top < -24 || left > width + 24 || top > height + 24) continue
      out.push({ key: v.point.key, left, top, kind: v.point.kind, day: v.day, color: v.player < 0 ? '#6b7280' : reachColor(data.players[v.player].colorIndex), contested: v.contested })
      if (out.length >= MAX_MARKERS) break
    }
    return out
  }, [shown, data.players, sizeX, sizeZ, x, y, cellPx, width, height])

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {inView.map((m) => {
        // Nobody gets there: a red "no" sign right on the object, sized to its tile, so it stands out from the day badges.
        if (m.day === 0) {
          const size = iconsVisible ? Math.min(40, Math.max(16, cellPx * 0.9)) : 12
          return (
            <Ban key={m.key} className="absolute text-red-500" strokeWidth={3} style={{ left: m.left - size / 2, top: m.top - size / 2, width: size, height: size, filter: 'drop-shadow(0 0 1.5px rgba(255,255,255,0.9))' }} />
          )
        }
        if (!iconsVisible) {
          return (
            <span
              key={m.key}
              className="absolute rounded-full"
              style={{ left: m.left - 4, top: m.top - 4, width: 8, height: 8, background: m.color, boxShadow: m.contested ? '0 0 0 1.5px #fff' : '0 0 0 1px rgba(0,0,0,0.6)' }}
            />
          )
        }
        const Icon = KIND_ICON[m.kind]
        const offset = cellPx * 0.5
        return (
          <span
            key={m.key}
            className="absolute flex items-center gap-0.5 rounded-full px-1 text-[10px] font-semibold leading-none text-white"
            style={{ left: m.left + offset - 10, top: m.top - offset - 6, height: 16, background: '#111827', border: `1.5px solid ${m.contested ? '#fff' : m.color}`, boxShadow: '0 0 0 1px rgba(0,0,0,0.55)' }}
          >
            <Icon className="h-2.5 w-2.5" />
            {m.day}
          </span>
        )
      })}
    </div>
  )
}
