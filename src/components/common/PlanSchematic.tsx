// ─── A schematic of a zone plan (issue #332) ──────────────────────────────────────
// Zones are blobs, links are lines. A plan made from a picture has a position for every zone (`at`, 0 to 1000 from the left and from the top) and is drawn there;
// a plan from a description alone is laid out by springs along its links. Either way the zones are then spread over the whole drawing (`spread`). Only a diagram of the plan: the generator decides the real terrain.

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { BIOME_BASE_COLORS, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { PLAN_BIOMES, type ZonePlan } from '@/lib/rmg/zone-plan'

const F = 'common.generateRandomMapDialog.plan.flow'

const RADIUS = { small: 62, medium: 84, large: 108 } as const
const BOX = 1000
/** The drawing is wider than tall, like the pane it sits in, so the zones can use the whole width. */
const W = 1500
const H = 1000
/** Room kept round the zone centres: a blob and its ring, and the name and hero under it. */
const MARGIN = { left: 210, right: 210, top: 170, bottom: 230 }
const SKULL = String.fromCharCode(0x2620)
/** A four-point star marks the goal town. */
const STAR = String.fromCharCode(0x2726)
const PAD = 150

type Point = { x: number; y: number }

/** Positions for a plan with none: zones start on a circle, links pull their ends to a rest length, every pair pushes apart. Deterministic. */
function autoLayout(plan: ZonePlan): Map<string, Point> {
  const n = plan.zones.length
  const pos = plan.zones.map((_, i) => ({ x: BOX / 2 + 300 * Math.cos((i / n) * Math.PI * 2), y: BOX / 2 + 300 * Math.sin((i / n) * Math.PI * 2) }))
  const index = new Map(plan.zones.map((z, i) => [z.id, i]))
  const rest = 300
  for (let step = 0; step < 300; step++) {
    const force = pos.map(() => ({ x: 0, y: 0 }))
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i].x - pos[j].x
        const dy = pos[i].y - pos[j].y
        const d = Math.max(20, Math.hypot(dx, dy))
        const push = 60000 / (d * d)
        force[i].x += (dx / d) * push; force[i].y += (dy / d) * push
        force[j].x -= (dx / d) * push; force[j].y -= (dy / d) * push
      }
    }
    for (const l of plan.links) {
      const a = index.get(l.a)!
      const b = index.get(l.b)!
      const dx = pos[b].x - pos[a].x
      const dy = pos[b].y - pos[a].y
      const d = Math.max(20, Math.hypot(dx, dy))
      const pull = (d - rest) * 0.05
      force[a].x += (dx / d) * pull; force[a].y += (dy / d) * pull
      force[b].x -= (dx / d) * pull; force[b].y -= (dy / d) * pull
    }
    for (let i = 0; i < n; i++) { pos[i].x += force[i].x; pos[i].y += force[i].y }
  }
  const minX = Math.min(...pos.map((p) => p.x)), maxX = Math.max(...pos.map((p) => p.x))
  const minY = Math.min(...pos.map((p) => p.y)), maxY = Math.max(...pos.map((p) => p.y))
  const scale = Math.min((BOX - 2 * PAD) / Math.max(1, maxX - minX), (BOX - 2 * PAD) / Math.max(1, maxY - minY))
  return new Map(plan.zones.map((z, i) => [z.id, { x: BOX / 2 + (pos[i].x - (minX + maxX) / 2) * scale, y: BOX / 2 + (pos[i].y - (minY + maxY) / 2) * scale }]))
}

/** Spreads the zones over the whole drawing: each axis is stretched to fill its room (an axis the zones hardly vary along is centred instead), then overlapping zones are pushed apart. */
function spread(plan: ZonePlan, raw: Map<string, Point>): Map<string, Point> {
  const ids = plan.zones.map((z) => z.id)
  const xs = ids.map((id) => raw.get(id)!.x)
  const ys = ids.map((id) => raw.get(id)!.y)
  const place = (v: number[], lo: number, hi: number): number[] => {
    const min = Math.min(...v), max = Math.max(...v)
    return max - min < BOX * 0.12 ? v.map(() => (lo + hi) / 2) : v.map((x) => lo + ((x - min) / (max - min)) * (hi - lo))
  }
  const px = place(xs, MARGIN.left, W - MARGIN.right)
  const py = place(ys, MARGIN.top, H - MARGIN.bottom)
  const pos = ids.map((_, i) => ({ x: px[i], y: py[i] }))
  const radius = plan.zones.map((z) => RADIUS[z.size] * 1.3)
  for (let step = 0; step < 40; step++) {
    for (let i = 0; i < pos.length; i++) {
      for (let j = i + 1; j < pos.length; j++) {
        const dx = pos[j].x - pos[i].x
        const dy = pos[j].y - pos[i].y
        const d = Math.max(1, Math.hypot(dx, dy))
        const want = radius[i] + radius[j] + 40
        if (d >= want) continue
        const move = (want - d) / 2
        pos[i].x -= (dx / d) * move; pos[i].y -= (dy / d) * move
        pos[j].x += (dx / d) * move; pos[j].y += (dy / d) * move
      }
    }
  }
  return new Map(ids.map((id, i) => [id, pos[i]]))
}

/** An irregular outline round a centre, the same for the same zone id. */
function blobPath(id: string, c: Point, r: number): string {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  const rand = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
  const points = 14
  const pts: Point[] = []
  for (let i = 0; i < points; i++) {
    const a = (i / points) * Math.PI * 2
    const k = r * (0.84 + rand() * 0.3)
    pts.push({ x: c.x + Math.cos(a) * k, y: c.y + Math.sin(a) * k })
  }
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + ' Z'
}

interface Props {
  plan: ZonePlan
  selectedId?: string | null
  onSelect?: (id: string) => void
}

export default function PlanSchematic({ plan, selectedId, onSelect }: Props) {
  const { t } = useTranslation()
  const positions = useMemo(() => {
    if (plan.zones.every((z) => z.at)) return spread(plan, new Map(plan.zones.map((z) => [z.id, { x: z.at!.x, y: z.at!.y }])))
    return spread(plan, autoLayout(plan))
  }, [plan])
  const starts = plan.zones.filter((z) => z.role === 'start')
  const linkStyle = {
    road: { stroke: '#9a7b3a', width: 6, dash: undefined },
    guarded: { stroke: '#b5533c', width: 9, dash: '18 10' },
    portal: { stroke: '#7a5bc4', width: 6, dash: '4 14' },
  } as const

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full rounded-xl border border-border bg-accent/40" role="img" aria-label={plan.title}>
      <defs>
        <pattern id="plan-grid" width="50" height="50" patternUnits="userSpaceOnUse">
          <path d="M50 0H0V50" fill="none" stroke="hsl(var(--border))" strokeOpacity={0.55} strokeWidth={1.5} />
        </pattern>
      </defs>
      <rect width={W} height={H} fill="url(#plan-grid)" />
      <g className="stroke-muted-foreground fill-muted-foreground" transform={`translate(${W - 90} 60)`} aria-hidden>
        <text x={0} y={0} textAnchor="middle" fontSize={30} fontWeight={600} stroke="none">N</text>
        <line x1={0} y1={18} x2={0} y2={96} strokeWidth={4} strokeLinecap="round" />
        <path d="M-16 40 L0 16 L16 40" fill="none" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      </g>
      {plan.links.map((l) => {
        const a = positions.get(l.a)
        const b = positions.get(l.b)
        if (!a || !b) return null
        const s = linkStyle[l.kind]
        return <line key={`${l.a}-${l.b}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={s.stroke} strokeWidth={s.width} strokeDasharray={s.dash} strokeLinecap="round" />
      })}
      {plan.zones.map((z) => {
        const c = positions.get(z.id)!
        const r = RADIUS[z.size]
        const biome = Math.max(0, PLAN_BIOMES.indexOf(z.biomes[0])) + 1
        const color = BIOME_BASE_COLORS[biome as BiomeId]
        const isGoal = plan.goal.zone === z.id
        const lone = plan.boss?.zone === z.id
        const selected = selectedId === z.id
        const player = starts.indexOf(z)
        return (
          <g key={z.id} onClick={() => onSelect?.(z.id)} className="cursor-pointer">
            <path d={blobPath(z.id, c, r * 1.18)} fill="hsl(var(--background))" />
            <path d={blobPath(z.id, c, r * 1.18)} fill={color} fillOpacity={0.22} stroke={color} strokeOpacity={0.5} strokeWidth={3} />
            <path d={blobPath(z.id, c, r)} fill={color} fillOpacity={0.7} stroke={selected ? 'hsl(var(--primary))' : color} strokeWidth={selected ? 10 : 4} />
            {isGoal && <circle cx={c.x} cy={c.y} r={r * 1.3} fill="none" stroke={lone || plan.goal.kind === 'hero' ? '#c0392b' : '#e6c35c'} strokeWidth={6} strokeDasharray="10 8" />}
            {isGoal && !lone && (plan.goal.kind === 'capture' || plan.goal.kind === 'defeat') && <text x={c.x} y={c.y + 14} textAnchor="middle" fontSize={44} fill="#f4e7c3" stroke="#6b4a1f" strokeWidth={2}>{STAR}</text>}
            {z.role === 'start' && (
              <>
                <circle cx={c.x} cy={c.y - 6} r={26} fill="#f4e7c3" stroke="#6b4a1f" strokeWidth={4} />
                <text x={c.x} y={c.y + 4} textAnchor="middle" fontSize={26} fontWeight={700} fill="#6b4a1f">{player + 1}</text>
              </>
            )}
            {lone && <text x={c.x} y={c.y + 10} textAnchor="middle" fontSize={44}>{SKULL}</text>}
            <text x={c.x} y={c.y + r + 34} textAnchor="middle" fontSize={34} fontWeight={600} className="fill-foreground" stroke="hsl(var(--background))" strokeWidth={8} paintOrder="stroke">
              {z.name}
            </text>
            <text x={c.x} y={c.y + r + 68} textAnchor="middle" fontSize={26} className="fill-muted-foreground" stroke="hsl(var(--background))" strokeWidth={6} paintOrder="stroke">
              {lone && plan.boss ? plan.boss.name : z.role === 'start' ? [z.hero, t('common.mapFromImageDialog.playerN', { n: player + 1 })].filter(Boolean).join(' · ') : t(`${F}.roleLong.${z.role}`)}
            </text>
          </g>
        )
      })}
      <title>{t('common.generateRandomMapDialog.plan.workspace.schematic')}</title>
    </svg>
  )
}
