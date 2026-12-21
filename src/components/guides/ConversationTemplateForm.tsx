// Form of the "Conversation" quick template (New from Template). Layout from the Figma redesign (file "TSE – Template
// dialogs", screen E): the answer tree on the left, an in-game preview of the line being edited on the right.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Check, PenLine, Plus, X } from '@/components/ui/icons'
import { PortraitThumb } from '@/lib/catalog/thumbnails'
import { SpeakerCard, WhenFields } from '@/components/guides/TemplateFormParts'
import { whenParts } from '@/lib/message-template'
import {
  MAX_ANSWERS, MAX_DEPTH, lineAt, newAnswer, newLine, treeStats, updateLine,
  type ConvLine, type ConversationInput, type LinePath,
} from '@/lib/conversation-template'
import { cn } from '@/lib/utils'

const P = 'guides.templatePickerDialog.conversation.'

interface Props {
  value: ConversationInput
  onChange: (next: ConversationInput) => void
}

/** Follows `path` as far as the tree still has replies, so a stale selection falls back to the nearest line. */
function resolvePath(root: ConvLine, path: LinePath): LinePath {
  const out: LinePath = []
  let line = root
  for (const i of path) {
    const reply = line.answers[i]?.reply
    if (!reply) break
    out.push(i)
    line = reply
  }
  return out
}

const samePath = (a: LinePath, b: LinePath) => a.length === b.length && a.every((v, i) => v === b[i])

export default function ConversationTemplateForm({ value, onChange }: Props) {
  const { t } = useTranslation()
  const [whenOpen, setWhenOpen] = useState(false)
  const [selected, setSelected] = useState<LinePath>([])
  const set = (patch: Partial<ConversationInput>) => onChange({ ...value, ...patch })
  const update = (path: LinePath, fn: (line: ConvLine) => ConvLine) => set({ root: updateLine(value.root, path, fn) })
  const activePath = resolvePath(value.root, selected)
  const stats = treeStats(value.root)

  const renderLine = (line: ConvLine, path: LinePath, parentAnswer: string) => {
    const depth = path.length
    const active = samePath(path, activePath)
    return (
      <div
        className={cn('space-y-2.5 rounded-lg border bg-card p-3', active ? 'border-primary' : 'border-border')}
        // The innermost line gets the focus event last, so it wins when lines are nested.
        onFocusCapture={() => setSelected(path)}
      >
        <p className="flex items-baseline gap-2 text-xs">
          <span className="font-semibold">{depth === 0 ? t(`${P}openingLine`) : t(`${P}replyTitle`)}</span>
          <span className="truncate text-muted-foreground">
            {depth === 0 ? t(`${P}openingLineHint`) : t(`${P}replyTo`, { answer: parentAnswer || '…' })}
          </span>
        </p>
        <Textarea
          rows={2}
          value={line.text}
          onChange={(e) => update(path, (l) => ({ ...l, text: e.target.value }))}
          placeholder={t(`${P}linePlaceholder`)}
        />
        {line.answers.map((answer, i) => {
          // A reply adds one level; the cap stops the tree from outgrowing the editor.
          const canReply = depth + 1 < MAX_DEPTH
          const setReply = (reply: ConvLine | null) =>
            update(path, (l) => ({ ...l, answers: l.answers.map((a, k) => (k === i ? { ...a, reply } : a)) }))
          const endTalk = () => {
            if (answer.reply && hasContent(answer.reply) && !window.confirm(t(`${P}discardReply`))) return
            setReply(null)
          }
          return (
            <div key={answer.id} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-accent-foreground">{i + 1}</span>
                <Input
                  value={answer.text}
                  className="h-9 flex-1"
                  placeholder={t(`${P}answerPlaceholder`)}
                  onChange={(e) => update(path, (l) => ({ ...l, answers: l.answers.map((a, k) => (k === i ? { ...a, text: e.target.value } : a)) }))}
                />
                <div className="flex shrink-0 gap-0.5 rounded-md border border-border bg-muted p-0.5" role="group" aria-label={t(`${P}then`)}>
                  <button
                    type="button"
                    aria-pressed={!answer.reply}
                    onClick={endTalk}
                    className={cn('rounded px-2.5 py-1 text-xs font-medium', !answer.reply ? 'bg-primary text-primary-foreground' : 'hover:bg-background')}
                  >
                    {t(`${P}thenEnds`)}
                  </button>
                  <button
                    type="button"
                    aria-pressed={!!answer.reply}
                    disabled={!canReply}
                    title={canReply ? undefined : t(`${P}depthLimit`)}
                    onClick={() => !answer.reply && setReply(newLine())}
                    className={cn('rounded px-2.5 py-1 text-xs font-medium disabled:opacity-40', answer.reply ? 'bg-primary text-primary-foreground' : 'hover:bg-background')}
                  >
                    {t(`${P}thenReply`)}
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={t(`${P}removeAnswer`)}
                  onClick={() => update(path, (l) => ({ ...l, answers: l.answers.filter((_, k) => k !== i) }))}
                  className="shrink-0 rounded p-1 text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              {answer.reply && (
                <div className="ml-2.5 border-l-2 border-border pl-2.5">{renderLine(answer.reply, [...path, i], answer.text)}</div>
              )}
            </div>
          )
        })}
        {/* The opening line without answers is an error (validateConversation), so the hint is for replies only. */}
        {depth > 0 && line.answers.length === 0 && (
          <div className="space-y-1.5 rounded-md bg-amber-500/15 px-2.5 py-2">
            <p className="text-xs font-medium text-amber-600 dark:text-amber-400">{t(`${P}endsHere`)}</p>
            <button
              type="button"
              aria-pressed={value.openEditorOn === line.id}
              onClick={() => set({ openEditorOn: value.openEditorOn === line.id ? null : line.id })}
              className={cn(
                'flex items-center gap-1.5 rounded border px-2 py-1 text-xs font-medium',
                value.openEditorOn === line.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground hover:border-primary/50',
              )}
            >
              {value.openEditorOn === line.id ? <Check className="h-3 w-3" /> : <PenLine className="h-3 w-3" />}
              {value.openEditorOn === line.id ? t(`${P}openEditorSet`) : t(`${P}openEditorHere`)}
            </button>
          </div>
        )}
        {line.answers.length < MAX_ANSWERS && (
          <button
            type="button"
            onClick={() => update(path, (l) => ({ ...l, answers: [...l.answers, newAnswer()] }))}
            className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground"
          >
            <Plus className="h-3 w-3" />
            {t(`${P}addAnswer`)}
          </button>
        )}
      </div>
    )
  }

  // The preview shows the selected line, with the name of the answer that leads to it.
  const shown = lineAt(value.root, activePath)
  let previewHint = t(`${P}openingLine`)
  if (activePath.length > 0) {
    const parent = lineAt(value.root, activePath.slice(0, -1))
    previewHint = t(`${P}previewReply`, { answer: parent.answers[activePath[activePath.length - 1]].text || '…' })
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="space-y-3.5">
        <div className="rounded-lg border border-border bg-card p-3">
          <div className="flex items-center gap-2.5">
            <span className="text-sm font-medium">{t('guides.templatePickerDialog.message.whenToShow')}</span>
            <span className="flex-1 text-sm font-medium text-primary">{whenParts(value, t)}</span>
            <Button type="button" variant="outline" size="sm" onClick={() => setWhenOpen((o) => !o)}>
              {whenOpen ? t(`${P}whenDone`) : t(`${P}whenChange`)}
            </Button>
          </div>
          {whenOpen && (
            <div className="mt-3 border-t border-border pt-3">
              <WhenFields value={value} onChange={set} />
            </div>
          )}
        </div>
        <SpeakerCard value={value} onChange={set} hint={t(`${P}speakerHint`)} />
        <div className="space-y-0.5 pt-1">
          <p className="text-sm font-semibold">{t(`${P}treeTitle`)}</p>
          <p className="text-xs text-muted-foreground">{t(`${P}treeHint`)}</p>
        </div>
        {renderLine(value.root, [], '')}
        <p className="text-[11px] text-muted-foreground">{t(`${P}limits`, { answers: MAX_ANSWERS, depth: MAX_DEPTH })}</p>
      </div>

      <div className="space-y-2.5 md:sticky md:top-0 md:self-start">
        <p className="flex items-baseline gap-2 text-[11px]">
          <span className="font-semibold uppercase tracking-wider text-muted-foreground">{t(`${P}previewTitle`)}</span>
          <span className="truncate text-muted-foreground">{previewHint}</span>
        </p>
        {/* Fixed dark palette on purpose: it imitates the game's own dialog, not the editor theme. */}
        <div className="relative flex h-[22rem] flex-col justify-end overflow-hidden rounded-lg border border-border bg-gradient-to-br from-slate-800 to-slate-950 p-3">
          {value.portrait && value.icon && (
            <div className="absolute left-3 top-0 h-44 w-32 overflow-hidden">
              <PortraitThumb iconId={value.icon} name={value.speaker} size={128} height={176} />
            </div>
          )}
          {value.portrait && value.speaker.trim() && (
            <span className="relative mb-[-1px] w-fit rounded-t bg-[#b8a17f] px-3 py-0.5 text-xs font-semibold text-[#261a0f]">{value.speaker}</span>
          )}
          <div className="relative space-y-2 rounded-md border border-slate-600 bg-[#12172e] p-3">
            <p className={cn('whitespace-pre-wrap text-[13px] leading-[19px]', shown.text.trim() ? 'font-medium text-slate-100' : 'text-slate-500')}>
              {shown.text.trim() || t(`${P}previewEmpty`)}
            </p>
            {shown.answers.map((a) => (
              <p key={a.id} className="rounded bg-[#28305a] px-2 py-1.5 text-xs text-slate-200">{'▸ '}{a.text.trim() || '…'}</p>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">{t(`${P}previewNote`)}</p>
        <div className="rounded-lg border border-border bg-card px-3 py-2.5">
          <p className="text-sm font-medium">{t(`${P}stats`, { lines: stats.lines, answers: stats.answers, endings: stats.endings })}</p>
          <p className="text-xs text-muted-foreground">{t(`${P}statsHint`)}</p>
        </div>
      </div>
    </div>
  )
}

/** True when a reply (or anything below it) has text the user would lose. */
function hasContent(line: ConvLine): boolean {
  return !!line.text.trim() || line.answers.some((a) => !!a.text.trim() || (a.reply !== null && hasContent(a.reply)))
}
