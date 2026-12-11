// ─── The AI plan as two screens: Brief and Review (issue #332) ──────────────────────────────────────────────────────
// Brief is the description (and the picture, on a painted map); Review is the plan the text service made, as a schematic and a list of
// zones the player can adjust. Layout and look follow the Figma mockups; colours are the theme's tokens, so a user's theme still applies.
// Two hosts: the random map / Generate on map dialog (`dialog`: top bar, Close and Use at the bottom) and the AI Map Setup view
// (no `dialog`: its own header and Create button surround this).

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { type AppIcon, AlertTriangle, ArrowRight, ChevronDown, ChevronRight, ChevronUp, Flag, Gem, Info, LayoutGrid, Loader2, Map as MapIcon, MapPin, Maximize2, Milestone, Mountain, PenLine, RefreshCw, Settings2, Swords, Undo2, Users } from '@/components/ui/icons'
import DurationField from '@/components/common/DurationField'
import PlanSchematic from '@/components/common/PlanSchematic'
import type { PlanSession } from '@/components/common/MapPlanPanel'
import { factionDisplayName } from '@/lib/factions'
import { TRANSLATABLE_LANGUAGES, languageLabel } from '@/lib/languages'
import { biomeName } from '@/lib/map-grid/terrain-names'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { MAX_PLAN_PROMPT_CHARS } from '@/lib/text-writer'
import { cn } from '@/lib/utils'
import { goalFor, isBossZone, PLAN_AMOUNTS, PLAN_BIOMES, PLAN_FACTIONS, PLAN_GOALS, PLAN_MAP_SIZES, PLAN_SIZES, type PlanFaction, type PlanRole, type ZonePlan } from '@/lib/rmg/zone-plan'

const P = 'common.generateRandomMapDialog.plan'
const F = `${P}.flow`
const EYEBROW = 'AI MAP SETUP'

type Icon = AppIcon

interface Props {
  s: PlanSession
  disabled?: boolean
  /** On a painted map: the picture behind it, which can go to the service with the description. */
  onMap?: { pictureUrl: string | null }
  /** The dialog host: breadcrumb text, Close, and what the primary button of the review says. Absent in the AI Map Setup view. */
  dialog?: { crumb: string; onClose: () => void; useLabel: string }
}

const CARD = 'rounded-2xl border border-border bg-card p-5'
const H1 = 'text-4xl font-bold tracking-tight text-foreground'
const H2 = 'text-2xl font-bold tracking-tight text-foreground'

/** One of the three steps in the top right. Generate is only a label: it happens when the plan is used. */
function Steps({ s }: { s: PlanSession }) {
  const { t } = useTranslation()
  const pill = (on: boolean) => cn('inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm transition-colors', on ? 'bg-accent font-semibold text-accent-foreground' : 'text-muted-foreground')
  const sep = <ChevronRight aria-hidden className="h-3.5 w-3.5 text-muted-foreground/60" />
  return (
    <nav className="flex items-center gap-1.5" aria-label={t(`${F}.stepsLabel`)}>
      <button type="button" className={pill(s.step === 'brief')} aria-current={s.step === 'brief' ? 'step' : undefined} onClick={() => s.setStep('brief')}>1 {t(`${F}.steps.brief`)}</button>
      {sep}
      <button type="button" className={cn(pill(s.step === 'review'), !s.plan && 'pointer-events-none opacity-50')} aria-current={s.step === 'review' ? 'step' : undefined} disabled={!s.plan} onClick={() => s.setStep('review')}>2 {t(`${F}.steps.review`)}</button>
      {sep}
      <span className={pill(false)}>3 {t(`${F}.steps.generate`)}</span>
    </nav>
  )
}

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold tracking-[0.14em] text-primary">{EYEBROW}</p>
        <h1 className={H1}>{title}</h1>
      </div>
      {children}
    </div>
  )
}

// ─── Brief ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const INCLUDE: { id: 'players' | 'terrain' | 'landmarks' | 'win'; icon: Icon }[] = [
  { id: 'players', icon: Users },
  { id: 'terrain', icon: Mountain },
  { id: 'landmarks', icon: MapPin },
  { id: 'win', icon: Flag },
]

function winLine(s: PlanSession, plan: ZonePlan, t: TFunction): string {
  return `${t(`${P}.goalKind.${plan.goal.kind}`)}${plan.goal.kind === 'enemies' ? '' : `: ${s.nameOf(plan.goal.zone)}`}`
}

function Brief({ s, disabled, onMap }: Pick<Props, 's' | 'disabled' | 'onMap'>) {
  const { t } = useTranslation()
  const { text, setText, plan, busy, error, planText, sendPicture, setSendPicture } = s
  const editing = plan !== null
  // A card adds its example sentence on a line of its own, for the player to edit; it is added only once.
  const addPhrase = (phrase: string) => { if (!text.includes(phrase)) setText(text.trim() ? `${text.trimEnd()}\n${phrase}` : phrase) }
  return (
    <div className="space-y-6">
      <Heading title={t(`${P}.workspace.title`)} />
      <p className="-mt-3 text-base text-muted-foreground">{t(editing ? `${F}.briefIntroEdit` : `${F}.briefIntro`)}</p>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <section className={cn(CARD, 'flex flex-col gap-3')}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className={H2}>{t(`${F}.briefCard`)}</h2>
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{t(`${F}.optional`)}</span>
            {editing && (
              <span className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">
                <RefreshCw className="h-3.5 w-3.5" />{t(`${F}.editing`)}
              </span>
            )}
          </div>
          <Label htmlFor="plan-brief" className="text-sm font-semibold">{t(`${F}.description`)}</Label>
          <Textarea
            id="plan-brief"
            value={text}
            maxLength={MAX_PLAN_PROMPT_CHARS}
            rows={12}
            className="min-h-64 resize-y rounded-xl border-primary/60 bg-card text-base leading-relaxed"
            placeholder={t(`${P}.placeholder`)}
            onChange={(e) => setText(e.target.value)}
            disabled={disabled || busy}
          />
          <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
            <span>{editing && text === planText ? t(`${F}.usedForPlan`) : ''}</span>
            <span className="tabular-nums">{t(`${P}.characters`, { count: text.length })}</span>
          </div>
          {onMap?.pictureUrl && (
            <label className="flex items-center gap-3 rounded-xl border border-border p-2.5 text-sm">
              <img src={onMap.pictureUrl} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" />
              <Checkbox checked={sendPicture} onCheckedChange={(v) => setSendPicture(v === true)} />
              <span>{t(`${P}.picture.send`)}</span>
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/50 px-4 py-3">
            <span className="inline-flex items-center gap-2 text-sm font-medium"><Info className="h-4 w-4 text-muted-foreground" />{t(`${F}.textService`)}</span>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 bg-card" onClick={() => s.setSettingsOpen(true)}>
              <Settings2 className="h-4 w-4" />{t(`${F}.textServiceSettings`)}
            </Button>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </section>

        <section className={cn(CARD, 'flex flex-col gap-3 self-start')}>
          <div>
            <h2 className={H2}>{t(`${F}.includeTitle`)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t(`${F}.includeIntro`)}</p>
          </div>
          {INCLUDE.map(({ id, icon: IconC }) => (
            <button
              key={id}
              type="button"
              disabled={disabled || busy}
              onClick={() => addPhrase(t(`${F}.include.${id}.phrase`))}
              title={t(`${F}.include.${id}.phrase`)}
              className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:bg-accent/50 disabled:opacity-50"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary"><IconC className="h-5 w-5" /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{t(`${F}.include.${id}.title`)}</span>
                <span className="block text-sm text-muted-foreground">{t(`${F}.include.${id}.hint`)}</span>
              </span>
            </button>
          ))}
          {plan && (
            <div className="rounded-xl border border-primary/20 bg-accent/60 p-3.5 text-sm">
              <p className="inline-flex items-center gap-2 font-semibold text-primary"><MapIcon className="h-4 w-4" />{t(`${F}.currentPlan`, { title: plan.title })}</p>
              <p className="mt-1.5">{[t(`${F}.chip.players`, { count: s.starts }), t(`${F}.chip.zones`, { count: plan.zones.length }), winLine(s, plan, t)].join(' · ')}</p>
              <p className="mt-1.5 text-muted-foreground">{t(`${F}.currentPlanNote`)}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

// ─── Review ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const ROLE_TILE: Record<PlanRole, { icon: Icon | null; className: string }> = {
  start: { icon: null, className: 'bg-secondary text-secondary-foreground' },
  treasure: { icon: Gem, className: 'bg-accent text-accent-foreground' },
  neutral: { icon: Milestone, className: 'bg-muted text-muted-foreground' },
  goal: { icon: Flag, className: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
}

function Chip({ icon: IconC, title, children }: { icon: Icon; title?: string; children: ReactNode }) {
  return <span title={title} className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium"><IconC className="h-4 w-4 text-muted-foreground" />{children}</span>
}

function Review({ s, disabled }: Pick<Props, 's' | 'disabled'>) {
  const { t } = useTranslation()
  const { plan, setPlan, selected, setSelected, setZone, toggleBiome, catalog, starts, busy, history, changes, change, setChange, text } = s
  if (!plan) return null
  const startIndex = (id: string) => plan.zones.filter((z) => z.role === 'start').findIndex((z) => z.id === id)
  const terrain = (z: ZonePlan['zones'][number]) => z.biomes.map((b) => biomeName((PLAN_BIOMES.indexOf(b) + 1) as BiomeId)).join(', ')
  const zoneSub = (z: ZonePlan['zones'][number]) =>
    z.role === 'start'
      ? [t(`${F}.playerStart`, { n: startIndex(z.id) + 1 }), z.faction ? factionDisplayName(PLAN_FACTIONS[z.faction], catalog?.factions) : null, terrain(z)].filter(Boolean).join(' · ')
      : `${t(`${F}.roleLong.${z.role}`)} · ${terrain(z)}`
  const size = PLAN_MAP_SIZES[plan.mapSize]
  const wishes = s.settingsList.length
  const chips: ReactNode[] = [
    <Chip key="players" icon={Users}>{t(`${F}.chip.players`, { count: starts })}</Chip>,
    <Chip key="zones" icon={LayoutGrid}>{t(`${F}.chip.zones`, { count: plan.zones.length })}</Chip>,
    <Chip key="size" icon={Maximize2}>{plan.mapSize} · {size} × {size}</Chip>,
    <Chip key="win" icon={Flag}>{winLine(s, plan, t)}</Chip>,
    <Chip key="chars" icon={PenLine}>{t(`${P}.characters`, { count: text.length })}</Chip>,
    s.linkCounts.length > 0 && <Chip key="links" icon={MapPin} title={t(`${P}.workspace.row.links`)}>{s.linkCounts.join(' · ')}</Chip>,
    plan.weeklyMonsters && <Chip key="weekly" icon={Swords} title={t(`${P}.workspace.row.weekly`)}>{t(`${P}.workspace.weeklyValue`, { count: plan.weeklyMonsters.count, from: plan.weeklyMonsters.tierMin, to: plan.weeklyMonsters.tierMax })}</Chip>,
    plan.boss && <Chip key="boss" icon={Swords} title={t(`${P}.workspace.row.boss`)}>{t(`${P}.workspace.bossAlone`, { name: plan.boss.name })}</Chip>,
    plan.heroes && plan.heroes.length > 0 && <Chip key="heroes" icon={Users} title={t(`${P}.extraHeroes`, { list: plan.heroes.map((h) => `${h.name} (${s.nameOf(h.zone)})`).join(', ') })}>{t(`${F}.chip.heroes`, { count: plan.heroes.length })}</Chip>,
    plan.items && plan.items.length > 0 && <Chip key="items" icon={Gem} title={t(`${P}.items`, { list: plan.items.map((i) => `${i.name} (${i.hero})`).join(', ') })}>{t(`${F}.chip.items`, { count: plan.items.length })}</Chip>,
    wishes > 0 && <Chip key="wishes" icon={Settings2} title={t(`${P}.settingsApplied`, { list: s.settingsList.join('; ') })}>{t(`${F}.chip.wishes`, { count: wishes })}</Chip>,
    plan.story && <Chip key="story" icon={MapIcon} title={t(`${P}.story`, { title: plan.story.title, count: plan.story.beats.length, steps: plan.story.beats.map((b) => b.kind).join(' → ') })}>{t(`${F}.chip.story`, { title: plan.story.title })}</Chip>,
  ].filter(Boolean) as ReactNode[]

  const legend = (stroke: string, dash: string | undefined, label: string) => (
    <span className="inline-flex items-center gap-1.5"><svg width="30" height="8" aria-hidden><line x1="1" y1="4" x2="29" y2="4" stroke={stroke} strokeWidth="3" strokeLinecap="round" strokeDasharray={dash} /></svg>{label}</span>
  )
  const labelled = (label: string, node: ReactNode) => <div className="space-y-1"><Label className="text-xs font-medium text-muted-foreground">{label}</Label>{node}</div>
  const selectCls = 'h-8 w-full bg-card text-sm'

  return (
    <div className="space-y-6">
      <Heading title={t(`${F}.reviewTitle`)}>
        <Button type="button" variant="outline" className="h-10 gap-2 bg-card px-4 text-sm font-semibold" onClick={() => s.setStep('brief')}>
          <PenLine className="h-4 w-4" />{t(`${F}.editBrief`)}
        </Button>
      </Heading>
      <div className="-mt-2 inline-flex max-w-full flex-wrap items-center gap-x-5 gap-y-2 rounded-xl bg-accent px-4 py-3">{chips}</div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.68fr)_minmax(0,1fr)]">
        <section className={cn(CARD, 'flex flex-col gap-3 self-start')}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <Input value={plan.title} maxLength={40} aria-label={t(`${F}.mapName`)} className={cn(H2, 'h-auto border-transparent bg-transparent px-0 py-0 shadow-none hover:border-border focus-visible:px-2 md:text-2xl')} onChange={(e) => setPlan({ ...plan, title: e.target.value })} />
              <p className="text-sm text-muted-foreground">{t(`${F}.interpreted`)}</p>
            </div>
            <span className="shrink-0 rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground">{t(`${F}.schematicTag`)}</span>
          </div>
          <PlanSchematic plan={plan} selectedId={selected} onSelect={setSelected} />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {legend('#9a7b3a', undefined, t(`${P}.link.road`))}
            {legend('#b5533c', '5 3', t(`${P}.link.guarded`))}
            {legend('#7a5bc4', '1 4', t(`${P}.link.portal`))}
            <span className="ml-auto">{t(`${F}.notTerrain`)}</span>
          </div>

          <div className="space-y-2 border-t border-border pt-3">
            <Label className="text-sm font-semibold">{t(`${P}.refine.label`)}</Label>
            <Textarea value={change} rows={2} maxLength={2000} className="rounded-xl bg-card text-sm" placeholder={t(`${P}.refine.placeholder`)} onChange={(e) => setChange(e.target.value)} disabled={disabled || busy} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="h-8 bg-card" onClick={() => void s.runRefine()} disabled={disabled || busy || change.trim().length < 3}>
                {busy ? t(`${P}.refine.working`) : t(`${P}.refine.button`)}
              </Button>
              {history.length > 0 && <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5" onClick={s.undoRefine} disabled={busy}><Undo2 className="h-4 w-4" />{t(`${P}.refine.undo`)}</Button>}
              {changes && <span className="text-xs text-muted-foreground">{changes.length === 0 ? t(`${P}.refine.nothing`) : t(`${P}.refine.changes`, { list: changes.map(s.changeLine).join('; ') })}</span>}
            </div>
          </div>
        </section>

        <section className={cn(CARD, 'flex flex-col gap-3 self-start')}>
          <div>
            <h2 className={H2}>{t(`${P}.workspace.zones`)}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t(`${F}.zonesIntro`)}</p>
          </div>
          <div className="space-y-2">
            {plan.zones.map((z) => {
              const open = selected === z.id
              const tile = ROLE_TILE[z.role]
              return (
                <div key={z.id} id={`plan-zone-${z.id}`} className={cn('rounded-xl border', open ? 'border-primary bg-primary/5' : 'border-border bg-card')}>
                  <button type="button" aria-expanded={open} className="flex w-full items-center gap-3 p-2.5 text-left" onClick={() => setSelected(open ? null : z.id)}>
                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold', tile.className)}>
                      {tile.icon ? <tile.icon className="h-5 w-5" /> : startIndex(z.id) + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{z.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{zoneSub(z)}</span>
                    </span>
                    {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                  </button>
                  {open && (
                    <div className="space-y-3 px-3 pb-3">
                      {labelled(t(`${F}.zoneName`), <Input value={z.name} maxLength={30} className="h-8 bg-card text-sm" onChange={(e) => setZone(z.id, { name: e.target.value })} />)}
                      <div className="grid grid-cols-3 gap-2">
                        {z.role === 'start' ? (
                          <>
                            {labelled(t(`${P}.faction`), (
                              <Select value={z.faction ?? 'any'} onValueChange={(v) => setZone(z.id, { faction: v === 'any' ? undefined : (v as PlanFaction) })}>
                                <SelectTrigger className={selectCls}><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="any">{t(`${P}.factionAny`)}</SelectItem>
                                  {(Object.keys(PLAN_FACTIONS) as PlanFaction[]).map((f) => <SelectItem key={f} value={f}>{factionDisplayName(PLAN_FACTIONS[f], catalog?.factions)}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            ))}
                            {labelled(t(`${P}.hero`), <Input value={z.hero ?? ''} maxLength={30} className="h-8 bg-card text-sm" onChange={(e) => setZone(z.id, { hero: e.target.value })} />)}
                          </>
                        ) : (
                          (['richness', 'resources'] as const).map((f) => (
                            <div key={f}>
                              {labelled(t(`${F}.${f}`), (
                                <Select value={z[f] ?? 'normal'} onValueChange={(v) => setZone(z.id, { [f]: v === 'normal' ? undefined : (v as 'few' | 'many') })}>
                                  <SelectTrigger className={selectCls} title={t(`${P}.${f}Hint`)}><SelectValue /></SelectTrigger>
                                  <SelectContent>{PLAN_AMOUNTS.map((a) => <SelectItem key={a} value={a}>{t(`${P}.level.${a}`)}</SelectItem>)}</SelectContent>
                                </Select>
                              ))}
                            </div>
                          ))
                        )}
                        {labelled(t(`${P}.sizeHint`), (
                          <Select value={z.size} onValueChange={(v) => setZone(z.id, { size: v as ZonePlan['zones'][number]['size'] })}>
                            <SelectTrigger className={selectCls}><SelectValue /></SelectTrigger>
                            <SelectContent>{PLAN_SIZES.map((sz) => <SelectItem key={sz} value={sz}>{t(`${P}.size.${sz}`)}</SelectItem>)}</SelectContent>
                          </Select>
                        ))}
                      </div>
                      {(z.role !== 'start' || isBossZone(plan, z)) && <div className="grid grid-cols-3 gap-2">
                        {labelled(t(`${P}.danger`), (
                          <Select value={String(z.danger)} onValueChange={(v) => setZone(z.id, { danger: Number(v) })}>
                            <SelectTrigger className={selectCls}><SelectValue /></SelectTrigger>
                            <SelectContent>{[1, 2, 3, 4, 5].map((d) => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}</SelectContent>
                          </Select>
                        ))}
                      </div>}
                      <div className="space-y-1">
                        <Label className="text-xs font-medium text-muted-foreground">{t(`${F}.terrain`)}</Label>
                        <div className="flex flex-wrap gap-1.5">
                          {PLAN_BIOMES.map((b, i) => (
                            <button key={b} type="button" aria-pressed={z.biomes.includes(b)} onClick={() => toggleBiome(z.id, b)} className={cn('rounded-md border px-2 py-1 text-xs', z.biomes.includes(b) ? 'border-primary bg-accent font-medium text-accent-foreground' : 'border-border bg-card text-muted-foreground hover:bg-accent/50')}>
                              {biomeName((i + 1) as BiomeId)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="space-y-2 rounded-xl border border-border p-3">
            <p className="text-sm font-semibold">{t(`${F}.winTitle`)}</p>
            <Select value={plan.goal.kind} onValueChange={(v) => setPlan({ ...plan, goal: goalFor(plan, v as ZonePlan['goal']['kind']) })}>
              <SelectTrigger className={selectCls} title={t(`${P}.goalKindHint`)}><SelectValue /></SelectTrigger>
              <SelectContent>{PLAN_GOALS.map((g) => <SelectItem key={g} value={g} disabled={(g === 'hero' && !plan.boss && starts < 2) || (g === 'enemies' && starts < 2)}>{t(`${P}.goalKind.${g}`)}</SelectItem>)}</SelectContent>
            </Select>
            {plan.goal.kind !== 'enemies' && <p className="text-xs text-muted-foreground">{t(`${F}.goalZone`, { name: s.nameOf(plan.goal.zone) })}</p>}
            {plan.goal.kind === 'capture' && <DurationField label={t('common.winConditionsPanel.timeToHold')} value={s.holdDays} onChange={s.setHoldDays} disabled={disabled} />}
            {plan.goal.kind === 'capture' && s.holdDays > 0 && <p className="text-xs text-muted-foreground">{t(`${P}.holdHint`, { days: s.holdDays })}</p>}
          </div>

          <div className="space-y-2 px-1">
            <label className="flex items-center gap-2.5 text-sm font-medium">
              <Checkbox checked={s.withStory} onCheckedChange={(v) => s.setWithStory(v === true)} />
              {t(`${P}.withStory`)}
            </label>
            <div className="flex items-center gap-2 pl-6 text-xs text-muted-foreground">
              <span className="shrink-0">{t(`${P}.textLanguage`)}</span>
              <Select value={s.textLang} onValueChange={s.setTextLang}>
                <SelectTrigger className="h-7 w-44 bg-card text-xs" title={t(`${P}.textLanguageHint`)}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="english">{t(`${P}.englishOnly`)}</SelectItem>
                  {TRANSLATABLE_LANGUAGES.map((l) => <SelectItem key={l.id} value={l.id}>{languageLabel(l.id)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
      </div>

      {plan.ignored && plan.ignored.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-800 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{t(`${P}.ignored`, { list: plan.ignored.join('; ') })}</span>
          <button type="button" className="shrink-0 font-semibold underline-offset-2 hover:underline" onClick={() => s.setStep('brief')}>{t(`${F}.editBrief`)}</button>
        </div>
      )}
    </div>
  )
}

// ─── The flow ───────────────────────────────────────────────────────────────────────────────────────────────────────

export default function PlanFlow({ s, disabled, onMap, dialog }: Props) {
  const { t } = useTranslation()
  const brief = s.step === 'brief' || !s.plan
  const tooShort = s.text.trim().length < 10

  // Not ready (no key or no consent): the primary button opens the text service settings instead of planning.
  const planButton = s.ready ? (
    <Button type="button" className="h-10 gap-2 px-5 text-sm font-semibold" onClick={() => void s.runPlan()} disabled={disabled || s.busy || tooShort}>
      {s.busy ? <><Loader2 className="h-4 w-4 animate-spin" />{t(`${P}.planning`)}</> : <>{t(s.plan ? `${F}.update` : `${P}.plan`)}<ArrowRight className="h-4 w-4" /></>}
    </Button>
  ) : (
    <Button type="button" className="h-10 px-5 text-sm font-semibold" onClick={() => s.setSettingsOpen(true)}>{t(`${P}.setUp`)}</Button>
  )

  const footer = brief ? (
    <>
      {s.plan && <Button type="button" variant="outline" className="h-10 bg-card px-5 text-sm font-semibold" onClick={() => s.setStep('review')} disabled={s.busy}>{t(`${F}.backToReview`)}</Button>}
      {planButton}
    </>
  ) : dialog ? (
    <>
      <Button type="button" variant="outline" className="h-10 bg-card px-5 text-sm font-semibold" onClick={dialog.onClose}>{t(`${P}.workspace.close`)}</Button>
      <Button type="button" className="h-10 gap-2 px-5 text-sm font-semibold" onClick={() => void s.applyPlan()} disabled={disabled || s.busy}>{dialog.useLabel}<ArrowRight className="h-4 w-4" /></Button>
    </>
  ) : null

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col bg-background', !dialog && 'rounded-lg')}>
      {dialog && (
        <div className="flex items-center justify-between gap-4 border-b border-border bg-card py-3 pl-6 pr-14">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><MapIcon className="h-5 w-5" /></span>
            <span className="text-base font-semibold">{t(`${F}.app`)}</span>
            <span className="text-muted-foreground">/</span>
            <span className="text-base text-muted-foreground">{dialog.crumb}</span>
          </div>
          <Steps s={s} />
        </div>
      )}
      {!dialog && <div className="flex justify-end pb-2"><Steps s={s} /></div>}

      <div className={cn('min-h-0 flex-1 overflow-y-auto', dialog ? 'px-8 py-6' : 'py-2')}>
        {brief ? <Brief s={s} disabled={disabled} onMap={onMap} /> : <Review s={s} disabled={disabled} />}
      </div>

      {(footer || s.busy || (!brief && s.error)) && (
        <div className={cn('flex flex-wrap items-center justify-between gap-3 border-t border-border', dialog ? 'bg-card px-8 py-4' : 'pt-3')}>
          <span className="min-w-0 truncate text-sm text-muted-foreground">
            {!brief && s.error ? <span className="text-destructive">{s.error}</span> : s.busy && s.status ? s.status : ''}
          </span>
          <div className="flex items-center gap-2">{footer}</div>
        </div>
      )}
    </div>
  )
}
