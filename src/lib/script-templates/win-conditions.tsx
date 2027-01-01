// ─── Script Templates: custom win conditions ─────────────────────────────────────────────────────────────────────
// Why these exist: tested in the game (2026-12-30), a map with ONE player cannot be won by any built-in win condition (City Hold counts its days
// below zero, the arena duel never starts, the others name an opponent). The only way to win there is a quest whose action is `GameVictory`.
// Each template makes one hidden quest (sharing "Clone": every player has their own copy of the quest and its counters, and `GameVictory` acts on
// the player whose copy fires). The hold-a-city quest follows a hand-made quest that won a one-player map in the game: capture the city, count a
// counter up on every turn start with a repeating trigger, win at N. (Without `repeat: true` the counter stopped at 1; see validate.ts.)
//
// Tested in the game: the capture, repeating StartTurn counter and `Counter` -> `GameVictory` chain of Hold a city, on one and two players.
// Not tested in the game: the loss reset (ObjectLose), the other five templates, and `GameVictory` on a Clone quest with more than one human.

import { Fragment } from 'react'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Trash2 } from '@/components/ui/icons'
import MapEntityPickField from '@/components/common/MapEntityPickField'
import type { Action, Counter, Quest } from '@/types/scenario'
import type { DialogFlow } from '@/types/dialog'
import type { MapContext } from '@/types/map-context'
import type { ScriptTemplateDef, ScriptTemplateFieldsProps, ScriptTemplateInput } from '@/types/script-template'
import { useScenarioStore, uniqueSid } from '@/store/useScenarioStore'
import { mapNameSnakeCase } from '@/lib/zip-export'
import { BASIC_RESOURCE_IDS } from '@/lib/resources'
import { resourceName } from '@/lib/game-labels'
import i18n from '@/lib/i18n'
import { EnumSelect, Field, field, setField } from './seers-hut'
import { questOf, sub, victory, counterOf, surviveQuest, captureAllQuest, visitQuest, defeatSquadsQuest, gatherQuest } from './win-quests'

export const WIN_CATEGORY = 'Win conditions'
const t = (key: string, opts?: Record<string, unknown>): string => i18n.t(`tree.scriptTemplateForms.win.${key}` as 'tree.scriptTemplateForms.win.days', opts)

const prefixOf = (): string => `${mapNameSnakeCase(useScenarioStore.getState().mapName)}_`
const nonBlank = (values: string[] | undefined): string[] => (values ?? []).map((v) => v.trim()).filter((v) => v !== '')
const numberOf = (input: ScriptTemplateInput, id: string, fallback: number): number => {
  const raw = field(input, id) || String(input.params[id] ?? '')
  const n = Number(raw)
  return raw.trim() !== '' && Number.isFinite(n) ? n : fallback
}

interface Built {
  quest: Quest
  counters?: Counter[]
  dialogFlows?: DialogFlow[]
  localizationTokens?: Record<string, string>
  entityNames?: { entityType: 0 | 2; id: number; sid: string }[]
}

// ─── Hold a city ────────────────────────────────────────────────────────────────────────────────────────────────

function buildHoldCity(input: ScriptTemplateInput, existing: { quests: string[]; counters: string[] }): Built {
  const city = field(input, 'city').trim()
  const days = Math.max(1, Math.round(numberOf(input, 'days', 3)))
  const announce = field(input, 'announce') !== 'off'
  const prefix = prefixOf()
  let counter = ''
  const quest = questOf(`${prefix}win_hold_city`, existing.quests, (q) => {
    counter = existing.counters.includes(`${q}_days`) ? uniqueSid(`${q}_days`, existing.counters) : `${q}_days`
    const captureActions: Action[] = [
      { a: 'CounterSet', p: [counter, '0'] },
      { a: 'SubQuestActivate', p: [q, `${q}_count`] },
    ]
    if (announce) captureActions.push({ a: 'Dialog', p: [`${q}_captured`] })
    return [
      // Repeating: if the city is lost and taken again, the count starts over.
      sub(`${q}_capture`, true, [{ conditionsLogic: 'And', repeat: true, conditions: [{ c: 'ObjectCaptureEntity', p: [city], counter: 1 }], actions: captureActions }]),
      sub(`${q}_count`, false, [{ conditionsLogic: 'And', repeat: true, conditions: [{ c: 'StartTurn', p: [], counter: 1 }], actions: [{ a: 'CounterPlus', p: [counter, '1'] }] }]),
      sub(`${q}_lost`, true, [{
        conditionsLogic: 'And', repeat: true, conditions: [{ c: 'ObjectLose', p: [city], counter: 1 }],
        actions: [{ a: 'CounterSet', p: [counter, '0'] }, { a: 'SubQuestDeactivate', p: [q, `${q}_count`] }],
      }]),
      sub(`${q}_win`, true, [victory([{ c: 'Counter', p: [counter, '>=', String(days)], counter: 1 }])]),
    ]
  })
  const counters = [counterOf(counter)]
  const built: Built = { quest, counters }
  if (announce) {
    const textSid = `${quest.sid}_captured_text`
    built.dialogFlows = [{ id: `${quest.sid}_captured`, slides: [{ id: 'start', text: textSid, end: true }] }]
    built.localizationTokens = { [textSid]: t('capturedText', { days }) }
  }
  return built
}

// ─── The other conditions ───────────────────────────────────────────────────────────────────────────────────────

const buildSurvive = (input: ScriptTemplateInput, existing: { quests: string[] }): Built => surviveQuest(prefixOf(), Math.max(1, Math.round(numberOf(input, 'days', 30))), existing)
const buildCaptureAll = (input: ScriptTemplateInput, existing: { quests: string[] }): Built => captureAllQuest(prefixOf(), nonBlank(input.slots.objects), existing)
const buildVisit = (input: ScriptTemplateInput, existing: { quests: string[] }): Built => visitQuest(prefixOf(), field(input, 'object').trim(), existing)
const buildDefeatSquads = (input: ScriptTemplateInput, existing: { quests: string[] }): Built => defeatSquadsQuest(prefixOf(), nonBlank(input.slots.squads), existing)
const buildGather = (input: ScriptTemplateInput, existing: { quests: string[] }): Built =>
  gatherQuest(prefixOf(), field(input, 'resource') || 'gold', Math.max(1, Math.round(numberOf(input, 'amount', 50000))), existing)

// ─── Fields ──────────────────────────────────────────────────────────────────────────────────────────────────────

function PickOne({ props, id, label, hint }: { props: ScriptTemplateFieldsProps; id: string; label: string; hint?: string }) {
  const { input, setInput, requestMapPick } = props
  return (
    <Field label={label}>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <MapEntityPickField value={field(input, id)} onChange={(v) => setField(setInput, id, v)} placeholder={t('searchPlaced')} label={label} requestMapPick={requestMapPick} />
    </Field>
  )
}

function PickMany({ props, slot, label, hint, addLabel }: { props: ScriptTemplateFieldsProps; slot: string; label: string; hint?: string; addLabel: string }) {
  const { input, setInput, requestMapPick } = props
  const values = input.slots[slot]?.length ? input.slots[slot] : ['']
  const set = (next: string[]) => setInput((s) => ({ ...s, slots: { ...s.slots, [slot]: next } }))
  return (
    <Field label={label}>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="space-y-2">
        {values.map((value, i) => (
          <div key={i} className="flex gap-2">
            <div className="min-w-0 flex-1">
              <MapEntityPickField value={value} onChange={(v) => set(values.map((x, j) => (j === i ? v : x)))} placeholder={t('searchPlaced')} label={label} requestMapPick={requestMapPick} />
            </div>
            {values.length > 1 && (
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => set(values.filter((_, j) => j !== i))}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ))}
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => set([...values, ''])}>{addLabel}</button>
      </div>
    </Field>
  )
}

function NumberField({ props, id, label, hint, fallback }: { props: ScriptTemplateFieldsProps; id: string; label: string; hint?: string; fallback: number }) {
  const { input, setInput } = props
  return (
    <Field label={label}>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <Input type="number" min={1} className="w-32" value={field(input, id) || String(fallback)} onChange={(e) => setField(setInput, id, e.target.value)} />
    </Field>
  )
}

function Note({ children }: { children: string }) {
  return <p className="rounded-lg border border-border bg-accent px-3.5 py-3 text-xs leading-[17px] text-primary">{children}</p>
}

// ─── Definitions ─────────────────────────────────────────────────────────────────────────────────────────────────

type Existing = { quests: string[]; counters: string[]; dialogs: string[] }

// The start dialog every win template can add: a hidden day-1 trigger inside the win quest shows it. The text is English on purpose (text written
// into the map stays English). Untested in the game: that a Dialog action on StartTurn shows on day 1 for a Clone quest.
const introOn = (input: ScriptTemplateInput): boolean => field(input, 'intro') !== 'off'
/** What the map calls an entity: its display name when it has one, else its sid. */
const nameOf = (sid: string, mapContext: MapContext | null): string => mapContext?.placedObjects.find((p) => p.entitySid === sid)?.displayName || sid
const introTextOf = (input: ScriptTemplateInput, fallback: string): string => field(input, 'introText').trim() || fallback

function addIntro(built: Built, text: string, existing: Existing): Built {
  const q = built.quest.sid
  const dialogId = existing.dialogs.includes(`${q}_intro`) ? uniqueSid(`${q}_intro`, existing.dialogs) : `${q}_intro`
  const textSid = `${dialogId}_text`
  built.quest.subQuests = [
    ...(built.quest.subQuests ?? []),
    sub(`${q}_intro`, true, [{ conditionsLogic: 'And', repeat: false, conditions: [{ c: 'StartTurn', p: [], counter: 1 }], actions: [{ a: 'Dialog', p: [dialogId] }] }]),
  ]
  built.dialogFlows = [...(built.dialogFlows ?? []), { id: dialogId, slides: [{ id: 'start', text: textSid, end: true }] }]
  built.localizationTokens = { ...(built.localizationTokens ?? {}), [textSid]: text }
  return built
}

function IntroFields({ props, fallback }: { props: ScriptTemplateFieldsProps; fallback: string }) {
  const { input, setInput } = props
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-3">
        <Switch id="win-intro" checked={introOn(input)} onCheckedChange={(on) => setField(setInput, 'intro', on ? 'on' : 'off')} />
        <div className="space-y-0.5">
          <Label htmlFor="win-intro">{t('intro.label')}</Label>
          <p className="text-xs text-muted-foreground">{t('intro.hint')}</p>
        </div>
      </div>
      {introOn(input) && <Textarea rows={3} value={field(input, 'introText') || fallback} onChange={(e) => setField(setInput, 'introText', e.target.value)} />}
    </div>
  )
}

function winTemplate(def: {
  id: string
  name: string
  description: string
  tags?: ScriptTemplateDef['tags']
  fields: (props: ScriptTemplateFieldsProps) => React.ReactNode
  /** The default start-dialog text (English). */
  intro: (input: ScriptTemplateInput, mapContext: MapContext | null) => string
  errors: (input: ScriptTemplateInput, mapContext: MapContext | null) => string[]
  build: (input: ScriptTemplateInput, existing: Existing, mapContext: MapContext | null) => Built
}): ScriptTemplateDef {
  return {
    id: def.id,
    name: def.name,
    description: def.description,
    category: WIN_CATEGORY,
    tags: def.tags ?? ['writesText'],
    slots: [],
    renderFields: (props) => (
      <Fragment>
        {def.fields(props)}
        <IntroFields props={props} fallback={def.intro(props.input, props.mapContext)} />
        <Note>{t('note')}</Note>
      </Fragment>
    ),
    validate: (input, mapContext) => def.errors(input, mapContext),
    generate: (input, mapContext, existing) => {
      const built = def.build(input, existing, mapContext)
      return introOn(input) ? addIntro(built, introTextOf(input, def.intro(input, mapContext)), existing) : built
    },
  }
}

const needsPositive = (input: ScriptTemplateInput, id: string, fallback: number): string[] => (numberOf(input, id, fallback) >= 1 ? [] : [t('errors.positive')])

export const holdCityWin = winTemplate({
  id: 'win-hold-city',
  name: 'Win: hold a city',
  description: 'Win after holding a chosen city for a number of days. Losing the city resets the count.',
  tags: ['writesText'],
  fields: (props) => (
    <Fragment>
      <PickOne props={props} id="city" label={t('holdCity.city')} hint={t('holdCity.cityHint')} />
      <NumberField props={props} id="days" label={t('days')} hint={t('holdCity.daysHint')} fallback={3} />
      <div className="flex items-start gap-3">
        <Switch id="win-announce" checked={field(props.input, 'announce') !== 'off'} onCheckedChange={(on) => setField(props.setInput, 'announce', on ? 'on' : 'off')} />
        <div className="space-y-0.5">
          <Label htmlFor="win-announce">{t('holdCity.announce')}</Label>
          <p className="text-xs text-muted-foreground">{t('holdCity.announceHint')}</p>
        </div>
      </div>
    </Fragment>
  ),
  intro: (input, ctx) => `Goal: capture ${nameOf(field(input, 'city').trim() || 'the city', ctx)} and hold it for ${Math.max(1, Math.round(numberOf(input, 'days', 3)))} day(s) to win. If you lose it, the count starts over.`,
  errors: (input) => [...(field(input, 'city').trim() ? [] : [t('errors.city')]), ...needsPositive(input, 'days', 3)],
  build: (input, existing) => buildHoldCity(input, existing),
})

export const surviveWin = winTemplate({
  id: 'win-survive',
  name: 'Win: survive a number of days',
  description: 'Win when a number of days have passed.',
  fields: (props) => <NumberField props={props} id="days" label={t('days')} hint={t('survive.daysHint')} fallback={30} />,
  intro: (input) => `Goal: survive ${Math.max(1, Math.round(numberOf(input, 'days', 30)))} days to win.`,
  errors: (input) => needsPositive(input, 'days', 30),
  build: (input, existing) => buildSurvive(input, existing),
})

export const captureAllWin = winTemplate({
  id: 'win-capture-objects',
  name: 'Win: capture objects',
  description: 'Win when you have captured every object you pick: mines, cities, dwellings.',
  fields: (props) => <PickMany props={props} slot="objects" label={t('capture.objects')} hint={t('capture.hint')} addLabel={t('capture.add')} />,
  intro: (input, ctx) => `Goal: capture every one of these to win: ${nonBlank(input.slots.objects).map((o) => nameOf(o, ctx)).join(', ') || 'the chosen objects'}.`,
  errors: (input) => (nonBlank(input.slots.objects).length > 0 ? [] : [t('errors.objects')]),
  build: (input, existing) => buildCaptureAll(input, existing),
})

export const visitWin = winTemplate({
  id: 'win-visit-object',
  name: 'Win: visit an object',
  description: 'Win when a hero visits the object you pick.',
  fields: (props) => <PickOne props={props} id="object" label={t('visit.object')} hint={t('visit.hint')} />,
  intro: (input, ctx) => `Goal: visit ${nameOf(field(input, 'object').trim() || 'the chosen object', ctx)} with a hero to win.`,
  errors: (input) => (field(input, 'object').trim() ? [] : [t('errors.object')]),
  build: (input, existing) => buildVisit(input, existing),
})

export const defeatSquadsWin = winTemplate({
  id: 'win-defeat-squads',
  name: 'Win: defeat squads',
  description: 'Win when every neutral squad you pick has been defeated.',
  fields: (props) => <PickMany props={props} slot="squads" label={t('squads.squads')} hint={t('squads.hint')} addLabel={t('squads.add')} />,
  intro: (input) => `Goal: defeat ${nonBlank(input.slots.squads).length || 'the chosen'} neutral squad(s) to win.`,
  errors: (input) => (nonBlank(input.slots.squads).length > 0 ? [] : [t('errors.squads')]),
  build: (input, existing) => buildDefeatSquads(input, existing),
})

/** Every fixed neutral squad on the map (`squads[]`), plus the random squads when asked, each with the entity sid the quest uses: the name it already has, else a new one.
 *  A random squad with value 0 never appears in the game, so it is left out. */
function squadsOnMap(mapContext: MapContext | null, includeRandom: boolean): { entityType: 0 | 2; id: number; sid: string; isNew: boolean }[] {
  if (!mapContext) return []
  const taken = new Set(mapContext.entities.map((e) => e.sid))
  const prefix = prefixOf()
  let n = 0
  const wanted = mapContext.placedObjects.filter((p) => p.type === 2 || (includeRandom && p.type === 0 && p.sid === 'random-squad' && (p.randomSquadValue ?? 0) > 0))
  return wanted.map((p) => {
    const entityType = p.type === 2 ? 2 : 0
    if (p.entitySid) return { entityType, id: p.id, sid: p.entitySid, isNew: false }
    let sid: string
    do { n += 1; sid = `${prefix}win_squad_${n}` } while (taken.has(sid))
    taken.add(sid)
    return { entityType, id: p.id, sid, isNew: true }
  })
}

const includeRandomOf = (input: ScriptTemplateInput): boolean => field(input, 'randomSquads') !== 'off'

export const defeatAllSquadsWin = winTemplate({
  id: 'win-defeat-all-squads',
  name: 'Win: defeat all squads on map',
  description: 'Win when every neutral squad on the map has been defeated, random squads optionally included. Squads without a name get one.',
  fields: (props) => {
    const squads = squadsOnMap(props.mapContext, includeRandomOf(props.input))
    return (
      <Fragment>
        <p className="text-sm">{t('allSquads.summary', { total: squads.length, unnamed: squads.filter((s) => s.isNew).length })}</p>
        <div className="flex items-start gap-3">
          <Switch id="win-random-squads" checked={includeRandomOf(props.input)} onCheckedChange={(on) => setField(props.setInput, 'randomSquads', on ? 'on' : 'off')} />
          <div className="space-y-0.5">
            <Label htmlFor="win-random-squads">{t('allSquads.random')}</Label>
            <p className="text-xs text-muted-foreground">{t('allSquads.hint')}</p>
          </div>
        </div>
      </Fragment>
    )
  },
  intro: (input, ctx) => `Goal: defeat all ${squadsOnMap(ctx, includeRandomOf(input)).length} neutral squads on the map to win.`,
  errors: (input, mapContext) => (squadsOnMap(mapContext, includeRandomOf(input)).length > 0 ? [] : [t('errors.noSquadsOnMap')]),
  build: (input, existing, mapContext) => {
    const squads = squadsOnMap(mapContext, includeRandomOf(input))
    return {
      ...defeatSquadsQuest(prefixOf(), squads.map((s) => s.sid), existing),
      entityNames: squads.filter((s) => s.isNew).map((s) => ({ entityType: s.entityType, id: s.id, sid: s.sid })),
    }
  },
})

export const gatherWin = winTemplate({
  id: 'win-gather-resources',
  name: 'Win: gather resources',
  description: 'Win when the player holds a set amount of a resource at once.',
  fields: (props) => (
    <Fragment>
      <Field label={t('gather.resource')}>
        <EnumSelect value={field(props.input, 'resource') || 'gold'} onChange={(v) => setField(props.setInput, 'resource', v)} options={BASIC_RESOURCE_IDS.map((r) => ({ id: r, label: resourceName(r) }))} />
      </Field>
      <NumberField props={props} id="amount" label={t('gather.amount')} hint={t('gather.hint')} fallback={50000} />
    </Fragment>
  ),
  intro: (input) => `Goal: hold ${Math.max(1, Math.round(numberOf(input, 'amount', 50000)))} ${field(input, 'resource') || 'gold'} at the same time to win.`,
  errors: (input) => needsPositive(input, 'amount', 50000),
  build: (input, existing) => buildGather(input, existing),
})

export const WIN_TEMPLATES: ScriptTemplateDef[] = [holdCityWin, captureAllWin, surviveWin, visitWin, defeatSquadsWin, defeatAllSquadsWin, gatherWin]
