// ─── Random map dialog — "describe the map", the AI plans the zones (issue #332) ────
// The description goes to the text writer (Rust), which returns a validated zone plan. The plan is shown as a list the player can
// rename and soften before it becomes the dialog's game template. Nothing the model wrote reaches the map except zone names in this
// list and the picks from fixed lists the validator accepted.

import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Settings2 } from '@/components/ui/icons'
import { biomeName } from '@/lib/map-grid/terrain-names'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { TRANSLATABLE_LANGUAGES, languageLabel } from '@/lib/languages'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import TextWriterSettingsDialog from '@/components/story/TextWriterSettingsDialog'
import { interactableSubcategoryName } from '@/lib/map-grid/interactable-subcategories'
import { diffPlans, type PlanChange } from '@/lib/rmg/plan-diff'
import { pictureFromUrl } from '@/lib/rmg/plan-picture'
import { MAX_PLAN_PROMPT_CHARS, describeError, onWriterStatus, planMapFromPrompt, refineMapPlan, textWriterReady, textWriterSupported, type TextWriterError } from '@/lib/text-writer'
import { factionDisplayName } from '@/lib/factions'
import { useCatalogStore } from '@/store/useCatalogStore'
import { isBossZone, PLAN_BIOMES, PLAN_FACTIONS, type PlanFaction, PLAN_GOALS, PLAN_MAP_SIZES, PLAN_SIZES, validateZonePlan, zonePlanToGameTemplate, type ZonePlan } from '@/lib/rmg/zone-plan'
import { readBundledGameTemplateJson } from '@/lib/rmg/rmg-template-catalog'
import { presetKey } from '@/lib/map-size'

export interface PlannedTemplate {
  name: string
  json: string
  sizeKey: string
  plan: ZonePlan
  /** The player's description, kept for the story's texts. */
  description: string
  /** Add an intro dialog and a quest to take the goal town once the map is made. */
  withStory: boolean
  /** A game language id for the story's texts besides English, or 'english' for English only. */
  textLang: string
}

interface Props {
  disabled?: boolean
  onUse: (planned: PlannedTemplate) => void
  /** The panel sits in Generate on map: the plan is kept for the run (no template is built), and the picture behind the map can go to the service with the description. */
  onMap?: { pictureUrl: string | null }
}

/** The goal zone has to fit the kind: the enemy start zone for a hero goal (the last start zone, the first is the player), a zone that is not a start zone otherwise. */
function goalFor(plan: ZonePlan, kind: ZonePlan['goal']['kind']): ZonePlan['goal'] {
  const isStart = (id: string) => plan.zones.find((z) => z.id === id)?.role === 'start'
  if (kind === 'hero') {
    if (plan.boss) return { kind, zone: plan.boss.zone }
    const starts = plan.zones.filter((z) => z.role === 'start')
    return { kind, zone: isStart(plan.goal.zone) ? plan.goal.zone : starts[starts.length - 1].id }
  }
  if (!isStart(plan.goal.zone)) return { kind, zone: plan.goal.zone }
  return { kind, zone: (plan.zones.find((z) => z.role === 'goal') ?? plan.zones.find((z) => z.role !== 'start') ?? plan.zones[0]).id }
}

export default function MapPlanPanel({ disabled, onUse, onMap }: Props) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [ready, setReady] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [plan, setPlan] = useState<ZonePlan | null>(null)
  const [withStory, setWithStory] = useState(true)
  const [textLang, setTextLang] = useState('english')
  const [change, setChange] = useState('')
  const [sendPicture, setSendPicture] = useState(true)
  const catalog = useCatalogStore((st) => st.catalog)
  const [history, setHistory] = useState<ZonePlan[]>([])
  const [changes, setChanges] = useState<PlanChange[] | null>(null)

  const refreshReady = useCallback(async () => setReady(await textWriterReady()), [])
  useEffect(() => { void refreshReady() }, [refreshReady])
  useEffect(() => {
    if (!busy) return
    let off: (() => void) | undefined
    let cancelled = false
    void onWriterStatus(setStatus).then((fn) => { if (cancelled) fn(); else off = fn })
    return () => { cancelled = true; off?.() }
  }, [busy])

  if (!textWriterSupported()) return <p className="text-xs text-muted-foreground">{t('common.generateRandomMapDialog.plan.needsDesktop')}</p>

  const runPlan = async () => {
    setBusy(true)
    setError(null)
    setStatus('')
    try {
      const picture = onMap?.pictureUrl && sendPicture ? await pictureFromUrl(onMap.pictureUrl) : undefined
      setPlan(await planMapFromPrompt(text, picture))
      setHistory([])
      setChanges(null)
    } catch (e) {
      setError(describeError(e as TextWriterError) ?? t('common.generateRandomMapDialog.plan.failed'))
    } finally {
      setBusy(false)
    }
  }

  // The whole plan as it stands, with the player's edits, goes back with the wish; the answer replaces it and the last plan is kept for Undo.
  const runRefine = async () => {
    if (!plan) return
    setBusy(true)
    setError(null)
    setStatus('')
    try {
      const next = await refineMapPlan(text, plan, change)
      setHistory((h) => [...h, plan])
      setChanges(diffPlans(plan, next))
      setPlan(next)
      setChange('')
    } catch (e) {
      setError(describeError(e as TextWriterError) ?? t('common.generateRandomMapDialog.plan.failed'))
    } finally {
      setBusy(false)
    }
  }

  const undoRefine = () => {
    const prev = history[history.length - 1]
    if (!prev) return
    setPlan(prev)
    setHistory((h) => h.slice(0, -1))
    setChanges(null)
  }

  const toggleBiome = (id: string, biome: string) =>
    setPlan((p) => {
      if (!p) return p
      return { ...p, zones: p.zones.map((z) => {
        if (z.id !== id) return z
        if (z.biomes.includes(biome)) return z.biomes.length > 1 ? { ...z, biomes: z.biomes.filter((b) => b !== biome) } : z
        return z.biomes.length < 3 ? { ...z, biomes: [...z.biomes, biome] } : z
      }) }
    })

  const changeLine = (c: PlanChange): string => {
    const k = 'common.generateRandomMapDialog.plan.refine'
    if (c.kind === 'added' || c.kind === 'removed') return t(`${k}.${c.kind}`, { name: c.name })
    if (c.kind === 'part') return t(`${k}.partChanged`, { part: t(`${k}.part.${c.part}`) })
    const zc = c
    const shown = (v: string) => (zc.field === 'role' ? t(`common.generateRandomMapDialog.plan.role.${v}`, { defaultValue: v }) : zc.field === 'size' ? t(`common.generateRandomMapDialog.plan.size.${v}`, { defaultValue: v }) : v)
    return t(`${k}.zoneField`, { name: zc.name, field: t(`${k}.field.${zc.field}`), from: shown(zc.from), to: shown(zc.to) })
  }

  const applyPlan = async () => {
    if (!plan) return
    const checked = validateZonePlan(plan)
    if ('error' in checked) { setError(checked.error); return }
    if (onMap) {
      onUse({ name: checked.plan.title, json: '', sizeKey: '', plan: checked.plan, description: text.trim(), withStory, textLang })
      return
    }
    const skeleton = await readBundledGameTemplateJson('Expanse.rmg.json')
    if (!skeleton) { setError(t('common.generateRandomMapDialog.plan.failed')); return }
    const size = PLAN_MAP_SIZES[checked.plan.mapSize]
    onUse({ name: checked.plan.title, json: zonePlanToGameTemplate(checked.plan, JSON.parse(skeleton)), sizeKey: presetKey({ sizeX: size, sizeZ: size }), plan: checked.plan, description: text.trim(), withStory, textLang })
  }

  const setZone = (id: string, patch: Partial<ZonePlan['zones'][number]>) =>
    setPlan((p) => (p ? { ...p, zones: p.zones.map((z) => (z.id === id ? { ...z, ...patch } : z)) } : p))
  const nameOf = (id: string) => plan?.zones.find((z) => z.id === id)?.name ?? id
  const settingsLine = plan?.settings
    ? [
        ...(['trees', 'mountains', 'rocks', 'obstacles', 'treasure', 'interactables', 'guards'] as const).flatMap((k) => (plan.settings?.[k] ? [`${t(`common.generateRandomMapDialog.plan.setting.${k}`)}: ${t(`common.generateRandomMapDialog.plan.level.${plan.settings[k]}`)}`] : [])),
        ...(plan.settings.exclude?.length ? [`${t('common.generateRandomMapDialog.plan.setting.exclude')}: ${plan.settings.exclude.map((c) => interactableSubcategoryName(c)).join(', ')}`] : []),
      ].join('; ')
    : ''

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{t('common.generateRandomMapDialog.plan.title')}</Label>
      <Textarea
        value={text}
        maxLength={MAX_PLAN_PROMPT_CHARS}
        rows={6}
        className="min-h-24 resize-y text-sm"
        placeholder={t('common.generateRandomMapDialog.plan.placeholder')}
        onChange={(e) => setText(e.target.value)}
        disabled={disabled || busy}
      />
      <div className="flex items-center gap-2">
        {ready ? (
          <Button type="button" size="sm" className="h-8" onClick={() => void runPlan()} disabled={disabled || busy || text.trim().length < 10}>
            {busy ? t('common.generateRandomMapDialog.plan.planning') : t('common.generateRandomMapDialog.plan.plan')}
          </Button>
        ) : (
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => setSettingsOpen(true)}>
            {t('common.generateRandomMapDialog.plan.setUp')}
          </Button>
        )}
        {ready && (
          <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title={t('story.textWriterSettingsDialog.textWriter')} aria-label={t('story.textWriterSettingsDialog.textWriter')} onClick={() => setSettingsOpen(true)}>
            <Settings2 className="h-4 w-4" />
          </Button>
        )}
        <span className="text-[11px] text-muted-foreground tabular-nums">{t('common.generateRandomMapDialog.plan.characters', { count: text.length })}</span>
        {busy && status && <span className="truncate text-[11px] text-muted-foreground">{status}</span>}
      </div>
      {onMap?.pictureUrl && (
        <label className="flex items-start gap-2 text-xs">
          <Checkbox checked={sendPicture} onCheckedChange={(v) => setSendPicture(v === true)} className="mt-0.5" />
          <span>{t('common.generateRandomMapDialog.plan.picture.send')}</span>
        </label>
      )}
      <p className="text-[11px] text-muted-foreground">{t('common.generateRandomMapDialog.plan.disclosure')}{onMap?.pictureUrl && sendPicture ? ` ${t('common.generateRandomMapDialog.plan.picture.disclosure')}` : ''}</p>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {plan && (
        <div className="space-y-1.5 rounded border border-border p-2">
          <Input value={plan.title} maxLength={40} className="h-7 text-sm font-medium" onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
          <div className="space-y-1">
            {plan.zones.map((z) => (
              <div key={z.id} className="space-y-1 rounded bg-muted/30 p-1.5">
                <div className="flex items-center gap-1.5 text-xs">
                  <Input value={z.name} maxLength={30} className="h-6 flex-1 text-xs" onChange={(e) => setZone(z.id, { name: e.target.value })} />
                  {z.role === 'start' && (
                    <Input value={z.hero ?? ''} maxLength={30} className="h-6 w-28 text-xs" placeholder={t('common.generateRandomMapDialog.plan.hero')} title={t('common.generateRandomMapDialog.plan.hero')} onChange={(e) => setZone(z.id, { hero: e.target.value })} />
                  )}
                  {z.role === 'start' && (
                    <Select value={z.faction ?? 'any'} onValueChange={(v) => setZone(z.id, { faction: v === 'any' ? undefined : (v as PlanFaction) })}>
                      <SelectTrigger className="h-6 w-28 text-xs" title={t('common.generateRandomMapDialog.plan.faction')}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">{t('common.generateRandomMapDialog.plan.factionAny')}</SelectItem>
                        {(Object.keys(PLAN_FACTIONS) as PlanFaction[]).map((f) => <SelectItem key={f} value={f}>{factionDisplayName(PLAN_FACTIONS[f], catalog?.factions)}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{t(`common.generateRandomMapDialog.plan.role.${z.role}`)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-xs">
                  {PLAN_BIOMES.map((b, i) => {
                    const on = z.biomes.includes(b)
                    return (
                      <button key={b} type="button" aria-pressed={on} onClick={() => toggleBiome(z.id, b)} className={`rounded border px-1.5 py-0.5 text-[10px] ${on ? 'border-primary bg-primary/20 text-foreground' : 'border-border text-muted-foreground'}`}>
                        {biomeName((i + 1) as BiomeId)}
                      </button>
                    )
                  })}
                  <Select value={z.size} onValueChange={(v) => setZone(z.id, { size: v as ZonePlan['zones'][number]['size'] })}>
                    <SelectTrigger className="ml-auto h-6 w-24 text-xs" title={t('common.generateRandomMapDialog.plan.sizeHint')}><SelectValue /></SelectTrigger>
                    <SelectContent>{PLAN_SIZES.map((sz) => <SelectItem key={sz} value={sz}>{t(`common.generateRandomMapDialog.plan.size.${sz}`)}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={String(z.danger)} onValueChange={(v) => setZone(z.id, { danger: Number(v) })} disabled={z.role === 'start' && !isBossZone(plan, z)}>
                    <SelectTrigger className="h-6 w-14 text-xs" title={t('common.generateRandomMapDialog.plan.danger')}><SelectValue /></SelectTrigger>
                    <SelectContent>{[1, 2, 3, 4, 5].map((d) => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
            ))}
          </div>
          {settingsLine && <p className="text-[11px] text-muted-foreground">{t('common.generateRandomMapDialog.plan.settingsApplied', { list: settingsLine })}</p>}
          {plan.heroes && plan.heroes.length > 0 && <p className="text-[11px] text-muted-foreground">{t('common.generateRandomMapDialog.plan.extraHeroes', { list: plan.heroes.map((h) => `${h.name} (${nameOf(h.zone)})`).join(', ') })}</p>}
          {plan.items && plan.items.length > 0 && <p className="text-[11px] text-muted-foreground">{t('common.generateRandomMapDialog.plan.items', { list: plan.items.map((i) => `${i.name} (${i.hero})`).join(', ') })}</p>}
          {plan.story && <p className="text-[11px] text-muted-foreground">{t('common.generateRandomMapDialog.plan.story', { title: plan.story.title, count: plan.story.beats.length, steps: plan.story.beats.map((b) => b.kind).join(' → ') })}</p>}
          {plan.ignored && plan.ignored.length > 0 && <p className="text-[11px] text-amber-600">{t('common.generateRandomMapDialog.plan.ignored', { list: plan.ignored.join('; ') })}</p>}
          <p className="text-[11px] text-muted-foreground">
            {plan.links.map((l) => `${nameOf(l.a)} – ${nameOf(l.b)} (${t(`common.generateRandomMapDialog.plan.link.${l.kind}`)})`).join('; ')}
          </p>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="shrink-0">{t('common.generateRandomMapDialog.plan.goal', { zone: nameOf(plan.goal.zone) })}</span>
            <Select value={plan.goal.kind} onValueChange={(v) => setPlan({ ...plan, goal: goalFor(plan, v as ZonePlan['goal']['kind']) })}>
              <SelectTrigger className="h-6 flex-1 text-xs" title={t('common.generateRandomMapDialog.plan.goalKindHint')}><SelectValue /></SelectTrigger>
              <SelectContent>{PLAN_GOALS.map((g) => <SelectItem key={g} value={g} disabled={g === 'hero' && plan.zones.filter((z) => z.role === 'start').length < 2}>{t(`common.generateRandomMapDialog.plan.goalKind.${g}`)}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">{t('common.generateRandomMapDialog.plan.refine.label')}</Label>
            <Textarea value={change} rows={2} maxLength={2000} className="text-xs" placeholder={t('common.generateRandomMapDialog.plan.refine.placeholder')} onChange={(e) => setChange(e.target.value)} />
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => void runRefine()} disabled={disabled || busy || change.trim().length < 3}>
                {busy ? t('common.generateRandomMapDialog.plan.refine.working') : t('common.generateRandomMapDialog.plan.refine.button')}
              </Button>
              {history.length > 0 && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={undoRefine} disabled={busy}>{t('common.generateRandomMapDialog.plan.refine.undo')}</Button>}
            </div>
            {changes && <p className="text-[11px] text-muted-foreground">{changes.length === 0 ? t('common.generateRandomMapDialog.plan.refine.nothing') : t('common.generateRandomMapDialog.plan.refine.changes', { list: changes.map(changeLine).join('; ') })}</p>}
          </div>
          <label className="flex items-center gap-2 text-xs">
            <Checkbox checked={withStory} onCheckedChange={(v) => setWithStory(v === true)} />
            {t('common.generateRandomMapDialog.plan.withStory')}
          </label>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="shrink-0">{t('common.generateRandomMapDialog.plan.textLanguage')}</span>
            <Select value={textLang} onValueChange={setTextLang}>
              <SelectTrigger className="h-6 w-48 text-xs" title={t('common.generateRandomMapDialog.plan.textLanguageHint')}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="english">{t('common.generateRandomMapDialog.plan.englishOnly')}</SelectItem>
                {TRANSLATABLE_LANGUAGES.map((l) => <SelectItem key={l.id} value={l.id}>{languageLabel(l.id)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" className="h-8" onClick={() => void applyPlan()} disabled={disabled}>{onMap ? t('common.generateRandomMapDialog.plan.picture.use') : t('common.generateRandomMapDialog.plan.use')}</Button>
            <span className="text-[11px] text-muted-foreground">{onMap ? t('common.generateRandomMapDialog.plan.picture.useHint') : t('common.generateRandomMapDialog.plan.useHint')}</span>
          </div>
        </div>
      )}
      <TextWriterSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} onChanged={() => void refreshReady()} />
    </div>
  )
}
