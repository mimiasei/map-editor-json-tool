import { useState, useCallback, useEffect, useRef } from 'react'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import type { DialogFlow, DialogSlide, DialogAnswer } from '@/types/dialog'
import { RESULT_DIALOG_VALUES, AVATAR_POSITIONS } from '@/types/dialog'
import type { Action } from '@/types/scenario'
import type { DialogCondition } from '@/types/dialog'
import { Dialog, DialogTitle } from '@/components/ui/dialog'
import {
  DraggableDialogContent,
  DraggableDialogDragHandle,
} from '@/components/common/DraggableDialogContent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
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
import { Plus, Trash2, ChevronDown, ChevronRight, ArrowRight, AlertTriangle, PenLine, LayoutGrid } from '@/components/ui/icons'
import { useTranslation, Trans } from 'react-i18next'
import { avatarPositionName } from '@/lib/game-labels'

// ─── Helpers ────────────────────────────────────────────────────────────────────

function nextSlideId(slides: DialogSlide[]): string {
  if (slides.length === 0) return 'start'
  const nums = slides
    .map((s) => (s.id === 'start' ? 0 : parseInt(s.id, 10)))
    .filter((n) => !isNaN(n))
  const max = nums.length > 0 ? Math.max(...nums) : 0
  return String(max + 1)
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
  const locText = answer.text ? localization[answer.text] : undefined
  const openLocalizationFor = useScenarioStore((s) => s.openLocalizationFor)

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

  return (
    <div className="rounded border border-border bg-background p-2 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground shrink-0">{t('dialogs.dialogEditor.answerN', { n: answerIndex + 1 })}</span>
        <div className="flex-1 space-y-1">
          <Input
            value={answer.text}
            onChange={(e) => onChange({ ...answer, text: e.target.value })}
            placeholder={defaultAnswerTextSid(dialogId, slideIndex, answerIndex)}
            className="h-7 text-xs font-mono"
          />
          {answer.text && (
            <button
              type="button"
              onClick={() => openLocalizationFor(answer.text)}
              className="flex w-full items-center gap-1 text-left text-xs text-muted-foreground italic hover:text-foreground hover:not-italic"
              title={t('dialogs.dialogEditor.editThisTextInLocalization')}
            >
              <PenLine className="h-3 w-3 shrink-0 not-italic" />
              <span className="truncate">
                {locText || <span className="text-amber-500">{t('dialogs.dialogEditor.missingTranslationClickToAdd')}</span>}
              </span>
            </button>
          )}
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>

      {/* Where picking this answer leads */}
      <div className="space-y-1">
        <Label className="text-xs text-muted-foreground">{t('dialogs.dialogEditor.leadsTo')}</Label>
        <div className="flex items-center gap-4 text-xs">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              checked={isGoTo}
              onChange={() => setGoTarget(goTarget)}
              className="accent-primary"
            />
            {t('dialogs.dialogEditor.goToSlide')}
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="radio"
              checked={!isGoTo}
              onChange={() => setEndDialog(endBreak)}
              className="accent-primary"
            />
            {t('dialogs.dialogEditor.endDialog')}
          </label>
        </div>
        {isGoTo ? (
          <>
            <Input
              value={goTarget}
              onChange={(e) => setGoTarget(e.target.value)}
              placeholder={allSlideIds.find((id) => id !== slideId) ?? ''}
              className="h-7 text-xs font-mono"
              list={`answer-slides-${slideIndex}-${answerIndex}`}
            />
            <datalist id={`answer-slides-${slideIndex}-${answerIndex}`}>
              {allSlideIds
                .filter((id) => id !== slideId)
                .map((id) => (
                  <option key={id} value={id} />
                ))}
            </datalist>
          </>
        ) : (
          <label className="flex items-center gap-2 cursor-pointer">
            <Checkbox
              checked={endBreak}
              onCheckedChange={(checked) => setEndDialog(checked === true)}
            />
            <span className="text-xs">{t('dialogs.dialogEditor.interruptSubsequentGameLogicAfter')}</span>
          </label>
        )}

        {/* Secondary actions the guide allows alongside Go/End — rare in practice
            (unused in every real Fun and Graves answer) so kept low-profile. */}
        {restActions.length > 0 ? (
          <div className="space-y-1 pt-1">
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
          <button
            type="button"
            className="text-xs text-primary hover:underline"
            onClick={() => updateRestActions([{ a: 'Guide', p: [] }])}
          >
            {t('dialogs.dialogEditor.addGuideStoryCounterAction')}
          </button>
        )}
      </div>

      {/* Availability conditions — the game hides the answer when these fail */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Label className="text-xs text-muted-foreground">{t('dialogs.dialogEditor.requirements')}</Label>
          {(answer.requests?.length ?? 0) > 1 && (
            <LogicToggle
              value={answer.conditionsLogic}
              onChange={(conditionsLogic) => onChange({ ...answer, conditionsLogic })}
            />
          )}
        </div>
        <DialogConditionList
          conditions={answer.requests ?? []}
          onAdd={(pasted) =>
            onChange({
              ...answer,
              requests: [...(answer.requests ?? []), pasted ?? NEW_DIALOG_CONDITION()],
            })
          }
          onUpdate={(i, condition) => {
            const requests = [...(answer.requests ?? [])]
            requests[i] = condition
            onChange({ ...answer, requests })
          }}
          onRemove={(i) =>
            onChange({ ...answer, requests: (answer.requests ?? []).filter((_, j) => j !== i) })
          }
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
          onAdd={(pasted) =>
            onChange({ ...answer, mapActions: [...(answer.mapActions ?? []), pasted ?? NEW_MAP_ACTION()] })
          }
          onUpdate={(i, action) => {
            const mapActions = [...(answer.mapActions ?? [])]
            mapActions[i] = action
            onChange({ ...answer, mapActions })
          }}
          onRemove={(i) =>
            onChange({
              ...answer,
              mapActions: (answer.mapActions ?? []).filter((_, j) => j !== i),
            })
          }
        />
      </div>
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
  onRemove,
}: {
  slide: DialogSlide
  slideIndex: number
  dialogId: string
  localization: Record<string, string>
  allSlideIds: string[]
  onChange: (slide: DialogSlide) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  // The slide that was last open (or that a template asked for) opens again after the editor hid itself for a map pick.
  const focusSlide = useScenarioStore((s) => s.dialogEditorFocusSlide)
  const isFocus = !!slide.id && slide.id === focusSlide
  const [open, setOpen] = useState(slideIndex === 0 || isFocus)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Only on mount: the focus slide has just been opened for the user, so bring it into view.
    if (isFocus) rootRef.current?.scrollIntoView({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const catalog = useCatalogStore((s) => s.catalog)
  const locText = slide.text ? localization[slide.text] : undefined
  const hasIssues = slide.text && !localization[slide.text]

  const speakerSuggestions = (catalog?.speakerTitles ?? []).map((st) => ({
    value: st.sid,
    label: st.name,
  }))

  // Fields hidden behind "Advanced" that are already set — surfaced in the summary
  // so nothing silently disappears from view.
  // ── Speaker label ───────────────────────────────────────────────────────────
  // The name above the dialog text comes from title.sid's localization token, and
  // is independent of the portrait — so a hero's portrait can speak under any name.
  // Renaming only works with a SID of your own: the engine ignores map overrides of
  // its own tokens (tested: redefining "dungeon_hero_5" leaves the hero as Mouaren).
  const setLocalizationToken = useScenarioStore((s) => s.setLocalizationToken)
  const openLocalizationFor = useScenarioStore((s) => s.openLocalizationFor)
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
    slide.closeMapActions?.length ? 'close actions' : null,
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

  const updateMapAction = (i: number, action: Action) => {
    const mapActions = [...(slide.mapActions ?? [])]
    mapActions[i] = action
    onChange({ ...slide, mapActions })
  }

  return (
    <div ref={rootRef} className="rounded-md border border-border bg-card">
      {/* Header row */}
      <div
        className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-accent/50"
        onClick={() => {
          if (!open && slide.id) useScenarioStore.getState().setDialogEditorFocusSlide(slide.id)
          setOpen((v) => !v)
        }}
      >
        {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
        <span className="font-mono text-xs font-semibold text-primary">{slide.id || t('dialogs.dialogEditor.noId')}</span>
        {slide.text && (
          <span className="text-xs text-muted-foreground truncate flex-1">
            {locText ? locText : <span className="text-amber-500">{t('dialogs.dialogEditor.missing', { text: slide.text })}</span>}
          </span>
        )}
        {hasIssues && <Badge variant="secondary" className="text-amber-500 text-xs">!</Badge>}
        {(slide.avatars?.length ?? 0) > 0 && (
          <Badge variant="secondary" className="text-xs shrink-0">
            {t('dialogs.dialogEditor.avatarCount', { count: slide.avatars!.length })}
          </Badge>
        )}
        {flowMode === 'end' && <Badge variant="secondary" className="text-xs">{t('dialogs.dialogEditor.eND')}</Badge>}
        {flowMode === 'answers' && (
          <Badge variant="secondary" className="text-xs">{t('dialogs.dialogEditor.choiceCount', { count: slide.answers?.length ?? 0 })}</Badge>
        )}
        {flowMode === 'next' && slide.next && (
          <span className="text-xs text-muted-foreground flex items-center gap-0.5">
            <ArrowRight className="h-3 w-3" /> {slide.next}
          </span>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-6 ml-auto shrink-0 text-muted-foreground hover:text-destructive"
          onClick={(e) => { e.stopPropagation(); onRemove() }}
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      </div>

      {open && (
        <div className="px-3 pb-3 space-y-3 border-t border-border pt-3">
          {/* Slide ID + Text SID */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">{t('dialogs.dialogEditor.slideID')}</Label>
              <Input
                value={slide.id}
                onChange={(e) => onChange({ ...slide, id: e.target.value })}
                className="h-7 text-xs font-mono"
                placeholder={t('dialogs.dialogEditor.start')}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t('dialogs.dialogEditor.textSID')}</Label>
              <Input
                value={slide.text ?? ''}
                onChange={(e) => onChange({ ...slide, text: e.target.value || undefined })}
                className="h-7 text-xs font-mono"
                placeholder={defaultTextSid(dialogId, slideIndex)}
              />
            </div>
          </div>

          {/* Loc preview — clickable straight into Localization instead of requiring
              More menu -> Localization and a manual search for the SID. */}
          {slide.text && (
            <button
              type="button"
              onClick={() => openLocalizationFor(slide.text!)}
              className="flex w-full items-center gap-1.5 rounded border-l-2 border-border pl-2 py-0.5 text-left text-xs text-muted-foreground italic hover:border-primary hover:text-foreground hover:not-italic"
              title={t('dialogs.dialogEditor.editThisTextInLocalization')}
            >
              <PenLine className="h-3 w-3 shrink-0 not-italic" />
              <span className="truncate">
                {locText || <span className="text-amber-500">{t('dialogs.dialogEditor.missingTranslationClickToAdd')}</span>}
              </span>
            </button>
          )}

          {/* Character vs Narrator */}
          <div className="space-y-1">
            <Label className="text-xs">{t('dialogs.dialogEditor.dialogType')}</Label>
            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={hasSpeaker}
                  onChange={() => onChange({ ...slide, title: { sid: '', position: defaultTitlePosition() } })}
                  className="accent-primary"
                />
                {t('dialogs.dialogEditor.character')}
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={!hasSpeaker}
                  onChange={() => {
                    // Clear the speaker's own portrait too — otherwise it keeps showing
                    // in the avatar strip below even though "no speaker" was chosen.
                    const oldPos = slide.title?.position
                    const avatars =
                      oldPos != null ? speakerAvatars.filter((a) => a.position !== oldPos) : slide.avatars
                    onChange({ ...slide, title: undefined, avatars })
                  }}
                  className="accent-primary"
                />
                {t('dialogs.dialogEditor.narrator')}
              </label>
            </div>
            {!hasSpeaker && (
              <p className="text-[10px] text-muted-foreground">
                {t('dialogs.dialogEditor.plainInformationalTextNoSpeaker')}
              </p>
            )}
          </div>

          {/* Title / Speaker */}
          {hasSpeaker && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <Label className="text-xs">{t('dialogs.dialogEditor.speakerSIDTitleSid')}</Label>
                  <FieldInfo text={t('dialogs.dialogEditor.theLocalizationTokenIdFor')} />
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <AssetCombobox
                      value={titleSid}
                      onChange={(sid) =>
                        onChange({
                          ...slide,
                          title: sid ? { ...(slide.title ?? {}), sid } : undefined,
                        })
                      }
                      suggestions={speakerSuggestions}
                      placeholder={t('dialogs.dialogEditor.dialogueTitleHeroDungeon')}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0 gap-1 px-2 text-xs"
                    onClick={() => setSpeakerPickerOpen(true)}
                    disabled={!heroesLoaded}
                    title={
                      heroesLoaded
                        ? t('dialogs.dialogEditor.browsePortraitsToNameThis')
                        : t('dialogs.dialogEditor.loadCoreZipViaGame')
                    }
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    {t('dialogs.dialogEditor.portraits')}
                  </Button>
                  <FieldInfo text={t('dialogs.dialogEditor.opensAVisualBrowserOf')} />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-1">
                  <Label className="text-xs">
                    {t('dialogs.dialogEditor.speakerName')}
                    <span className="ml-1 text-muted-foreground/70">{t('dialogs.dialogEditor.shownInGame')}</span>
                  </Label>
                  <FieldInfo text={t('dialogs.dialogEditor.theTextShownAboveThe')} />
                </div>
                <Input
                  value={speakerName}
                  onChange={(e) => onSpeakerNameChange(e.target.value)}
                  className="h-7 text-xs"
                  placeholder={isBuiltInSpeaker ? t('dialogs.dialogEditor.fromTheBaseGame') : t('dialogs.dialogEditor.mouaren')}
                  disabled={isBuiltInSpeaker}
                />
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
                <button
                  type="button"
                  className="shrink-0 font-medium underline underline-offset-2 hover:no-underline"
                  onClick={useCustomSpeakerSid}
                >
                  {t('dialogs.dialogEditor.useACustomName')}
                </button>
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">{t('dialogs.dialogEditor.speakerPosition')}</Label>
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
                  <SelectTrigger className="h-7 text-xs">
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

            <label
              className={`flex items-center gap-2 ${
                titleSid && slide.title?.position != null ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
              }`}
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
          )}

          <HeroPickerDialog
            open={speakerPickerOpen}
            onOpenChange={setSpeakerPickerOpen}
            mode="portrait"
            title={t('dialogs.dialogEditor.chooseAPortraitToName')}
            onSelect={(entry) => pickSpeakerPortrait(entry.name, entry.icon)}
          />

          {/* Flow mode */}
          <div className="space-y-2">
            <Label className="text-xs">{t('dialogs.dialogEditor.flow')}</Label>
            <div className="flex items-center gap-4 text-sm">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={flowMode === 'next'}
                  onChange={() => switchFlowMode('next')}
                  className="accent-primary"
                />
                {t('dialogs.dialogEditor.nextSlide')}
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={flowMode === 'end'}
                  onChange={() => switchFlowMode('end')}
                  className="accent-primary"
                />
                {t('dialogs.dialogEditor.endDialog')}
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={flowMode === 'answers'}
                  onChange={addAnswer}
                  className="accent-primary"
                />
                {t('dialogs.dialogEditor.playerChoices')}
              </label>
            </div>

            {flowMode === 'next' && (
              <div className="space-y-1">
                <Label className="text-xs">{t('dialogs.dialogEditor.nextSlideID')}</Label>
                <Input
                  value={slide.next ?? ''}
                  onChange={(e) => onChange({ ...slide, next: e.target.value || undefined })}
                  className="h-7 text-xs font-mono"
                  placeholder={allSlideIds.find((id) => id !== slide.id) ?? ''}
                  list={`slides-${slide.id}`}
                />
                <datalist id={`slides-${slide.id}`}>
                  {allSlideIds
                    .filter((id) => id !== slide.id)
                    .map((id) => (
                      <option key={id} value={id} />
                    ))}
                </datalist>
              </div>
            )}
          </div>

          {/* Answers */}
          {flowMode === 'answers' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs">{t('dialogs.dialogEditor.playerChoices')}</Label>
                <Button variant="ghost" size="sm" className="h-6 text-xs gap-1" onClick={addAnswer}>
                  <Plus className="h-3 w-3" /> {t('dialogs.dialogEditor.addChoice')}
                </Button>
              </div>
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
            </div>
          )}

          {/* Map actions */}
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">
              {t('dialogs.dialogEditor.mapActions')}
              <span className="ml-1 text-muted-foreground/70">
                {t('dialogs.dialogEditor.fireWhenTheSlideOpens')}
              </span>
            </Label>
            <ActionList
              actions={slide.mapActions ?? []}
              typeFilter={(t) => !isStoryCounterType(t)}
              onAdd={(pasted) => onChange({ ...slide, mapActions: [...(slide.mapActions ?? []), pasted ?? { a: 'Dialog', p: [''] }] })}
              onUpdate={(i, action) => updateMapAction(i, action)}
              onRemove={(i) => onChange({ ...slide, mapActions: (slide.mapActions ?? []).filter((_, j) => j !== i) })}
            />
          </div>

          {/* invokeOnlyActions */}
          <div className="flex items-center gap-2">
            <Checkbox
              id={`invoke-only-${slide.id}`}
              checked={slide.invokeOnlyActions ?? false}
              onCheckedChange={(v) =>
                onChange({ ...slide, invokeOnlyActions: !!v || undefined })
              }
            />
            <Label htmlFor={`invoke-only-${slide.id}`} className="text-xs">
              {t('dialogs.dialogEditor.invokeOnlyActionsSilentSlide')}
            </Label>
          </div>

          {/* ── Advanced ───────────────────────────────────────────────────── */}
          <div className="rounded border border-border/60">
            <button
              type="button"
              className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-accent/40"
              onClick={() => setAdvancedOpen((v) => !v)}
            >
              {advancedOpen ? (
                <ChevronDown className="h-3 w-3 shrink-0" />
              ) : (
                <ChevronRight className="h-3 w-3 shrink-0" />
              )}
              <span className="text-xs text-muted-foreground">{t('common.generateRandomMapDialog.advanced')}</span>
              {!advancedOpen && advancedInUse.length > 0 && (
                <span className="truncate text-[10px] text-muted-foreground/70">
                  {advancedInUse.join(', ')}
                </span>
              )}
            </button>

            {advancedOpen && (
              <div className="space-y-3 border-t border-border/60 p-2">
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
                      onChange={(e) =>
                        onChange({ ...slide, notification: e.target.value || undefined })
                      }
                      className="h-7 text-xs font-mono"
                      placeholder={t('dialogs.dialogEditor.start')}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">{t('dialogs.dialogEditor.durationSeconds')}</Label>
                    <Input
                      type="number"
                      value={slide.notificationDuration ?? ''}
                      onChange={(e) =>
                        onChange({
                          ...slide,
                          notificationDuration: e.target.value
                            ? parseInt(e.target.value)
                            : undefined,
                        })
                      }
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
                      onValueChange={(v) =>
                        onChange({ ...slide, resultDialog: v === 'unset' ? undefined : v })
                      }
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unset" className="text-xs">
                          {t('dialogs.dialogEditor.notSet')}
                        </SelectItem>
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
                        onCheckedChange={(v) =>
                          onChange({ ...slide, showAnimationsImmediately: !!v || undefined })
                        }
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
                    onChange={(avatars) =>
                      onChange({ ...slide, avatars: avatars.length > 0 ? avatars : undefined })
                    }
                    speakerPosition={slide.title?.position}
                    onSpeakerPositionChange={(position) =>
                      onChange({
                        ...slide,
                        title: { sid: titleSid || defaultTitleSid(dialogId, slideIndex), position },
                      })
                    }
                  />
                </div>

                {/* Play conditions */}
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Label className="text-xs">
                      {t('dialogs.dialogEditor.playConditions')}
                      <span className="ml-1 text-muted-foreground/70">
                        {t('dialogs.dialogEditor.slideIsSkippedWhenThese')}
                      </span>
                    </Label>
                    {(slide.dialogPlayConditions?.length ?? 0) > 1 && (
                      <LogicToggle
                        value={slide.conditionsLogic}
                        onChange={(conditionsLogic) => onChange({ ...slide, conditionsLogic })}
                      />
                    )}
                  </div>
                  <DialogConditionList
                    conditions={slide.dialogPlayConditions ?? []}
                    onAdd={(pasted) =>
                      onChange({
                        ...slide,
                        dialogPlayConditions: [
                          ...(slide.dialogPlayConditions ?? []),
                          pasted ?? NEW_DIALOG_CONDITION(),
                        ],
                      })
                    }
                    onUpdate={(i, condition) => {
                      const dialogPlayConditions = [...(slide.dialogPlayConditions ?? [])]
                      dialogPlayConditions[i] = condition
                      onChange({ ...slide, dialogPlayConditions })
                    }}
                    onRemove={(i) =>
                      onChange({
                        ...slide,
                        dialogPlayConditions: (slide.dialogPlayConditions ?? []).filter(
                          (_, j) => j !== i,
                        ),
                      })
                    }
                  />
                </div>

                {/* Global actions on show — the restricted Guide/StoryCounter vocabulary */}
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    {t('dialogs.dialogEditor.globalActions')}
                    <span className="ml-1 text-muted-foreground/70">
                      {t('dialogs.dialogEditor.guideStoryCountersOnlyFire')}
                    </span>
                  </Label>
                  <ActionList
                    actions={slide.actions ?? []}
                    typeFilter={isRestrictedDialogActionType}
                    onAdd={(pasted) =>
                      onChange({
                        ...slide,
                        actions: [...(slide.actions ?? []), pasted ?? { a: 'StoryCounterPlus', p: [] }],
                      })
                    }
                    onUpdate={(i, action) => {
                      const actions = [...(slide.actions ?? [])]
                      actions[i] = action
                      onChange({ ...slide, actions })
                    }}
                    onRemove={(i) =>
                      onChange({
                        ...slide,
                        actions: (slide.actions ?? []).filter((_, j) => j !== i),
                      })
                    }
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
                    onAdd={(pasted) =>
                      onChange({
                        ...slide,
                        closeActions: [...(slide.closeActions ?? []), pasted ?? { a: 'StoryCounterPlus', p: [] }],
                      })
                    }
                    onUpdate={(i, action) => {
                      const closeActions = [...(slide.closeActions ?? [])]
                      closeActions[i] = action
                      onChange({ ...slide, closeActions })
                    }}
                    onRemove={(i) =>
                      onChange({
                        ...slide,
                        closeActions: (slide.closeActions ?? []).filter((_, j) => j !== i),
                      })
                    }
                  />
                </div>

                {/* Map actions on close — general vocabulary, Story Counters excluded */}
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    {t('dialogs.dialogEditor.mapActionsOnClose')}
                    <span className="ml-1 text-muted-foreground/70">
                      {t('dialogs.dialogEditor.storyCountersGoInGlobal')}
                    </span>
                  </Label>
                  <ActionList
                    actions={slide.closeMapActions ?? []}
                    typeFilter={(t) => !isStoryCounterType(t)}
                    onAdd={(pasted) =>
                      onChange({
                        ...slide,
                        closeMapActions: [...(slide.closeMapActions ?? []), pasted ?? NEW_MAP_ACTION()],
                      })
                    }
                    onUpdate={(i, action) => {
                      const closeMapActions = [...(slide.closeMapActions ?? [])]
                      closeMapActions[i] = action
                      onChange({ ...slide, closeMapActions })
                    }}
                    onRemove={(i) =>
                      onChange({
                        ...slide,
                        closeMapActions: (slide.closeMapActions ?? []).filter((_, j) => j !== i),
                      })
                    }
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main DialogEditor ───────────────────────────────────────────────────────────

export default function DialogEditor() {
  const { t } = useTranslation()
  const {
    dialogEditorOpenId,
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
  }

  const updateSlide = (i: number, slide: DialogSlide) => {
    const slides = [...currentFlow.slides]
    slides[i] = slide
    updateFlow({ slides })
  }

  const removeSlide = (i: number) => {
    updateFlow({ slides: currentFlow.slides.filter((_, j) => j !== i) })
  }

  const allSlideIds = currentFlow.slides.map((s) => s.id)

  return (
    <Dialog open={!!id && !picking} onOpenChange={(open) => !open && closeDialogEditor()}>
      <DraggableDialogContent
        className="p-0 gap-0 overflow-hidden"
        defaultWidth={900}
        defaultHeight={700}
        minWidth={560}
        minHeight={400}
        storageKey="dialog-editor"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {/* Header — the drag handle. pr-10 keeps the Dialog ID input clear of the
            close button the draggable content renders at right-4 top-3.5. */}
        <DraggableDialogDragHandle className="px-6 pt-6 pb-3 pr-10 border-b border-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex-1 space-y-1">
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
                    useScenarioStore.getState().openDialogEditor(newId)
                  }
                }}
                className="font-mono h-8"
                placeholder={t('dialogs.dialogEditor.myMapIntro')}
              />
            </div>
            <DialogTitle className="sr-only">{t('dialogs.dialogEditor.dialogEditor')}</DialogTitle>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {t('dialogs.dialogEditor.fileLabel')} <code>{t('dialogs.dialogEditor.dBDialogsDialogsCustomMaps', { id: currentFlow.id })}</code>
          </p>
        </DraggableDialogDragHandle>

        {/* min-h-0 is what makes the scrollbar appear: without it flex-1 keeps
            min-height:auto and the area grows past the dialog instead of scrolling. */}
        <ScrollArea className="flex-1 min-h-0 px-6">
          <div className="py-4 space-y-3">
            {currentFlow.slides.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                {t('dialogs.dialogEditor.noSlidesYetAddOne')}
              </p>
            )}
            {currentFlow.slides.map((slide, i) => (
              <SlideEditor
                key={i}
                slide={slide}
                slideIndex={i}
                dialogId={currentFlow.id}
                localization={localization}
                allSlideIds={allSlideIds}
                onChange={(s) => updateSlide(i, s)}
                onRemove={() => removeSlide(i)}
              />
            ))}
          </div>
        </ScrollArea>

        <div className="px-6 py-3 border-t border-border shrink-0">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={addSlide}>
            <Plus className="h-3.5 w-3.5" /> {t('dialogs.dialogEditor.addSlide')}
          </Button>
        </div>
      </DraggableDialogContent>
    </Dialog>
  )
}
