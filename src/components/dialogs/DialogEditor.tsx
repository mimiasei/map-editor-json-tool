// Dialog editor. Layout from the Figma redesign (file "TSE – Template dialogs", screen G): a slide outline on the left,
// the selected slide as sections in the middle (text, speaker, what happens next, actions) and a live preview on the
// right. The selected slide is `dialogEditorFocusSlide` in the store, so it survives the editor hiding itself for a map pick.
import { useState, useCallback, useEffect, useRef } from 'react'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import type { DialogFlow, DialogSlide, DialogAnswer } from '@/types/dialog'
import { RESULT_DIALOG_VALUES, AVATAR_POSITIONS } from '@/types/dialog'
import type { Action } from '@/types/scenario'
import type { WorkflowResult } from '@/lib/workflow-templates'
import type { DialogCondition } from '@/types/dialog'
import { Dialog, DialogTitle } from '@/components/ui/dialog'
import {
  DraggableDialogContent,
  DraggableDialogDragHandle,
} from '@/components/common/DraggableDialogContent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import ActionList from '@/components/actions/ActionList'
import DialogConditionList from './DialogConditionList'
import AvatarStrip from './AvatarStrip'
import AssetCombobox from './AssetCombobox'
import HeroPickerDialog from '@/components/catalog/HeroPickerDialog'
import FieldInfo from '@/components/common/FieldInfo'
import { PortraitThumb } from '@/lib/catalog/thumbnails'
import { Plus, Trash2, ChevronDown, ChevronRight, AlertTriangle, PenLine, RefreshCw, UserRound } from '@/components/ui/icons'
import { useTranslation, Trans } from 'react-i18next'
import { avatarPositionName } from '@/lib/game-labels'
import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'

// ─── Helpers ────────────────────────────────────────────────────────────────────

function nextSlideId(slides: DialogSlide[]): string {
  if (slides.length === 0) return 'start'
  const nums = slides
    .map((s) => (s.id === 'start' ? 0 : parseInt(s.id, 10)))
    .filter((n) => !isNaN(n))
  const max = nums.length > 0 ? Math.max(...nums) : 0
  return String(max + 1)
}

/** "fight", or "fight_2" when that id is taken. */
function freeSlideId(slides: string[], base: string): string {
  if (!slides.includes(base)) return base
  let n = 2
  while (slides.includes(`${base}_${n}`)) n++
  return `${base}_${n}`
}

function defaultTextSid(dialogId: string, slideIndex: number): string {
  return `${dialogId}_text_${slideIndex + 1}`
}

function defaultAnswerTextSid(dialogId: string, slideIndex: number, answerIndex: number): string {
  return `${dialogId}_text_${slideIndex + 1}_answer_${answerIndex + 1}`
}

/** SID for a custom speaker label, following the same convention as slide text. */
function defaultTitleSid(dialogId: string, slideIndex: number): string {
  return `${dialogId}_title_${slideIndex + 1}`
}

const NEW_DIALOG_CONDITION = (): DialogCondition => ({ c: 'Counter', p: [] })
const NEW_MAP_ACTION = (): Action => ({ a: 'CounterSet', p: [] })

/** Per the mapmaking guide's Dialogues section: the "Global" action blocks
 *  (`actions`/`closeActions` on a slide, the secondary list on an answer) only
 *  ever accept these four types. */
const RESTRICTED_DIALOG_ACTION_TYPES = ['Guide', 'StoryCounterPlus', 'StoryCounterMinus', 'StoryCounterSet']
const isRestrictedDialogActionType = (t: string) => RESTRICTED_DIALOG_ACTION_TYPES.includes(t)
/** The guide explicitly calls out (3x) that Story Counters must go in the
 *  restricted "Global" block instead when used inside a dialog — not here. */
const isStoryCounterType = (t: string) => t.startsWith('StoryCounter')

/** Where a slide leads: the ids it goes to, and whether any path ends the dialog. */
function slideTargets(slide: DialogSlide): { ids: string[]; ends: boolean } {
  const ids: string[] = []
  let ends = false
  if (slide.answers && slide.answers.length > 0) {
    for (const a of slide.answers) {
      const go = a.actions.find((x) => x.a === 'Go')
      if (go?.p?.[0]) ids.push(go.p[0])
      else ends = true
    }
  } else if (slide.next) ids.push(slide.next)
  else ends = true
  return { ids: [...new Set(ids)], ends }
}

/** Depth of each slide in the flow, from the first slide; indents replies in the outline. */
function slideDepths(slides: DialogSlide[]): number[] {
  const depth = new Map<string, number>()
  if (slides.length > 0) {
    depth.set(slides[0].id, 0)
    const queue = [slides[0]]
    while (queue.length > 0) {
      const s = queue.shift() as DialogSlide
      for (const id of slideTargets(s).ids) {
        const target = slides.find((x) => x.id === id)
        if (target && !depth.has(id)) {
          depth.set(id, (depth.get(s.id) ?? 0) + 1)
          queue.push(target)
        }
      }
    }
  }
  return slides.map((s) => Math.min(depth.get(s.id) ?? 0, 4))
}

// ─── Small building blocks ──────────────────────────────────────────────────────

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-2.5 rounded-lg border border-border bg-card p-3.5">
      <p className="flex items-baseline gap-2">
        <span className="text-sm font-semibold">{title}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </p>
      {children}
    </section>
  )
}

function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="inline-flex gap-0.5 rounded-md border border-border bg-muted p-0.5" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={item.value === value}
          onClick={() => item.value !== value && onChange(item.value)}
          className={cn(
            'rounded px-3 py-1 text-xs font-medium transition-colors',
            item.value === value ? 'bg-primary text-primary-foreground' : 'hover:bg-background',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}

const NONE = '__none__'
const END = '__end__'

/** Picks one of the dialog's other slides. `allowEnd` adds "End dialog" (answers can end the dialog, a next-slide link cannot). */
function SlideSelect({
  value,
  ids,
  onChange,
  allowEnd,
  className,
}: {
  value: string
  ids: string[]
  onChange: (v: string) => void
  allowEnd?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const missing = value && value !== END && !ids.includes(value)
  return (
    <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? '' : v)}>
      <SelectTrigger className={cn('h-8 font-mono text-xs', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {!value && <SelectItem value={NONE} className="text-xs">{t('dialogs.dialogEditor.chooseSlide')}</SelectItem>}
        {allowEnd && <SelectItem value={END} className="text-xs">{t('dialogs.dialogEditor.endDialog')}</SelectItem>}
        {missing && <SelectItem value={value} className="font-mono text-xs">{t('dialogs.dialogEditor.slideMissing', { id: value })}</SelectItem>}
        {ids.map((id) => (
          <SelectItem key={id} value={id} className="font-mono text-xs">{id}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** A text that lives in the localization table: edited right here, with its token id one click away. */
function LocalizedText({
  sid,
  defaultSid,
  localization,
  onSidChange,
  multiline,
  placeholder,
}: {
  sid: string
  defaultSid: string
  localization: Record<string, string>
  onSidChange: (sid: string) => void
  multiline?: boolean
  placeholder: string
}) {
  const { t } = useTranslation()
  const setLocalizationToken = useScenarioStore((s) => s.setLocalizationToken)
  const [editingId, setEditingId] = useState(false)
  const value = sid ? (localization[sid] ?? '') : ''

  const handleText = (text: string) => {
    // A slide without a token yet gets the default one as soon as the user types.
    const target = sid || defaultSid
    setLocalizationToken(target, text)
    if (!sid) onSidChange(target)
  }

  return (
    <div className="space-y-1.5">
      {multiline ? (
        <Textarea rows={3} value={value} placeholder={placeholder} onChange={(e) => handleText(e.target.value)} />
      ) : (
        <Input value={value} placeholder={placeholder} onChange={(e) => handleText(e.target.value)} className="h-8 text-sm" />
      )}
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span>{t('dialogs.dialogEditor.textId')}</span>
        {editingId ? (
          <Input value={sid} placeholder={defaultSid} onChange={(e) => onSidChange(e.target.value)} className="h-6 flex-1 font-mono text-[11px]" />
        ) : (
          <code className="truncate font-mono">{sid || defaultSid}</code>
        )}
        <button type="button" className="shrink-0 text-primary hover:underline" onClick={() => setEditingId((v) => !v)}>
          {editingId ? t('shared.done') : t('dialogs.dialogEditor.editId')}
        </button>
      </div>
    </div>
  )
}

// ─── And/Or selector, shared by slides and answers ──────────────────────────────

function LogicToggle({
  value,
  onChange,
}: {
  value: 'And' | 'Or' | undefined
  onChange: (v: 'And' | 'Or' | undefined) => void
}) {
  const { t } = useTranslation()
  return (
    <Select
      value={value ?? 'And'}
      onValueChange={(v) => onChange(v === 'And' ? undefined : (v as 'Or'))}
    >
      <SelectTrigger className="h-7 w-[76px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="And" className="text-xs">{t('dialogs.dialogEditor.and')}</SelectItem>
        <SelectItem value="Or" className="text-xs">{t('dialogs.dialogEditor.or')}</SelectItem>
      </SelectContent>
    </Select>
  )
}

// ─── Answer editor ───────────────────────────────────────────────────────────────

function AnswerEditor({
  answer,
  answerIndex,
  slideIndex,
  slideId,
  allSlideIds,
  dialogId,
  localization,
  onChange,
  onRemove,
}: {
  answer: DialogAnswer
  answerIndex: number
  slideIndex: number
  slideId: string
  allSlideIds: string[]
  dialogId: string
  localization: Record<string, string>
  onChange: (answer: DialogAnswer) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()

  // Per the mapmaking guide, an answer's "actions" is Go/End (picking where it
  // leads) plus optionally Guide/StoryCounter* actions alongside — but neither
  // "Go" nor "End" is a registered map-script action (ACTION_REGISTRY is a
  // different vocabulary), so without a dedicated control this fell through to
  // ActionForm's generic "unknown action type" editor: a free-text type field and
  // a raw, unlabeled param list for the single most important thing an answer
  // does. The primary Go/End entry (wherever it sits) gets its own control;
  // anything else in the array is a secondary Guide/StoryCounter action.
  const primaryIndex = answer.actions.findIndex((a) => a.a === 'Go' || a.a === 'End')
  const primary = primaryIndex >= 0 ? answer.actions[primaryIndex] : undefined
  const restActions = answer.actions.filter((_, i) => i !== primaryIndex)
  const isGoTo = primary?.a === 'Go'
  const goTarget = isGoTo ? (primary.p?.[0] ?? '') : ''
  const endBreak = primary?.a === 'End' && (primary.p ?? []).includes('break')

  const setGoTarget = (target: string) =>
    onChange({ ...answer, actions: [{ a: 'Go', p: [target] }, ...restActions] })
  const setEndDialog = (breakLogic: boolean) =>
    onChange({
      ...answer,
      actions: [breakLogic ? { a: 'End', p: ['break'] } : { a: 'End' }, ...restActions],
    })
  const updateRestActions = (next: Action[]) =>
    onChange({ ...answer, actions: [primary ?? { a: 'End' }, ...next] })

  const extras = [
    (answer.requests?.length ?? 0) > 0 && t('dialogs.dialogEditor.requirements'),
    (answer.mapActions?.length ?? 0) > 0 && t('dialogs.dialogEditor.mapActions'),
    restActions.length > 0 && t('dialogs.dialogEditor.additionalActions'),
  ].filter(Boolean) as string[]
  const [detailsOpen, setDetailsOpen] = useState(false)

  return (
    <div className="space-y-2 rounded-md border border-border bg-background p-2">
      <div className="flex items-start gap-2">
        <span className="mt-1 flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground" title={t('dialogs.dialogEditor.answerN', { n: answerIndex + 1 })}>
          {answerIndex + 1}
        </span>
        <div className="min-w-0 flex-1">
          <LocalizedText
            sid={answer.text}
            defaultSid={defaultAnswerTextSid(dialogId, slideIndex, answerIndex)}
            localization={localization}
            onSidChange={(text) => onChange({ ...answer, text })}
            placeholder={t('dialogs.dialogEditor.answerPlaceholder')}
          />
        </div>
        <div className="w-36 shrink-0">
          <SlideSelect
            allowEnd
            value={isGoTo ? goTarget : END}
            ids={allSlideIds.filter((id) => id !== slideId)}
            onChange={(v) => (v === END ? setEndDialog(endBreak) : setGoTarget(v))}
          />
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" onClick={onRemove}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>

      <button
        type="button"
        onClick={() => setDetailsOpen((v) => !v)}
        className="flex items-center gap-1 pl-[30px] text-xs text-primary hover:underline"
      >
        {detailsOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {t('dialogs.dialogEditor.details')}
        {!detailsOpen && extras.length > 0 && <span className="text-muted-foreground">· {extras.join(', ')}</span>}
      </button>

      {detailsOpen && (
        <div className="space-y-3 border-t border-border pl-[30px] pt-2">
          {!isGoTo && (
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox checked={endBreak} onCheckedChange={(checked) => setEndDialog(checked === true)} />
              <span className="text-xs">{t('dialogs.dialogEditor.interruptSubsequentGameLogicAfter')}</span>
            </label>
          )}

          {/* Availability conditions — the game hides the answer when these fail */}
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Label className="text-xs text-muted-foreground">{t('dialogs.dialogEditor.requirements')}</Label>
              {(answer.requests?.length ?? 0) > 1 && (
                <LogicToggle value={answer.conditionsLogic} onChange={(conditionsLogic) => onChange({ ...answer, conditionsLogic })} />
              )}
            </div>
            <DialogConditionList
              conditions={answer.requests ?? []}
              onAdd={(pasted) => onChange({ ...answer, requests: [...(answer.requests ?? []), pasted ?? NEW_DIALOG_CONDITION()] })}
              onUpdate={(i, condition) => {
                const requests = [...(answer.requests ?? [])]
                requests[i] = condition
                onChange({ ...answer, requests })
              }}
              onRemove={(i) => onChange({ ...answer, requests: (answer.requests ?? []).filter((_, j) => j !== i) })}
            />
          </div>

          {/* Map actions fired when this answer is picked */}
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">
              {t('dialogs.dialogEditor.mapActions')}
              <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.storyCountersGoInAdditional')}</span>
            </Label>
            <ActionList
              actions={answer.mapActions ?? []}
              typeFilter={(t) => !isStoryCounterType(t)}
              onAdd={(pasted) => onChange({ ...answer, mapActions: [...(answer.mapActions ?? []), pasted ?? NEW_MAP_ACTION()] })}
              onUpdate={(i, action) => {
                const mapActions = [...(answer.mapActions ?? [])]
                mapActions[i] = action
                onChange({ ...answer, mapActions })
              }}
              onRemove={(i) => onChange({ ...answer, mapActions: (answer.mapActions ?? []).filter((_, j) => j !== i) })}
            />
          </div>

          {/* Secondary actions the guide allows alongside Go/End — rare in practice
              (unused in every real Fun and Graves answer) so kept low-profile. */}
          {restActions.length > 0 ? (
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">
                {t('dialogs.dialogEditor.additionalActions')}
                <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.guideStoryCounters')}</span>
              </Label>
              <ActionList
                actions={restActions}
                typeFilter={isRestrictedDialogActionType}
                onAdd={(pasted) => updateRestActions([...restActions, pasted ?? { a: 'Guide', p: [] }])}
                onUpdate={(i, action) => {
                  const next = [...restActions]
                  next[i] = action
                  updateRestActions(next)
                }}
                onRemove={(i) => updateRestActions(restActions.filter((_, j) => j !== i))}
              />
            </div>
          ) : (
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => updateRestActions([{ a: 'Guide', p: [] }])}>
              {t('dialogs.dialogEditor.addGuideStoryCounterAction')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Slide editor ────────────────────────────────────────────────────────────────

function SlideEditor({
  slide,
  slideIndex,
  dialogId,
  localization,
  allSlideIds,
  onChange,
  onWorkflowSlide,
}: {
  slide: DialogSlide
  slideIndex: number
  dialogId: string
  localization: Record<string, string>
  allSlideIds: string[]
  onChange: (slide: DialogSlide) => void
  /** Saves this slide and a new slide right after it (a workflow template's text-less end slide). */
  onWorkflowSlide: (slide: DialogSlide, after: DialogSlide) => void
}) {
  const { t } = useTranslation()
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [speakerIdOpen, setSpeakerIdOpen] = useState(false)
  const [actionsTab, setActionsTab] = useState<'open' | 'close'>('open')
  const catalog = useCatalogStore((s) => s.catalog)

  const speakerSuggestions = (catalog?.speakerTitles ?? []).map((st) => ({
    value: st.sid,
    label: st.name,
  }))

  // ── Speaker label ───────────────────────────────────────────────────────────
  // The name above the dialog text comes from title.sid's localization token, and
  // is independent of the portrait — so a hero's portrait can speak under any name.
  // Renaming only works with a SID of your own: the engine ignores map overrides of
  // its own tokens (tested: redefining "dungeon_hero_5" leaves the hero as Mouaren).
  const setLocalizationToken = useScenarioStore((s) => s.setLocalizationToken)
  const [speakerPickerOpen, setSpeakerPickerOpen] = useState(false)
  const heroesLoaded = (catalog?.heroes?.length ?? 0) > 0
  /** "Character" (a speaker with a name/portrait) vs "Narrator" (plain
   *  informational text, no title.sid at all) — a title object with an
   *  empty sid still counts as "Character" so the toggle doesn't snap back
   *  to Narrator the moment it's switched on, before a SID is typed. */
  const hasSpeaker = !!slide.title
  const titleSid = slide.title?.sid ?? ''
  const builtInSpeaker = (catalog?.speakerTitles ?? []).find((st) => st.sid === titleSid)
  const isBuiltInSpeaker = !!builtInSpeaker
  const builtInSpeakerName = builtInSpeaker?.name
  const speakerName = isBuiltInSpeaker
    ? (builtInSpeakerName ?? '')
    : (localization[titleSid] ?? '')

  /** Position the label should sit at: keep the current one, else the first avatar. */
  const defaultTitlePosition = () =>
    slide.title?.position ?? slide.avatars?.[0]?.position ?? 1

  const onSpeakerNameChange = (name: string) => {
    if (titleSid) {
      setLocalizationToken(titleSid, name)
      return
    }
    // No SID yet — mint one so typing a name is all the user has to do.
    const sid = defaultTitleSid(dialogId, slideIndex)
    onChange({ ...slide, title: { sid, position: defaultTitlePosition() } })
    setLocalizationToken(sid, name)
  }

  /** Swap a built-in speaker SID for a custom one, seeded with the built-in name. */
  const useCustomSpeakerSid = () => {
    const sid = defaultTitleSid(dialogId, slideIndex)
    onChange({ ...slide, title: { sid, position: defaultTitlePosition() } })
    setLocalizationToken(sid, builtInSpeakerName ?? '')
  }

  const speakerAvatars = slide.avatars ?? []
  const speakerAvatarAtPos = speakerAvatars.find((a) => a.position === slide.title?.position)
  const hasAvatarAtSpeakerPos = slide.title?.position != null && !!speakerAvatarAtPos

  /** Remembers the last portrait picked for this speaker so unchecking "Name
   *  only" can put the same one straight back, instead of reopening the
   *  picker. Seeded from whatever avatar is already at the speaker position
   *  (covers a slide that had one before this checkbox existed). */
  const [lastPortraitIcon, setLastPortraitIcon] = useState<string | undefined>(speakerAvatarAtPos?.icon)

  const placeSpeakerAvatar = (icon: string, pos: number) => {
    const nextAvatars = speakerAvatars.some((a) => a.position === pos)
      ? speakerAvatars.map((a) => (a.position === pos ? { ...a, icon } : a))
      : [...speakerAvatars, { position: pos, icon, isForeground: 'true' as const }].sort(
          (a, b) => a.position - b.position,
        )
    setLastPortraitIcon(icon)
    return nextAvatars
  }

  /** Names the speaker AND places/updates their portrait at the speaker
   *  position, in one update — picking a portrait and it only affecting the
   *  name (with the avatar strip left untouched) was confusing, since the two
   *  looked linked but weren't. Combined into a single onChange (rather than
   *  calling onSpeakerNameChange separately) so the title and avatar patches
   *  can't race against each other's stale `slide` closure. */
  const pickSpeakerPortrait = (name: string, icon: string) => {
    const sid = titleSid || defaultTitleSid(dialogId, slideIndex)
    const pos = defaultTitlePosition()
    const nextAvatars = placeSpeakerAvatar(icon, pos)
    setLocalizationToken(sid, name)
    onChange({ ...slide, title: { sid, position: pos }, avatars: nextAvatars })
  }

  /** "Name only" is sugar over the game's own real mechanism for a speaker
   *  with no visible portrait — simply having no DialogAvatar at the
   *  speaker's position (confirmed common in shipped dialogs, ~27% of titled
   *  slides). Checking it removes that avatar (remembering its icon);
   *  unchecking puts the same portrait straight back at the same position. */
  const clearSpeakerAvatar = () => {
    if (!hasAvatarAtSpeakerPos) return
    setLastPortraitIcon(speakerAvatarAtPos!.icon)
    onChange({ ...slide, avatars: speakerAvatars.filter((a) => a.position !== slide.title?.position) })
  }

  const restoreSpeakerAvatar = () => {
    if (!lastPortraitIcon || slide.title?.position == null) return
    onChange({ ...slide, avatars: placeSpeakerAvatar(lastPortraitIcon, slide.title.position) })
  }

  const advancedInUse = [
    slide.sound ? 'sound' : null,
    slide.notification ? 'notification' : null,
    slide.resultDialog ? 'resultDialog' : null,
    slide.dialogPlayConditions?.length ? 'play conditions' : null,
    slide.actions?.length ? 'global actions' : null,
    slide.closeActions?.length ? 'global close actions' : null,
    slide.showAnimationsImmediately ? 'animation timing' : null,
  ].filter(Boolean) as string[]

  const flowMode: 'next' | 'end' | 'answers' =
    Array.isArray(slide.answers) && slide.answers.length > 0
      ? 'answers'
      : slide.end
      ? 'end'
      : 'next'

  const addAnswer = () => {
    const answers = slide.answers ?? []
    const newAnswer: DialogAnswer = {
      text: defaultAnswerTextSid(dialogId, slideIndex, answers.length),
      actions: [{ a: 'End' }],
      mapActions: [],
    }
    onChange({ ...slide, answers: [...answers, newAnswer], end: undefined, next: undefined })
  }

  /** Switching away from "Player choices" used to silently drop the whole
   *  answers array — each with its own actions/requirements/map actions, and
   *  not covered by undo (dialogs/localization sit outside zundo's tracked
   *  `scenario` field). Confirm first when there's real content to lose. */
  const switchFlowMode = (mode: 'next' | 'end') => {
    const n = slide.answers?.length ?? 0
    if (n > 0) {
      const ok = window.confirm(
        t('dialogs.dialogEditor.confirmSwitchAway', { count: n }),
      )
      if (!ok) return
    }
    if (mode === 'next') onChange({ ...slide, end: undefined, answers: undefined })
    else onChange({ ...slide, end: true, next: undefined, answers: undefined })
  }

  const updateAnswer = (i: number, answer: DialogAnswer) => {
    const answers = [...(slide.answers ?? [])]
    answers[i] = answer
    onChange({ ...slide, answers })
  }

  const removeAnswer = (i: number) => {
    onChange({ ...slide, answers: (slide.answers ?? []).filter((_, j) => j !== i) })
  }

  const otherSlideIds = allSlideIds.filter((id) => id !== slide.id)
  const actionsKey = actionsTab === 'open' ? 'mapActions' : 'closeMapActions'
  const tabActions = slide[actionsKey] ?? []
  const setTabActions = (next: Action[]) => onChange({ ...slide, [actionsKey]: next })

  // Workflow templates (Figma screen L): actions go where the user pressed "Add action"; a template that fires after the line is closed
  // adds a text-less end slide (the pattern that worked in the game) and points this slide at it. The text is never touched.
  const endSlideId = freeSlideId(allSlideIds, 'fight')
  const applyWorkflow = (r: WorkflowResult) => {
    let next: DialogSlide = { ...slide, [actionsKey]: [...tabActions, ...r.actions] }
    if (r.onClose.length > 0) next = { ...next, closeMapActions: [...(next.closeMapActions ?? []), ...r.onClose] }
    if (r.endSlide.length === 0) {
      onChange(next)
      return
    }
    next = { ...next, next: endSlideId }
    delete next.end
    onWorkflowSlide(next, { id: endSlideId, fon: '', text: '', mapActions: r.endSlide, invokeOnlyActions: true, end: true })
  }

  return (
    <div className="space-y-3">
      {/* What is said */}
      <Section title={t('dialogs.dialogEditor.whatIsSaid')} hint={t('dialogs.dialogEditor.whatIsSaidHint')}>
        <LocalizedText
          multiline
          sid={slide.text ?? ''}
          defaultSid={defaultTextSid(dialogId, slideIndex)}
          localization={localization}
          onSidChange={(text) => onChange({ ...slide, text: text || undefined })}
          placeholder={t('dialogs.dialogEditor.textPlaceholder')}
        />
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="shrink-0">{t('dialogs.dialogEditor.slideID')}</span>
          <Input
            value={slide.id}
            onChange={(e) => {
              useScenarioStore.getState().setDialogEditorFocusSlide(e.target.value)
              onChange({ ...slide, id: e.target.value })
            }}
            className="h-6 w-40 font-mono text-[11px]"
            placeholder={t('dialogs.dialogEditor.start')}
          />
        </div>
      </Section>

      {/* Who speaks */}
      <Section title={t('dialogs.dialogEditor.whoSpeaks')}>
        <Segmented
          label={t('dialogs.dialogEditor.dialogType')}
          value={hasSpeaker ? 'character' : 'narrator'}
          items={[
            { value: 'narrator', label: t('dialogs.dialogEditor.narrator') },
            { value: 'character', label: t('dialogs.dialogEditor.character') },
          ]}
          onChange={(v) => {
            if (v === 'character') {
              onChange({ ...slide, title: { sid: '', position: defaultTitlePosition() } })
              return
            }
            // Clear the speaker's own portrait too — otherwise it keeps showing
            // in the avatar strip below even though "no speaker" was chosen.
            const oldPos = slide.title?.position
            const avatars = oldPos != null ? speakerAvatars.filter((a) => a.position !== oldPos) : slide.avatars
            onChange({ ...slide, title: undefined, avatars })
          }}
        />
        {!hasSpeaker && <p className="text-[11px] text-muted-foreground">{t('dialogs.dialogEditor.plainInformationalTextNoSpeaker')}</p>}

        {hasSpeaker && (
          <div className="space-y-2.5">
            <div className="flex items-start gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                {speakerAvatarAtPos?.icon ? <PortraitThumb iconId={speakerAvatarAtPos.icon} name={speakerName} size={64} /> : <UserRound className="h-6 w-6 text-muted-foreground" />}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] gap-2">
                  <div className="space-y-1">
                    <div className="flex h-4 items-center gap-1">
                      <Label className="text-xs text-muted-foreground">
                        {t('dialogs.dialogEditor.speakerName')}
                        <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.shownInGame')}</span>
                      </Label>
                      <FieldInfo text={t('dialogs.dialogEditor.theTextShownAboveThe')} />
                    </div>
                    <Input
                      value={speakerName}
                      onChange={(e) => onSpeakerNameChange(e.target.value)}
                      className="h-8 text-sm"
                      placeholder={isBuiltInSpeaker ? t('dialogs.dialogEditor.fromTheBaseGame') : t('dialogs.dialogEditor.mouaren')}
                      disabled={isBuiltInSpeaker}
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex h-4 items-center">
                      <Label className="text-xs text-muted-foreground">{t('dialogs.dialogEditor.speakerPosition')}</Label>
                    </div>
                    <Select
                      disabled={!titleSid}
                      value={slide.title?.position ? String(slide.title.position) : '__unset__'}
                      onValueChange={(v) => {
                        if (!slide.title) return
                        const pos = v === '__unset__' ? undefined : parseInt(v)
                        const oldPos = slide.title.position
                        // Move the speaker's own portrait along with the position change —
                        // swapping with whatever was already in the new slot, if anything —
                        // rather than leaving it behind in the old box.
                        const avatars =
                          pos != null && oldPos != null && oldPos !== pos && speakerAvatars.some((a) => a.position === oldPos)
                            ? speakerAvatars
                                .map((a) => {
                                  if (a.position === oldPos) return { ...a, position: pos }
                                  if (a.position === pos) return { ...a, position: oldPos }
                                  return a
                                })
                                .sort((a, b) => a.position - b.position)
                            : speakerAvatars
                        onChange({ ...slide, title: { ...slide.title, position: pos }, avatars })
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder={titleSid ? t('dialogs.dialogEditor.none') : t('dialogs.dialogEditor.setASpeakerSIDFirst')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__unset__">{t('dialogs.dialogEditor.none')}</SelectItem>
                        {AVATAR_POSITIONS.map((position) => (
                          <SelectItem key={position} value={String(position)}>
                            {avatarPositionName(position)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!heroesLoaded}
                    title={heroesLoaded ? t('dialogs.dialogEditor.browsePortraitsToNameThis') : t('dialogs.dialogEditor.loadCoreZipViaGame')}
                    onClick={() => setSpeakerPickerOpen(true)}
                  >
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    {speakerAvatarAtPos?.icon ? t('dialogs.dialogEditor.changePortrait') : t('dialogs.dialogEditor.choosePortrait')}
                  </Button>
                  <label
                    className={cn('flex items-center gap-2', titleSid && slide.title?.position != null ? 'cursor-pointer' : 'cursor-not-allowed opacity-60')}
                    title={
                      hasAvatarAtSpeakerPos
                        ? t('dialogs.dialogEditor.removeThePortraitAtThis')
                        : lastPortraitIcon
                          ? t('dialogs.dialogEditor.showThePortraitAgain')
                          : t('dialogs.dialogEditor.pickAPortraitToShow')
                    }
                  >
                    <Checkbox
                      checked={!!titleSid && slide.title?.position != null && !hasAvatarAtSpeakerPos}
                      disabled={!titleSid || slide.title?.position == null}
                      onCheckedChange={(checked) => {
                        if (checked) clearSpeakerAvatar()
                        else if (lastPortraitIcon) restoreSpeakerAvatar()
                        else setSpeakerPickerOpen(true)
                      }}
                    />
                    <span className="text-xs">{t('dialogs.dialogEditor.nameOnlyNoPortrait')}</span>
                  </label>
                </div>
              </div>
            </div>

            {/* The engine ignores map overrides of base-game tokens — verified by
                testing. Renaming therefore needs a SID of your own. */}
            {isBuiltInSpeaker && (
              <p className="flex items-start gap-1.5 rounded border border-amber-600/40 bg-amber-500/10 p-2 text-xs text-amber-600">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <span className="flex-1">
                  <Trans i18nKey={builtInSpeakerName ? 'dialogs.dialogEditor.builtInSpeakerNamed' : 'dialogs.dialogEditor.builtInSpeaker'} values={{ sid: titleSid, name: builtInSpeakerName }} components={{ c: <code className="font-mono" /> }} />
                </span>
                <button type="button" className="shrink-0 font-medium underline underline-offset-2 hover:no-underline" onClick={useCustomSpeakerSid}>
                  {t('dialogs.dialogEditor.useACustomName')}
                </button>
              </p>
            )}

            <div className="space-y-1">
              <button type="button" className="flex items-center gap-1 text-[11px] text-primary hover:underline" onClick={() => setSpeakerIdOpen((v) => !v)}>
                {speakerIdOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                {t('dialogs.dialogEditor.speakerSIDTitleSid')}
              </button>
              {speakerIdOpen && (
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <AssetCombobox
                      value={titleSid}
                      onChange={(sid) => onChange({ ...slide, title: sid ? { ...(slide.title ?? {}), sid } : undefined })}
                      suggestions={speakerSuggestions}
                      placeholder={t('dialogs.dialogEditor.dialogueTitleHeroDungeon')}
                    />
                  </div>
                  <FieldInfo text={t('dialogs.dialogEditor.theLocalizationTokenIdFor')} />
                </div>
              )}
            </div>
          </div>
        )}
        <HeroPickerDialog
          open={speakerPickerOpen}
          onOpenChange={setSpeakerPickerOpen}
          mode="portrait"
          title={t('dialogs.dialogEditor.chooseAPortraitToName')}
          onSelect={(entry) => pickSpeakerPortrait(entry.name, entry.icon)}
        />
      </Section>

      {/* What happens next */}
      <Section title={t('dialogs.dialogEditor.whatNext')}>
        <Segmented
          label={t('dialogs.dialogEditor.flow')}
          value={flowMode}
          items={[
            { value: 'next', label: t('dialogs.dialogEditor.nextSlide') },
            { value: 'end', label: t('dialogs.dialogEditor.endDialog') },
            { value: 'answers', label: t('dialogs.dialogEditor.playerChoices') },
          ]}
          onChange={(v) => (v === 'answers' ? addAnswer() : switchFlowMode(v))}
        />
        {flowMode === 'next' && (
          <div className="flex items-center gap-2">
            <Label className="shrink-0 text-xs text-muted-foreground">{t('dialogs.dialogEditor.nextSlideID')}</Label>
            <SlideSelect className="w-48" value={slide.next ?? ''} ids={otherSlideIds} onChange={(v) => onChange({ ...slide, next: v || undefined })} />
          </div>
        )}
        {flowMode === 'answers' && (
          <div className="space-y-2">
            {(slide.answers ?? []).map((answer, ai) => (
              <AnswerEditor
                key={ai}
                answer={answer}
                answerIndex={ai}
                slideIndex={slideIndex}
                slideId={slide.id}
                allSlideIds={allSlideIds}
                dialogId={dialogId}
                localization={localization}
                onChange={(a) => updateAnswer(ai, a)}
                onRemove={() => removeAnswer(ai)}
              />
            ))}
            <button
              type="button"
              onClick={addAnswer}
              className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
            >
              <Plus className="h-3 w-3" />
              {t('dialogs.dialogEditor.addChoice')}
            </button>
          </div>
        )}
      </Section>

      {/* Actions */}
      <Section title={t('dialogs.dialogEditor.actionsHeading')}>
        <Segmented
          label={t('dialogs.dialogEditor.actionsHeading')}
          value={actionsTab}
          items={[
            { value: 'open', label: `${t('dialogs.dialogEditor.whenOpens')}${(slide.mapActions?.length ?? 0) > 0 ? ` (${slide.mapActions!.length})` : ''}` },
            { value: 'close', label: `${t('dialogs.dialogEditor.whenCloses')}${(slide.closeMapActions?.length ?? 0) > 0 ? ` (${slide.closeMapActions!.length})` : ''}` },
          ]}
          onChange={setActionsTab}
        />
        <p className="text-[11px] text-muted-foreground">
          {actionsTab === 'open' ? t('dialogs.dialogEditor.fireWhenTheSlideOpens') : t('dialogs.dialogEditor.storyCountersGoInGlobal')}
        </p>
        <ActionList
          workflow={{
            key: `slide:${dialogId}:${slide.id}`,
            apply: applyWorkflow,
            inSlide: true,
            listKind: actionsTab === 'open' ? 'opens' : 'closes',
            endSlideBlocked: (slide.answers?.length ?? 0) > 0 || (!!slide.next && !slide.end),
            newSlideId: endSlideId,
          }}
          actions={tabActions}
          typeFilter={(ty) => !isStoryCounterType(ty)}
          onAdd={(pasted) => setTabActions([...tabActions, pasted ?? (actionsTab === 'open' ? { a: 'Dialog', p: [''] } : NEW_MAP_ACTION())])}
          onUpdate={(i, action) => setTabActions(tabActions.map((a, j) => (j === i ? action : a)))}
          onRemove={(i) => setTabActions(tabActions.filter((_, j) => j !== i))}
        />
        <div className="flex items-center gap-2 pt-1">
          <Checkbox
            id={`invoke-only-${slide.id}`}
            checked={slide.invokeOnlyActions ?? false}
            onCheckedChange={(v) => onChange({ ...slide, invokeOnlyActions: !!v || undefined })}
          />
          <Label htmlFor={`invoke-only-${slide.id}`} className="text-xs">
            {t('dialogs.dialogEditor.invokeOnlyActionsSilentSlide')}
          </Label>
        </div>
      </Section>

      {/* ── Advanced ───────────────────────────────────────────────────── */}
      <div className="rounded-lg border border-border/60">
        <button
          type="button"
          className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent/40"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          {advancedOpen ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
          <span className="text-xs font-medium text-muted-foreground">{t('common.generateRandomMapDialog.advanced')}</span>
          {!advancedOpen && advancedInUse.length > 0 && (
            <span className="truncate text-[10px] text-muted-foreground/70">{advancedInUse.join(', ')}</span>
          )}
        </button>

        {advancedOpen && (
          <div className="space-y-3 border-t border-border/60 p-3">
            {/* No background (fon) field: the game ships no usable dialogue
                backdrops. Of 5468 shipped slides, 5466 carry "fon" and exactly
                one is non-empty — in test dialogues/_test_dialog_hub.json,
                pointing at an asset that renders plain grey. The field is still
                written as "" by serializeDialogFile in case the engine expects
                the key, and any value in an imported file round-trips untouched. */}
            <div className="space-y-1">
              <Label className="text-xs">{t('dialogs.dialogEditor.voiceLineSound')}</Label>
              <Input
                value={slide.sound ?? ''}
                onChange={(e) => onChange({ ...slide, sound: e.target.value || undefined })}
                className="h-7 text-xs font-mono"
                placeholder={t('dialogs.dialogEditor.soundsLocaleDialogs')}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">{t('dialogs.dialogEditor.notification')}</Label>
                <Input
                  value={slide.notification ?? ''}
                  onChange={(e) => onChange({ ...slide, notification: e.target.value || undefined })}
                  className="h-7 text-xs font-mono"
                  placeholder={t('dialogs.dialogEditor.start')}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{t('dialogs.dialogEditor.durationSeconds')}</Label>
                <Input
                  type="number"
                  value={slide.notificationDuration ?? ''}
                  onChange={(e) => onChange({ ...slide, notificationDuration: e.target.value ? parseInt(e.target.value) : undefined })}
                  className="h-7 text-xs"
                  placeholder="10"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">{t('dialogs.dialogEditor.result')}</Label>
                <Select
                  value={slide.resultDialog ?? 'unset'}
                  onValueChange={(v) => onChange({ ...slide, resultDialog: v === 'unset' ? undefined : v })}
                >
                  <SelectTrigger className="h-7 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unset" className="text-xs">{t('dialogs.dialogEditor.notSet')}</SelectItem>
                    {RESULT_DIALOG_VALUES.map((v) => (
                      <SelectItem key={v} value={v} className="text-xs">
                        {v}
                        {v === 'Interrupt' ? t('dialogs.dialogEditor.haltQueuedLogic') : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-end pb-1">
                <div className="flex items-center gap-2">
                  <Checkbox
                    id={`anim-now-${slide.id}`}
                    checked={slide.showAnimationsImmediately ?? false}
                    onCheckedChange={(v) => onChange({ ...slide, showAnimationsImmediately: !!v || undefined })}
                  />
                  <Label htmlFor={`anim-now-${slide.id}`} className="text-xs">
                    {t('dialogs.dialogEditor.playAnimationsImmediately')}
                  </Label>
                </div>
              </div>
            </div>

            {/* Avatars */}
            <div className="space-y-1">
              <Label className="text-xs">{t('dialogs.dialogEditor.avatars')}</Label>
              <AvatarStrip
                avatars={slide.avatars ?? []}
                onChange={(avatars) => onChange({ ...slide, avatars: avatars.length > 0 ? avatars : undefined })}
                speakerPosition={slide.title?.position}
                onSpeakerPositionChange={(position) =>
                  onChange({ ...slide, title: { sid: titleSid || defaultTitleSid(dialogId, slideIndex), position } })
                }
              />
            </div>

            {/* Play conditions */}
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Label className="text-xs">
                  {t('dialogs.dialogEditor.playConditions')}
                  <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.slideIsSkippedWhenThese')}</span>
                </Label>
                {(slide.dialogPlayConditions?.length ?? 0) > 1 && (
                  <LogicToggle value={slide.conditionsLogic} onChange={(conditionsLogic) => onChange({ ...slide, conditionsLogic })} />
                )}
              </div>
              <DialogConditionList
                conditions={slide.dialogPlayConditions ?? []}
                onAdd={(pasted) =>
                  onChange({ ...slide, dialogPlayConditions: [...(slide.dialogPlayConditions ?? []), pasted ?? NEW_DIALOG_CONDITION()] })
                }
                onUpdate={(i, condition) => {
                  const dialogPlayConditions = [...(slide.dialogPlayConditions ?? [])]
                  dialogPlayConditions[i] = condition
                  onChange({ ...slide, dialogPlayConditions })
                }}
                onRemove={(i) =>
                  onChange({ ...slide, dialogPlayConditions: (slide.dialogPlayConditions ?? []).filter((_, j) => j !== i) })
                }
              />
            </div>

            {/* Global actions on show — the restricted Guide/StoryCounter vocabulary */}
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">
                {t('dialogs.dialogEditor.globalActions')}
                <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.guideStoryCountersOnlyFire')}</span>
              </Label>
              <ActionList
                actions={slide.actions ?? []}
                typeFilter={isRestrictedDialogActionType}
                onAdd={(pasted) => onChange({ ...slide, actions: [...(slide.actions ?? []), pasted ?? { a: 'StoryCounterPlus', p: [] }] })}
                onUpdate={(i, action) => {
                  const actions = [...(slide.actions ?? [])]
                  actions[i] = action
                  onChange({ ...slide, actions })
                }}
                onRemove={(i) => onChange({ ...slide, actions: (slide.actions ?? []).filter((_, j) => j !== i) })}
              />
            </div>

            {/* Global actions on close — same restricted vocabulary as above */}
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">
                {t('dialogs.dialogEditor.globalActionsOnClose')}
                <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.guideStoryCountersOnly')}</span>
              </Label>
              <ActionList
                actions={slide.closeActions ?? []}
                typeFilter={isRestrictedDialogActionType}
                onAdd={(pasted) => onChange({ ...slide, closeActions: [...(slide.closeActions ?? []), pasted ?? { a: 'StoryCounterPlus', p: [] }] })}
                onUpdate={(i, action) => {
                  const closeActions = [...(slide.closeActions ?? [])]
                  closeActions[i] = action
                  onChange({ ...slide, closeActions })
                }}
                onRemove={(i) => onChange({ ...slide, closeActions: (slide.closeActions ?? []).filter((_, j) => j !== i) })}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Preview ─────────────────────────────────────────────────────────────────────

function SlidePreview({ slide, localization }: { slide: DialogSlide; localization: Record<string, string> }) {
  const { t } = useTranslation()
  const catalog = useCatalogStore((s) => s.catalog)
  const titleSid = slide.title?.sid ?? ''
  const speaker = (catalog?.speakerTitles ?? []).find((st) => st.sid === titleSid)?.name ?? localization[titleSid] ?? ''
  const avatar = (slide.avatars ?? []).find((a) => a.position === slide.title?.position) ?? slide.avatars?.[0]
  const text = slide.text ? localization[slide.text] : undefined
  const answers = slide.answers ?? []
  const { ids, ends } = slideTargets(slide)

  return (
    <div className="space-y-3">
      <p className="flex items-baseline gap-2 text-[11px]">
        <span className="font-semibold uppercase tracking-wider text-muted-foreground">{t('dialogs.dialogEditor.previewTitle')}</span>
        <code className="truncate font-mono text-muted-foreground">{slide.id}</code>
      </p>
      {/* Fixed dark palette on purpose: it imitates the game's own dialog, not the editor theme. */}
      <div className="relative flex min-h-[20rem] flex-col justify-end overflow-hidden rounded-lg border border-border bg-gradient-to-br from-slate-800 to-slate-950 p-3">
        {avatar?.icon && (
          <div className="absolute left-3 top-0 h-44 w-32 overflow-hidden">
            <PortraitThumb iconId={avatar.icon} name={speaker} size={128} height={176} />
          </div>
        )}
        {speaker && <span className="relative mb-[-1px] w-fit rounded-t bg-[#b8a17f] px-3 py-0.5 text-xs font-semibold text-[#261a0f]">{speaker}</span>}
        <div className="relative space-y-2 rounded-md border border-slate-600 bg-[#12172e] p-3">
          <p className={cn('whitespace-pre-wrap text-[13px] leading-[19px]', text?.trim() ? 'font-medium text-slate-100' : 'text-slate-500')}>
            {text?.trim() || t('dialogs.dialogEditor.previewEmpty')}
          </p>
          {answers.map((a, i) => (
            <p key={i} className="rounded bg-[#28305a] px-2 py-1.5 text-xs text-slate-200">{'▸ '}{localization[a.text]?.trim() || '…'}</p>
          ))}
        </div>
      </div>
      <div className="space-y-1 rounded-lg border border-border bg-card p-3 text-xs">
        <p className="text-sm font-semibold">{t('dialogs.dialogEditor.leadsHeading')}</p>
        {answers.length > 0 ? (
          answers.map((a, i) => {
            const go = a.actions.find((x) => x.a === 'Go')?.p?.[0]
            return (
              <p key={i} className="flex gap-1.5">
                <span className="truncate">{localization[a.text]?.trim() || '…'}</span>
                <span className="shrink-0 text-muted-foreground">→</span>
                <code className="shrink-0 font-mono">{go || t('dialogs.dialogEditor.endDialog')}</code>
              </p>
            )
          })
        ) : (
          <p className="text-muted-foreground">
            {ids.length > 0 ? `→ ${ids.join(', ')}` : ends ? t('dialogs.dialogEditor.endDialog') : ''}
          </p>
        )}
      </div>
    </div>
  )
}

// ─── Main DialogEditor ───────────────────────────────────────────────────────────

export default function DialogEditor() {
  const { t } = useTranslation()
  const {
    dialogEditorOpenId,
    dialogEditorFocusSlide,
    setDialogEditorFocusSlide,
    dialogs,
    localization,
    closeDialogEditor,
    setDialogFlow,
    removeDialogFlow,
  } = useScenarioStore()

  // The Map Grid sits behind this modal, so the editor steps aside while a pick runs; its state is in the store and it comes back when the pick ends.
  const picking = useViewBridgeStore((s) => s.pendingPick !== null)
  const id = dialogEditorOpenId
  const flow: DialogFlow | null = id ? (dialogs[id] ?? null) : null

  // Auto-create if opened for an ID that doesn't exist yet
  if (id && !flow) {
    setDialogFlow(id, { id, localization: true, slides: [] })
  }

  const currentFlow = flow ?? { id: id ?? '', localization: true as const, slides: [] }

  const updateFlow = useCallback(
    (patch: Partial<DialogFlow>) => {
      if (!id) return
      setDialogFlow(id, { ...currentFlow, ...patch })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, currentFlow],
  )

  const addSlide = () => {
    const newId = nextSlideId(currentFlow.slides)
    const newSlide: DialogSlide = {
      id: newId,
      // Always present but always empty, matching every shipped slide. Not editable
      // — the game has no usable dialogue backdrops. See serializeDialogFile.
      fon: '',
      text: defaultTextSid(currentFlow.id, currentFlow.slides.length),
      end: true,
    }
    updateFlow({ slides: [...currentFlow.slides, newSlide] })
    setDialogEditorFocusSlide(newId)
  }

  const updateSlide = (i: number, slide: DialogSlide) => {
    const slides = [...currentFlow.slides]
    slides[i] = slide
    updateFlow({ slides })
  }

  const updateSlideAndAddAfter = (i: number, slide: DialogSlide, after: DialogSlide) => {
    const slides = [...currentFlow.slides]
    slides[i] = slide
    slides.splice(i + 1, 0, after)
    updateFlow({ slides })
  }

  const removeSlide = (i: number) => {
    updateFlow({ slides: currentFlow.slides.filter((_, j) => j !== i) })
  }

  const allSlideIds = currentFlow.slides.map((s) => s.id)
  const depths = slideDepths(currentFlow.slides)
  const foundIndex = currentFlow.slides.findIndex((s) => s.id === dialogEditorFocusSlide)
  const selectedIndex = foundIndex >= 0 ? foundIndex : 0
  const selected = currentFlow.slides[selectedIndex]

  // Bring the slide a template asked for into view in the outline (once per open).
  const outlineRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    outlineRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [id, picking])

  return (
    <Dialog open={!!id && !picking} onOpenChange={(open) => !open && closeDialogEditor()}>
      <DraggableDialogContent
        className="p-0 gap-0 overflow-hidden"
        defaultWidth={1180}
        defaultHeight={780}
        minWidth={1000}
        minHeight={460}
        storageKey="dialog-editor-v2"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {/* Header — the drag handle. pr-10 keeps the Dialog ID input clear of the
            close button the draggable content renders at right-4 top-3.5. */}
        <DraggableDialogDragHandle className="shrink-0 border-b border-border px-6 pb-3 pr-10 pt-5">
          <div className="flex items-center gap-4">
            <div className="min-w-0 flex-1 space-y-0.5">
              <DialogTitle className="text-lg">{t('dialogs.dialogEditor.dialogEditor')}</DialogTitle>
              <p className="truncate text-[11px] text-muted-foreground">
                {t('dialogs.dialogEditor.fileLabel')} <code>{t('dialogs.dialogEditor.dBDialogsDialogsCustomMaps', { id: currentFlow.id })}</code>
              </p>
            </div>
            <div className="w-80 space-y-1">
              <Label className="text-xs text-muted-foreground">{t('dialogs.dialogEditor.dialogID')}</Label>
              <Input
                value={currentFlow.id}
                onChange={(e) => {
                  const newId = e.target.value
                  if (id && newId && newId !== id) {
                    // Rename: remove old, add new
                    removeDialogFlow(id)
                    setDialogFlow(newId, { ...currentFlow, id: newId })
                    // The modal is keyed on dialogEditorOpenId, so we re-open with new id
                    useScenarioStore.getState().openDialogEditor(newId, selected?.id)
                  }
                }}
                className="font-mono h-8"
                placeholder={t('dialogs.dialogEditor.myMapIntro')}
              />
            </div>
          </div>
        </DraggableDialogDragHandle>

        <div className="flex min-h-0 flex-1">
          {/* Slide outline: replies are indented under the slide that leads to them. */}
          <div ref={outlineRef} className="flex w-64 shrink-0 flex-col gap-1.5 overflow-y-auto border-r border-border bg-card p-3">
            <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t('dialogs.dialogEditor.slidesHeading')}</p>
            {currentFlow.slides.length === 0 && (
              <p className="px-1 py-4 text-xs text-muted-foreground">{t('dialogs.dialogEditor.noSlidesYetAddOne')}</p>
            )}
            {currentFlow.slides.map((slide, i) => {
              const text = slide.text ? localization[slide.text] : undefined
              const { ids, ends } = slideTargets(slide)
              const isSelected = i === selectedIndex
              return (
                <div
                  key={i}
                  role="button"
                  tabIndex={0}
                  aria-current={isSelected}
                  onClick={() => setDialogEditorFocusSlide(slide.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setDialogEditorFocusSlide(slide.id)}
                  style={{ marginLeft: depths[i] * 10 }}
                  className={cn(
                    'group cursor-pointer space-y-0.5 rounded-md border px-2.5 py-2 text-left',
                    isSelected ? 'border-primary bg-accent' : 'border-transparent hover:bg-accent/50',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className={cn('font-mono text-xs font-semibold', isSelected ? 'text-accent-foreground' : 'text-primary')}>{slide.id || t('dialogs.dialogEditor.noId')}</span>
                    <span className="flex-1 text-[11px] text-muted-foreground">
                      {(slide.answers?.length ?? 0) > 0 ? t('dialogs.dialogEditor.choiceCount', { count: slide.answers!.length }) : slide.end ? t('dialogs.dialogEditor.eND') : ''}
                    </span>
                    <button
                      type="button"
                      aria-label={t('dialogs.dialogEditor.removeSlide')}
                      className="rounded p-0.5 text-muted-foreground opacity-0 hover:text-destructive focus:opacity-100 group-hover:opacity-100"
                      onClick={(e) => { e.stopPropagation(); removeSlide(i) }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {text ?? (slide.text ? <span className="text-amber-500">{t('dialogs.dialogEditor.missing', { text: slide.text })}</span> : '')}
                  </p>
                  {(ids.length > 0 || (ends && (slide.answers?.length ?? 0) > 0)) && (
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {ids.length > 0 && `→ ${ids.join(', ')}`}{ids.length > 0 && ends && ' · '}{ends && (slide.answers?.length ?? 0) > 0 && t('dialogs.dialogEditor.eND').toLowerCase()}
                    </p>
                  )}
                </div>
              )
            })}
            <button
              type="button"
              onClick={addSlide}
              className="mt-1 flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
            >
              <Plus className="h-3 w-3" />
              {t('dialogs.dialogEditor.addSlide')}
            </button>
          </div>

          {/* min-h-0 is what makes the scrollbar appear: without it flex-1 keeps
              min-height:auto and the area grows past the dialog instead of scrolling. */}
          <ScrollArea className="min-h-0 min-w-0 flex-1">
            {selected ? (
              <div className="flex items-start gap-5 p-5">
                <div className="min-w-0 flex-1">
                  <SlideEditor
                    key={selectedIndex}
                    slide={selected}
                    slideIndex={selectedIndex}
                    dialogId={currentFlow.id}
                    localization={localization}
                    allSlideIds={allSlideIds}
                    onChange={(s) => updateSlide(selectedIndex, s)}
                    onWorkflowSlide={(s, after) => updateSlideAndAddAfter(selectedIndex, s, after)}
                  />
                </div>
                <div className="sticky top-0 w-72 shrink-0">
                  <SlidePreview slide={selected} localization={localization} />
                </div>
              </div>
            ) : (
              <p className="py-16 text-center text-sm text-muted-foreground">{t('dialogs.dialogEditor.noSlidesYetAddOne')}</p>
            )}
          </ScrollArea>
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-border bg-card px-6 py-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <PenLine className="h-3 w-3" />
            {t('dialogs.dialogEditor.saved')}
          </p>
          <Button data-skin-large onClick={closeDialogEditor}>{t('shared.done')}</Button>
        </div>
      </DraggableDialogContent>
    </Dialog>
  )
}
