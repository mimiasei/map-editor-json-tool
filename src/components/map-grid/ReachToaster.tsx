// ─── Map Grid: hero reach panel ───────────────────────────────────────────────
// Days slider, players, what to show, the movement rules and the numbers behind them. A floating panel at the top left of the map view
// (the tool toaster owns the top right).

import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Input } from '@/components/ui/input'
import { Cancel } from '@/components/ui/icons'
import { useCatalogStore } from '@/store/useCatalogStore'
import type { ReachData } from '@/hooks/useHeroReach'
import { FACTION_CHOICES } from '@/lib/map-grid/hero-reach/movement-model'
import { MAX_REACH_DAYS } from '@/lib/map-grid/hero-reach/reach-world'
import { reachColor } from '@/lib/map-grid/hero-reach/reach-colors'
import { VISIT_KINDS, type VisitKind } from '@/lib/map-grid/hero-reach/visit-points'
import { BIOME_NAMES, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { DEFAULT_REACH, type ReachSettings } from '@/store/useReachStore'

interface Props {
  data: ReachData | null
  computing: boolean
  settings: ReachSettings
  update: (patch: Partial<ReachSettings>) => void
  onClose: () => void
}

function Row({ label, checked, onChange, title }: { label: string; checked: boolean; onChange: (v: boolean) => void; title?: string }) {
  return (
    <label className="flex items-center justify-between gap-2" title={title}>
      <span>{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

function Heading({ children }: { children: string }) {
  return <p className="pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>
}

export default function ReachToaster({ data, computing, settings, update, onClose }: Props) {
  const { t } = useTranslation()
  const catalog = useCatalogStore((s) => s.catalog)
  const m = settings.movement
  const setMovement = (patch: Partial<typeof m>) => update({ movement: { ...m, ...patch } })
  const factionName = (id: string): string => catalog?.factions.find((f) => f.id === id)?.name ?? id
  const percent = (key: 'nonNativePenalty' | 'desertPenalty' | 'roadBonus1' | 'roadBonus2', label: string) => (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <Input type="number" className="h-6 w-16 px-1 text-xs" min={0} max={300} value={Math.round(m[key] * 100)} onChange={(e) => setMovement({ [key]: Math.max(0, Number(e.target.value) || 0) / 100 })} />
    </label>
  )
  const number = (key: 'mpPerDay' | 'stepCost' | 'diagonalFactor', label: string, step: number) => (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <Input type="number" className="h-6 w-16 px-1 text-xs" min={step} step={step} value={m[key]} onChange={(e) => setMovement({ [key]: Math.max(step, Number(e.target.value) || step) })} />
    </label>
  )

  const counts = (playerIndex: number): Record<VisitKind, number> => {
    const out = Object.fromEntries(VISIT_KINDS.map((k) => [k, 0])) as Record<VisitKind, number>
    for (const v of data?.visits ?? []) if (v.player === playerIndex && v.day <= settings.days) out[v.point.kind]++
    return out
  }
  const nearestPlayerDays = (playerIndex: number): number => {
    if (!data) return 0
    const me = data.players[playerIndex]
    let best = 0
    data.players.forEach((other, i) => {
      if (i === playerIndex) return
      const d = me.result.day[other.start.node]
      if (d > 0 && (best === 0 || d < best)) best = d
    })
    return best
  }

  return (
    <div className="absolute left-2 top-2 z-[1000] flex max-h-[calc(100%-1rem)] w-72 flex-col rounded-lg bg-popover/95 p-2 text-xs shadow-lg ring-1 ring-border" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()} data-nodrag>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{t('mapGrid.reach.title')}{computing ? ' …' : ''}</span>
        <Button variant="ghost" size="icon" className="h-6 w-6" title={t('mapGrid.reach.close')} onClick={onClose}><Cancel className="h-3.5 w-3.5" /></Button>
      </div>
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        <p className="text-muted-foreground">{t('mapGrid.reach.intro')}</p>

        <div className="space-y-1">
          <div className="flex justify-between"><span className="font-medium">{t('mapGrid.reach.daysLabel')}</span><span className="tabular-nums">{t('mapGrid.reach.days', { count: settings.days })}</span></div>
          <Slider min={1} max={MAX_REACH_DAYS} step={1} value={[settings.days]} onValueChange={([d]) => update({ days: d })} />
        </div>

        <Heading>{t('mapGrid.reach.players')}</Heading>
        {data && data.players.length === 0 && <p className="text-muted-foreground">{t('mapGrid.reach.noStarts')}</p>}
        {data?.players.map((p, i) => {
          const hidden = settings.hidden.includes(p.start.key)
          const override = settings.factionOverride[p.start.key] ?? ''
          const native = p.native ? BIOME_NAMES[p.native as BiomeId] : null
          const c = counts(i)
          return (
            <div key={p.start.key} className="space-y-0.5 rounded border border-border px-1.5 py-1">
              <div className="flex items-center gap-1.5">
                <input type="checkbox" checked={!hidden} onChange={() => update({ hidden: hidden ? settings.hidden.filter((k) => k !== p.start.key) : [...settings.hidden, p.start.key] })} />
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: reachColor(p.colorIndex) }} />
                <span className="font-medium">{t('mapGrid.reach.player', { n: p.start.owner || i + 1 })}</span>
                <span className="text-muted-foreground">{t(p.start.isCity ? 'mapGrid.reach.city' : 'mapGrid.reach.hero')}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <select className="h-6 min-w-0 flex-1 rounded border border-border bg-background px-1 text-xs" value={override} onChange={(e) => {
                  const next = { ...settings.factionOverride }
                  if (e.target.value) next[p.start.key] = e.target.value
                  else delete next[p.start.key]
                  update({ factionOverride: next })
                }}>
                  <option value="">{t('mapGrid.reach.factionMap')}</option>
                  <option value="none">{t('mapGrid.reach.factionNone')}</option>
                  {FACTION_CHOICES.map((f) => <option key={f} value={f}>{factionName(f)}</option>)}
                </select>
                <span className="shrink-0 text-muted-foreground">{native ? t('mapGrid.reach.native', { biome: native }) : t('mapGrid.reach.noNative')}</span>
              </div>
              {!hidden && (
                <p className="text-muted-foreground">
                  {VISIT_KINDS.filter((k) => settings.visit[k] && c[k] > 0).map((k) => `${t(`mapGrid.reach.kinds.${k}`)} ${c[k]}`).join(' · ') || t('mapGrid.reach.nothingYet')}
                  {nearestPlayerDays(i) > 0 ? ` · ${t('mapGrid.reach.nearestPlayer', { count: nearestPlayerDays(i) })}` : ''}
                </p>
              )}
            </div>
          )
        })}

        <Heading>{t('mapGrid.reach.show')}</Heading>
        <Row label={t('mapGrid.reach.range')} checked={settings.range} onChange={(range) => update({ range })} />
        <Row label={t('mapGrid.reach.dayLines')} checked={settings.dayLines} onChange={(dayLines) => update({ dayLines })} />
        <Row label={t('mapGrid.reach.routes')} checked={settings.routes} onChange={(routes) => update({ routes })} title={t('mapGrid.reach.routesTitle')} />
        <Row label={t('mapGrid.reach.routesAll')} checked={settings.routesAll} onChange={(routesAll) => update({ routesAll })} title={t('mapGrid.reach.routesAllTitle')} />
        <Row label={t('mapGrid.reach.animate')} checked={settings.animate} onChange={(animate) => update({ animate })} />
        <Row label={t('mapGrid.reach.routesToPlayers')} checked={settings.routesToPlayers} onChange={(routesToPlayers) => update({ routesToPlayers })} />

        <Heading>{t('mapGrid.reach.visitPoints')}</Heading>
        {VISIT_KINDS.map((k) => (
          <Row key={k} label={t(`mapGrid.reach.kinds.${k}`)} checked={settings.visit[k]} onChange={(v) => update({ visit: { ...settings.visit, [k]: v } })} />
        ))}
        <Row label={t('mapGrid.reach.unreachable')} checked={settings.showUnreachable} onChange={(showUnreachable) => update({ showUnreachable })} title={t('mapGrid.reach.unreachableTitle')} />

        <Heading>{t('mapGrid.reach.rules')}</Heading>
        <Row label={t('mapGrid.reach.guardsBlock')} checked={settings.guardsBlock} onChange={(guardsBlock) => update({ guardsBlock })} title={t('mapGrid.reach.guardsBlockTitle')} />
        <Row label={t('mapGrid.reach.portals')} checked={settings.portals} onChange={(portals) => update({ portals })} />
        <Row label={t('mapGrid.reach.diagonal')} checked={m.allowDiagonal} onChange={(allowDiagonal) => setMovement({ allowDiagonal })} />

        <details className="rounded border border-border px-1.5 py-1">
          <summary className="cursor-pointer font-medium">{t('mapGrid.reach.calibration')}</summary>
          <div className="mt-1 space-y-1">
            <p className="text-muted-foreground">{t('mapGrid.reach.calibrationNote')}</p>
            {number('mpPerDay', t('mapGrid.reach.mpPerDay'), 1)}
            {number('stepCost', t('mapGrid.reach.stepCost'), 1)}
            {percent('nonNativePenalty', t('mapGrid.reach.nonNativePenalty'))}
            {percent('desertPenalty', t('mapGrid.reach.desertPenalty'))}
            {percent('roadBonus1', t('mapGrid.reach.roadBonus1'))}
            {percent('roadBonus2', t('mapGrid.reach.roadBonus2'))}
            {number('diagonalFactor', t('mapGrid.reach.diagonalFactor'), 0.1)}
            <Button variant="outline" size="sm" className="h-6 w-full text-xs" onClick={() => update({ movement: DEFAULT_REACH.movement })}>{t('mapGrid.reach.reset')}</Button>
          </div>
        </details>
      </div>
    </div>
  )
}
