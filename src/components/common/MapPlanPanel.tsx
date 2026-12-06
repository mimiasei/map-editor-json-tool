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
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import PlanSchematic from '@/components/common/PlanSchematic'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import TextWriterSettingsDialog from '@/components/story/TextWriterSettingsDialog'
import { interactableSubcategoryName } from '@/lib/map-grid/interactable-subcategories'
import { diffPlans, type PlanChange } from '@/lib/rmg/plan-diff'
import { pictureFromUrl } from '@/lib/rmg/plan-picture'
import { MAX_PLAN_PROMPT_CHARS, describeError, onWriterStatus, planMapFromPrompt, refineMapPlan, textWriterReady, textWriterSupported, type TextWriterError } from '@/lib/text-writer'
import { factionDisplayName } from '@/lib/factions'
import { useCatalogStore } from '@/store/useCatalogStore'
import { DEFAULT_WIN_OPTIONS, PLAN_WIN_CONDITION_IDS, type WinConditionId } from '@/lib/rmg/win-conditions'
import DurationField from '@/components/common/DurationField'
import { isBossZone, PLAN_BIOMES, PLAN_FACTIONS, type PlanFaction, PLAN_GOALS, PLAN_MAP_SIZES, PLAN_SIZES, validateZonePlan, zonePlanToGameTemplate, type ZonePlan } from '@/lib/rmg/zone-plan'
import { readBundledGameTemplateJson } from '@/lib/rmg/rmg-template-catalog'
import { presetKey } from '@/lib/map-size'

const PLAN_KEY = 'common.generateRandomMapDialog.plan' as const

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
  /** The game win conditions the plan asked for (Classic, Capital Hold) and the days to hold the capital. */
  winConditions: WinConditionId[]
  capitalHoldDays: number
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


/** Everything the plan windows share: the description, the service's plan, the edits, the refine round trips and the final "use". */
export function usePlanSession({ onMap, onUse, onApplied }: { onMap?: Props['onMap']; onUse: (planned: PlannedTemplate) => void; onApplied?: (planned: PlannedTemplate) => void }) {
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
  const [winConditions, setWinConditions] = useState<WinConditionId[]>(['classic'])
  const [capitalHoldDays, setCapitalHoldDays] = useState(DEFAULT_WIN_OPTIONS.capitalHoldDays)
  const [change, setChange] = useState('')
  const [sendPicture, setSendPicture] = useState(true)
  const catalog = useCatalogStore((st) => st.catalog)
  const [history, setHistory] = useState<ZonePlan[]>([])
  const [changes, setChanges] = useState<PlanChange[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const refreshReady = useCallback(async () => setReady(await textWriterReady()), [])
  useEffect(() => { void refreshReady() }, [refreshReady])
  useEffect(() => {
    if (!busy) return
    let off: (() => void) | undefined
    let cancelled = false
    void onWriterStatus(setStatus).then((fn) => { if (cancelled) fn(); else off = fn })
    return () => { cancelled = true; off?.() }
  }, [busy])

  // a zone picked on the schematic scrolls its card into view
  useEffect(() => { if (selected) document.getElementById(`plan-zone-${selected}`)?.scrollIntoView({ block: 'nearest' }) }, [selected])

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

  const applyPlan = async (): Promise<boolean> => {
    if (!plan) return false
    const checked = validateZonePlan(plan)
    if ('error' in checked) { setError(checked.error); return false }
    // Capital Hold needs an opponent's start city: with fewer than 2 start zones it is left out, whatever was ticked.
    const wins = winConditions.filter((c) => c !== 'capital-hold' || checked.plan.zones.filter((z) => z.role === 'start').length >= 2)
    const winConditionsNow: WinConditionId[] = wins.length > 0 ? wins : ['classic']
    const done = (p: PlannedTemplate) => { onUse({ ...p, winConditions: winConditionsNow }); onApplied?.(p) }
    if (onMap) {
      done({ name: checked.plan.title, json: '', sizeKey: '', plan: checked.plan, description: text.trim(), withStory, textLang, winConditions, capitalHoldDays })
      return true
    }
    const skeleton = await readBundledGameTemplateJson('Expanse.rmg.json')
    if (!skeleton) { setError(t('common.generateRandomMapDialog.plan.failed')); return false }
    const size = PLAN_MAP_SIZES[checked.plan.mapSize]
    done({ name: checked.plan.title, json: zonePlanToGameTemplate(checked.plan, JSON.parse(skeleton)), sizeKey: presetKey({ sizeX: size, sizeZ: size }), plan: checked.plan, description: text.trim(), withStory, textLang, winConditions, capitalHoldDays })
    return true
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

  const k = 'common.generateRandomMapDialog.plan'
  const starts = plan ? plan.zones.filter((z) => z.role === 'start').length : 0
  const linkCounts = plan ? (['road', 'guarded', 'portal'] as const).flatMap((kind) => { const n = plan.links.filter((l) => l.kind === kind).length; return n > 0 ? [`${n} ${t(`${k}.link.${kind}`)}`] : [] }) : []
  const supported = textWriterSupported()
  return { text, setText, ready, settingsOpen, setSettingsOpen, busy, status, error, plan, setPlan, withStory, setWithStory, textLang, setTextLang, winConditions, setWinConditions, capitalHoldDays, setCapitalHoldDays, change, setChange, sendPicture, setSendPicture, catalog, history, changes, selected, setSelected, refreshReady, runPlan, runRefine, undoRefine, toggleBiome, changeLine, applyPlan, setZone, nameOf, settingsLine, starts, linkCounts, supported }
}

export type PlanSession = ReturnType<typeof usePlanSession>

/** The left side: the description, the picture choice, what the plan says, the refine box and the story options. */
export function PlanLeft({ s, disabled, onMap }: { s: PlanSession; disabled?: boolean; onMap?: Props['onMap'] }) {
  const { t } = useTranslation()
  const k = PLAN_KEY
  const { text, setText, ready, setSettingsOpen, busy, status, error, plan, setPlan, withStory, setWithStory, textLang, setTextLang, winConditions, setWinConditions, capitalHoldDays, setCapitalHoldDays, change, setChange, sendPicture, setSendPicture, history, changes, runPlan, runRefine, undoRefine, changeLine, nameOf, settingsLine, starts, linkCounts } = s
  const row = (label: string, value: string) => (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  )
  return (
    <>
              <Label className="text-xs">{t(`${k}.title`)}</Label>
              <Textarea
                value={text}
                maxLength={MAX_PLAN_PROMPT_CHARS}
                rows={8}
                className="min-h-32 resize-y text-sm"
                placeholder={t(`${k}.placeholder`)}
                onChange={(e) => setText(e.target.value)}
                disabled={disabled || busy}
              />
              <div className="flex flex-wrap items-center gap-2">
                {ready ? (
                  <Button type="button" size="sm" className="h-8" onClick={() => void runPlan()} disabled={disabled || busy || text.trim().length < 10}>
                    {busy ? t(`${k}.planning`) : t(`${k}.plan`)}
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => setSettingsOpen(true)}>
                    {t(`${k}.setUp`)}
                  </Button>
                )}
                {ready && (
                  <Button type="button" size="icon" variant="ghost" className="h-8 w-8" title={t('story.textWriterSettingsDialog.textWriter')} aria-label={t('story.textWriterSettingsDialog.textWriter')} onClick={() => setSettingsOpen(true)}>
                    <Settings2 className="h-4 w-4" />
                  </Button>
                )}
                <span className="text-[11px] text-muted-foreground tabular-nums">{t(`${k}.characters`, { count: text.length })}</span>
                {busy && status && <span className="truncate text-[11px] text-muted-foreground">{status}</span>}
              </div>
              {onMap?.pictureUrl && (
                <label className="flex items-center gap-2 rounded border border-border p-2 text-xs">
                  <img src={onMap.pictureUrl} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
                  <Checkbox checked={sendPicture} onCheckedChange={(v) => setSendPicture(v === true)} />
                  <span>{t(`${k}.picture.send`)}</span>
                </label>
              )}
              <p className="text-[11px] text-muted-foreground">{t(`${k}.disclosure`)}{onMap?.pictureUrl && sendPicture ? ` ${t(`${k}.picture.disclosure`)}` : ''}</p>
              {error && <p className="text-xs text-destructive">{error}</p>}

              {plan && (
                <>
                  <div className="space-y-1 border-t border-border pt-2">
                    <Label className="text-xs">{t(`${k}.workspace.read`)}</Label>
                    {row(t(`${k}.workspace.row.players`), String(starts))}
                    {row(t(`${k}.workspace.row.zones`), String(plan.zones.length))}
                    {row(t(`${k}.workspace.row.mapSize`), `${plan.mapSize} (${PLAN_MAP_SIZES[plan.mapSize]}²)`)}
                    {row(t(`${k}.workspace.row.goal`), `${t(`${k}.goalKind.${plan.goal.kind}`)}: ${nameOf(plan.goal.zone)}`)}
                    {row(t(`${k}.workspace.row.links`), linkCounts.join(' · '))}
                    {plan.weeklyMonsters && row(t(`${k}.workspace.row.weekly`), t(`${k}.workspace.weeklyValue`, { count: plan.weeklyMonsters.count, from: plan.weeklyMonsters.tierMin, to: plan.weeklyMonsters.tierMax }))}
                    {plan.boss && row(t(`${k}.workspace.row.boss`), t(`${k}.workspace.bossAlone`, { name: plan.boss.name }))}
                    <div className="flex items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                      <Select value={plan.goal.kind} onValueChange={(v) => setPlan({ ...plan, goal: goalFor(plan, v as ZonePlan['goal']['kind']) })}>
                        <SelectTrigger className="h-6 flex-1 text-xs" title={t(`${k}.goalKindHint`)}><SelectValue /></SelectTrigger>
                        <SelectContent>{PLAN_GOALS.map((g) => <SelectItem key={g} value={g} disabled={g === 'hero' && !plan.boss && starts < 2}>{t(`${k}.goalKind.${g}`)}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    {settingsLine && <p className="text-[11px] text-muted-foreground">{t(`${k}.settingsApplied`, { list: settingsLine })}</p>}
                    {plan.heroes && plan.heroes.length > 0 && <p className="text-[11px] text-muted-foreground">{t(`${k}.extraHeroes`, { list: plan.heroes.map((h) => `${h.name} (${nameOf(h.zone)})`).join(', ') })}</p>}
                    {plan.items && plan.items.length > 0 && <p className="text-[11px] text-muted-foreground">{t(`${k}.items`, { list: plan.items.map((i) => `${i.name} (${i.hero})`).join(', ') })}</p>}
                    {plan.story && <p className="text-[11px] text-muted-foreground">{t(`${k}.story`, { title: plan.story.title, count: plan.story.beats.length, steps: plan.story.beats.map((b) => b.kind).join(' → ') })}</p>}
                  </div>

                  <div className="space-y-1 border-t border-border pt-2">
                    <Label className="text-xs">{t(`${k}.refine.label`)}</Label>
                    <Textarea value={change} rows={3} maxLength={2000} className="text-xs" placeholder={t(`${k}.refine.placeholder`)} onChange={(e) => setChange(e.target.value)} />
                    <div className="flex items-center gap-2">
                      <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => void runRefine()} disabled={disabled || busy || change.trim().length < 3}>
                        {busy ? t(`${k}.refine.working`) : t(`${k}.refine.button`)}
                      </Button>
                      {history.length > 0 && <Button type="button" size="sm" variant="ghost" className="h-7" onClick={undoRefine} disabled={busy}>{t(`${k}.refine.undo`)}</Button>}
                    </div>
                    {changes && <p className="text-[11px] text-muted-foreground">{changes.length === 0 ? t(`${k}.refine.nothing`) : t(`${k}.refine.changes`, { list: changes.map(changeLine).join('; ') })}</p>}
                  </div>

                  <div className="space-y-1.5 border-t border-border pt-2">
                    <Label className="text-xs">{t('common.winConditionsPanel.winConditions')}</Label>
                    {PLAN_WIN_CONDITION_IDS.map((id) => {
                      const on = winConditions.includes(id)
                      const needsTwo = id === 'capital-hold' && starts < 2
                      return (
                        <div key={id} className="space-y-1">
                          <label className="flex items-start gap-2 text-xs" title={needsTwo ? t(`${k}.capitalNeedsTwo`) : undefined}>
                            <Checkbox className="mt-0.5" checked={on && !needsTwo} disabled={disabled || needsTwo || (on && winConditions.length === 1)} onCheckedChange={(v) => setWinConditions(v === true ? [...winConditions, id] : winConditions.filter((c) => c !== id))} />
                            <span>
                              <span className="font-medium">{t(`common.winConditionsPanel.conditions.${id}.label`)}</span>
                              <span className="block text-[11px] text-muted-foreground">{t(`common.winConditionsPanel.conditions.${id}.description`)}</span>
                            </span>
                          </label>
                          {id === 'capital-hold' && on && !needsTwo && (
                            <div className="pl-6"><DurationField label={t('common.winConditionsPanel.timeToRetake')} value={capitalHoldDays} onChange={setCapitalHoldDays} disabled={disabled} /></div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  <div className="space-y-1.5 border-t border-border pt-2">
                    <label className="flex items-center gap-2 text-xs">
                      <Checkbox checked={withStory} onCheckedChange={(v) => setWithStory(v === true)} />
                      {t(`${k}.withStory`)}
                    </label>
                    <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                      <span className="shrink-0">{t(`${k}.textLanguage`)}</span>
                      <Select value={textLang} onValueChange={setTextLang}>
                        <SelectTrigger className="h-6 w-44 text-xs" title={t(`${k}.textLanguageHint`)}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="english">{t(`${k}.englishOnly`)}</SelectItem>
                          {TRANSLATABLE_LANGUAGES.map((l) => <SelectItem key={l.id} value={l.id}>{languageLabel(l.id)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </>
              )}
    </>
  )
}

/** The right side: the plan as a schematic, then the zones. */
export function PlanRight({ s }: { s: PlanSession }) {
  const { t } = useTranslation()
  const k = PLAN_KEY
  const { plan, setPlan, selected, setSelected, setZone, toggleBiome, catalog } = s
  return (
    <>
              {plan ? (
                <>
                  <Input value={plan.title} maxLength={40} className="h-8 text-base font-medium" onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
                  <PlanSchematic plan={plan} selectedId={selected} onSelect={setSelected} />
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    <span><svg width="28" height="8" className="mr-1 inline"><line x1="1" y1="4" x2="27" y2="4" stroke="#b99b52" strokeWidth="3" strokeLinecap="round" /></svg>{t(`${k}.link.road`)}</span>
                    <span><svg width="28" height="8" className="mr-1 inline"><line x1="1" y1="4" x2="27" y2="4" stroke="#b5533c" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 3" /></svg>{t(`${k}.link.guarded`)}</span>
                    <span><svg width="28" height="8" className="mr-1 inline"><line x1="1" y1="4" x2="27" y2="4" stroke="#8d6fd1" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 4" /></svg>{t(`${k}.link.portal`)}</span>
                    <span className="ml-auto">{t(`${k}.workspace.schematic`)}</span>
                  </div>
                  {plan.ignored && plan.ignored.length > 0 && (
                    <div className="rounded border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-400">{t(`${k}.ignored`, { list: plan.ignored.join('; ') })}</div>
                  )}
                  <Label className="text-xs">{t(`${k}.workspace.zones`)}</Label>
                  <div className="space-y-1">
                    {plan.zones.map((z) => (
                      <div key={z.id} id={`plan-zone-${z.id}`} className={`space-y-1 rounded p-1.5 ${selected === z.id ? 'bg-primary/10 ring-1 ring-primary' : 'bg-muted/30'}`} onClick={() => setSelected(z.id)}>
                        <div className="flex items-center gap-1.5 text-xs">
                          <Input value={z.name} maxLength={30} className="h-6 flex-1 text-xs" onChange={(e) => setZone(z.id, { name: e.target.value })} />
                          {z.role === 'start' && (
                            <Input value={z.hero ?? ''} maxLength={30} className="h-6 w-28 text-xs" placeholder={t(`${k}.hero`)} title={t(`${k}.hero`)} onChange={(e) => setZone(z.id, { hero: e.target.value })} />
                          )}
                          {z.role === 'start' && (
                            <Select value={z.faction ?? 'any'} onValueChange={(v) => setZone(z.id, { faction: v === 'any' ? undefined : (v as PlanFaction) })}>
                              <SelectTrigger className="h-6 w-28 text-xs" title={t(`${k}.faction`)}><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="any">{t(`${k}.factionAny`)}</SelectItem>
                                {(Object.keys(PLAN_FACTIONS) as PlanFaction[]).map((f) => <SelectItem key={f} value={f}>{factionDisplayName(PLAN_FACTIONS[f], catalog?.factions)}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          )}
                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{t(`${k}.role.${z.role}`)}</span>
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
                            <SelectTrigger className="ml-auto h-6 w-24 text-xs" title={t(`${k}.sizeHint`)}><SelectValue /></SelectTrigger>
                            <SelectContent>{PLAN_SIZES.map((sz) => <SelectItem key={sz} value={sz}>{t(`${k}.size.${sz}`)}</SelectItem>)}</SelectContent>
                          </Select>
                          <Select value={String(z.danger)} onValueChange={(v) => setZone(z.id, { danger: Number(v) })} disabled={z.role === 'start' && !isBossZone(plan, z)}>
                            <SelectTrigger className="h-6 w-14 text-xs" title={t(`${k}.danger`)}><SelectValue /></SelectTrigger>
                            <SelectContent>{[1, 2, 3, 4, 5].map((d) => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}</SelectContent>
                          </Select>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p className="flex h-full min-h-48 items-center justify-center rounded border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t(`${k}.workspace.empty`)}</p>
              )}
    </>
  )
}

export default function MapPlanPanel({ disabled, onUse, onMap }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [used, setUsed] = useState<string | null>(null)
  const s = usePlanSession({ onMap, onUse, onApplied: (p) => { setUsed(p.name); setOpen(false) } })
  const k = PLAN_KEY
  if (!s.supported) return <p className="text-xs text-muted-foreground">{t('common.generateRandomMapDialog.plan.needsDesktop')}</p>

  return (
    <div className="space-y-1.5">
      <Button type="button" variant="outline" size="sm" className="h-8 w-full justify-start text-sm font-normal" onClick={() => setOpen(true)} disabled={disabled}>
        {t(`${k}.open`)}
      </Button>
      {!onMap && used && <p className="text-[11px] text-muted-foreground">{t(`${k}.planSet`, { title: used })}</p>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex h-[88vh] w-[96vw] max-w-6xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b border-border px-4 py-3">
            <DialogTitle>{t(`${k}.workspace.title`)}</DialogTitle>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[minmax(300px,380px)_1fr] md:overflow-hidden">
            <div className="space-y-2 border-b border-border p-4 md:min-h-0 md:overflow-y-auto md:border-b-0 md:border-r">
              <PlanLeft s={s} disabled={disabled} onMap={onMap} />
            </div>
            <div className="space-y-2 p-4 md:min-h-0 md:overflow-y-auto">
              <PlanRight s={s} />
            </div>
          </div>

          <DialogFooter className="flex-wrap items-center gap-2 border-t border-border px-4 py-3 sm:justify-between">
            <span className="text-[11px] text-muted-foreground">{onMap ? t(`${k}.picture.useHint`) : t(`${k}.useHint`)}</span>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => setOpen(false)}>{t(`${k}.workspace.close`)}</Button>
              <Button type="button" size="sm" className="h-8" onClick={() => void s.applyPlan()} disabled={disabled || !s.plan || s.busy}>{onMap ? t(`${k}.picture.use`) : t(`${k}.use`)}</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <TextWriterSettingsDialog open={s.settingsOpen} onOpenChange={s.setSettingsOpen} onChanged={() => void s.refreshReady()} />
    </div>
  )
}
