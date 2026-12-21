// Workflow templates (Figma screen L): picked after "Workflow template…" in an action list. Left, the templates; right, the action parameters
// the chosen one needs (the real parameter fields of ActionForm, so squad size, "pick from map" and the rest behave as everywhere) and a
// preview of what will be added. The dialog text is never touched: the user chose the slide by where they pressed the button.

import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Search } from '@/components/ui/icons'
import ActionForm from '@/components/actions/ActionForm'
import { ACTION_REGISTRY } from '@/schema/actions'
import type { Action } from '@/types/scenario'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { useWorkflowStore } from '@/store/useWorkflowStore'
import { needsSlide, WORKFLOW_TEMPLATES, type WorkflowResult, type WorkflowTemplate, type WorkflowTiming } from '@/lib/workflow-templates'
import { cn } from '@/lib/utils'

const P = 'actions.workflow.'

/** Where the dialog was opened from, so the preview can say which list the actions land in. */
export type WorkflowListKind = 'opens' | 'closes' | 'list'

export interface WorkflowContext {
  /** Identifies the list, so the draft in the store comes back to the right one after a map pick. */
  key: string
  apply: (result: WorkflowResult) => void
  /** A dialog slide: templates that write close actions or add an end slide are offered. */
  inSlide: boolean
  listKind: WorkflowListKind
  /** The slide continues to another slide or has answers, so no end slide can follow it. */
  endSlideBlocked?: boolean
  /** Id the new end slide will get. */
  newSlideId?: string
}

const describe = (a: Action): string => {
  const label = ACTION_REGISTRY[a.a]?.label ?? a.a
  const params = (a.p ?? []).filter((v) => v !== '')
  return [label, ...params].join(' · ')
}

export default function WorkflowTemplateDialog({ context, open, onOpenChange }: { context: WorkflowContext; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useTranslation()
  const picking = useViewBridgeStore((s) => s.pendingPick !== null)
  // The dialog steps aside while a node is picked on the map; the draft stays in the store.
  return (
    <Dialog open={open && !picking} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(760px,92vh)] w-[calc(100vw-2rem)] max-w-[1080px] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0">
        <DialogHeader className="space-y-1 px-6 py-4 text-left">
          <DialogTitle className="text-lg">{t(`${P}title`)}</DialogTitle>
          <DialogDescription>{t(`${P}subtitle`)}</DialogDescription>
        </DialogHeader>
        {open && <Body context={context} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function Body({ context, onClose }: { context: WorkflowContext; onClose: () => void }) {
  const { t } = useTranslation()
  const requestPick = useViewBridgeStore((s) => s.requestPick)
  const { templateId, drafts, timing, select, setDraft, setTiming } = useWorkflowStore()
  const [query, setQuery] = useState('')

  const offered = useMemo(
    () => WORKFLOW_TEMPLATES.filter((tpl) => context.inSlide || !needsSlide(tpl, tpl.hasTiming ? 'close' : 'now')),
    [context.inSlide],
  )
  const q = query.trim().toLowerCase()
  const shown = offered.filter((tpl) => !q || `${t(`${P}templates.${tpl.id}.name`)} ${t(`${P}templates.${tpl.id}.blurb`)}`.toLowerCase().includes(q))
  // A trigger list cannot take the "after the line" attack, so it is offered the "right away" form only when it is the only choice left.
  const template = offered.find((tpl) => tpl.id === templateId) ?? offered[0]
  const result = template.build(drafts, timing)

  const blocked = context.inSlide && result.endSlide.length > 0 && context.endSlideBlocked
  const missingFields = template.expose.flatMap((indexes, di) =>
    indexes
      .filter((pi) => ACTION_REGISTRY[drafts[di]?.a]?.params[pi]?.required && !(drafts[di]?.p?.[pi] ?? '').trim())
      .map((pi) => ({ di, pi, label: ACTION_REGISTRY[drafts[di].a].params[pi].label })),
  )
  const missing = missingFields.length > 0

  const pickFromMap = (di: number) => (paramIndex: number, kind: 'mapEntity' | 'hero' | 'node') => {
    const action = drafts[di]
    requestPick({
      kind,
      label: ACTION_REGISTRY[action.a]?.params[paramIndex]?.label ?? 'value',
      onResolve: (value) => {
        // Read the draft again: it may have changed while the map was open.
        const current = useWorkflowStore.getState().drafts[di]
        const p = [...(current.p ?? [])]
        p[paramIndex] = value
        setDraft(di, { ...current, p })
      },
    })
  }

  const chips = (tpl: WorkflowTemplate): string[] => {
    const r = tpl.build(tpl.draft(''), tpl.hasTiming ? 'close' : 'now')
    const labels = [...r.actions, ...r.onClose, ...r.endSlide].map((a) => ACTION_REGISTRY[a.a]?.label ?? a.a)
    return [...new Set(labels)]
  }

  const rows: { tag: string; text: string; indent?: boolean }[] = []
  const listTag = context.listKind === 'closes' ? 'tagCloses' : context.listKind === 'opens' ? 'tagOpens' : 'tagList'
  for (const a of result.actions) rows.push({ tag: t(`${P}${listTag}`), text: `+ ${describe(a)}` })
  for (const a of result.onClose) rows.push({ tag: t(`${P}tagCloses`), text: `+ ${describe(a)}` })
  if (result.endSlide.length > 0) {
    rows.push({ tag: t(`${P}tagNext`), text: t(`${P}nextNote`) })
    rows.push({ tag: t(`${P}tagNewSlide`), text: t(`${P}newSlideRow`, { id: context.newSlideId ?? 'fight' }) })
    for (const a of result.endSlide) rows.push({ tag: t(`${P}tagOpens`), text: `+ ${describe(a)}`, indent: true })
  }

  return (
    <>
      <div className="grid min-h-0 grid-cols-[400px_minmax(0,1fr)] border-t">
        <div className="space-y-2 overflow-y-auto bg-muted/40 p-4">
          <div className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 focus-within:border-primary">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(`${P}searchPlaceholder`)}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          {shown.length === 0 && <p className="px-1 pt-2 text-sm text-muted-foreground">{t(`${P}noResults`)}</p>}
          {shown.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => select(tpl.id)}
              className={cn(
                'w-full space-y-1.5 rounded-lg border px-3.5 py-3 text-left transition-colors',
                tpl.id === template.id ? 'border-primary bg-accent' : 'border-border bg-background hover:bg-muted/60',
              )}
            >
              <span className="block text-sm font-semibold">{t(`${P}templates.${tpl.id}.name`)}</span>
              <span className="block text-xs text-muted-foreground">{t(`${P}templates.${tpl.id}.blurb`)}</span>
              <span className="flex flex-wrap gap-1.5">
                {chips(tpl).map((c) => (
                  <span key={c} className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {c}
                  </span>
                ))}
                {tpl.build(tpl.draft(''), tpl.hasTiming ? 'close' : 'now').endSlide.length > 0 && (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{t(`${P}chipEndSlide`)}</span>
                )}
              </span>
            </button>
          ))}
          {!context.inSlide && <p className="px-1 pt-1 text-[11px] text-muted-foreground">{t(`${P}triggerNote`)}</p>}
        </div>

        <div className="space-y-4 overflow-y-auto border-l bg-background p-5">
          <div>
            <h3 className="text-base font-semibold">{t(`${P}setupTitle`, { name: t(`${P}templates.${template.id}.name`) })}</h3>
            <p className="text-xs text-muted-foreground">{t(`${P}setupHint`)}</p>
          </div>

          {template.expose.map((indexes, di) =>
            drafts[di] ? (
              <ActionForm
                key={`${template.id}-${di}`}
                action={drafts[di]}
                onChange={(a) => setDraft(di, a)}
                onRemove={() => undefined}
                presetParams={indexes}
                invalidParams={missingFields.filter((m) => m.di === di).map((m) => m.pi)}
                allowUnits
                onPickFromMap={pickFromMap(di)}
              />
            ) : null,
          )}

          {template.hasTiming && (
            <div className="space-y-1">
              <Label className="text-xs">{t(`${P}timingLabel`)}</Label>
              <Select value={timing} onValueChange={(v) => setTiming(v as WorkflowTiming)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="close">{t(`${P}timingClose`)}</SelectItem>
                  <SelectItem value="now">{t(`${P}timingNow`)}</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">{t(`${P}timingHint`)}</p>
            </div>
          )}

          <div className="space-y-2 border-t pt-4">
            <h4 className="text-sm font-semibold">{t(`${P}changesTitle`)}</h4>
            <div className="space-y-1.5 rounded-lg border bg-muted/30 p-3">
              {rows.map((r, i) => (
                <div key={i} className={cn('flex items-start gap-2 text-xs', r.indent && 'pl-6')}>
                  <span className="mt-px shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-muted-foreground">{r.tag}</span>
                  <span className="min-w-0 break-words">{r.text}</span>
                </div>
              ))}
              {result.endSlide.length > 0 && <p className="pt-1 text-[11px] text-muted-foreground">{t(`${P}whyTwoSlides`)}</p>}
            </div>
            {blocked && <p className="text-[11px] text-destructive">{t(`${P}blocked`)}</p>}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-end gap-3 border-t px-6 py-3">
        {missing && <p className="mr-auto text-xs text-destructive">{t(`${P}missing`, { fields: missingFields.map((m) => m.label).join(', ') })}</p>}
        <Button variant="outline" onClick={onClose}>
          {t('actions.actionPicker.cancel')}
        </Button>
        <Button
          disabled={blocked || missing}
          onClick={() => {
            context.apply(result)
            onClose()
          }}
        >
          {t(`${P}add`)}
        </Button>
      </div>
    </>
  )
}
