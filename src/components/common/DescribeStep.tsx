// ─── AI Map Setup, step 1: describe the map (Figma proposal A1-b "Describe first") ──────────────────────────────────
// The description used to sit behind a small "Open brief" link on the shape screen, so players made maps without ever seeing the AI part. It is now the first
// screen of the flow, with an explicit way to skip it. The plan itself is made when the map is created (MapFromImageView), so the painting can go with it.

import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ChevronRight, Info, Settings2 } from '@/components/ui/icons'
import type { PlanSession } from '@/components/common/MapPlanPanel'
import { MAX_PLAN_PROMPT_CHARS } from '@/lib/text-writer'
import { cn } from '@/lib/utils'

const K = 'common.mapFromImageDialog'
const P = 'common.generateRandomMapDialog.plan'
const F = `${P}.flow`
const INCLUDE = ['players', 'terrain', 'landmarks', 'win'] as const

export type SetupStep = 'describe' | 'shape'

/** The three steps above the screen: the first two can be clicked to go back, Create happens with the button at the bottom. */
export function SetupSteps({ current, onGo, disabled }: { current: SetupStep; onGo: (step: SetupStep) => void; disabled?: boolean }) {
  const { t } = useTranslation()
  const items: { id: SetupStep | 'create'; label: string }[] = [
    { id: 'describe', label: t(`${K}.stepDescribe`) },
    { id: 'shape', label: t(`${K}.stepShape`) },
    { id: 'create', label: t(`${K}.stepCreate`) },
  ]
  return (
    <nav className="flex items-center gap-2" aria-label={t(`${F}.stepsLabel`)}>
      {items.map((item, i) => {
        const on = item.id === current
        const cls = cn('rounded-md px-2.5 py-1 text-sm transition-colors', on ? 'bg-accent font-semibold text-accent-foreground' : 'text-muted-foreground')
        return (
          <span key={item.id} className="flex items-center gap-2">
            {i > 0 && <ChevronRight aria-hidden className="h-3.5 w-3.5 text-muted-foreground/60" />}
            {item.id === 'create' ? (
              <span className={cls}>{i + 1} {item.label}</span>
            ) : (
              <button type="button" className={cn(cls, !on && 'hover:text-foreground')} aria-current={on ? 'step' : undefined} disabled={disabled} onClick={() => onGo(item.id as SetupStep)}>{i + 1} {item.label}</button>
            )}
          </span>
        )
      })}
    </nav>
  )
}

export default function DescribeStep({ s, disabled }: { s: PlanSession; disabled?: boolean }) {
  const { t } = useTranslation()
  const { text, setText } = s
  // An example sentence goes on a line of its own, for the player to edit; it is added only once.
  const addPhrase = (phrase: string) => { if (!text.includes(phrase)) setText(text.trim() ? `${text.trimEnd()}\n${phrase}` : phrase) }
  return (
    <div className="mx-auto flex max-w-[760px] flex-col items-center gap-4 py-4 text-center">
      <p className="text-[11px] font-semibold tracking-[0.14em] text-primary">{t(`${K}.eyebrow`)}</p>
      <h1 className="text-4xl font-bold tracking-tight text-foreground">{t(`${K}.describeTitle`)}</h1>
      <p className="max-w-[640px] text-base text-muted-foreground">{t(`${K}.describeIntro`)}</p>
      <section className="flex w-full flex-col gap-3 rounded-2xl border border-border bg-card p-5 text-left">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold">{t(`${K}.descriptionCard`)}</h2>
          <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{t(`${F}.optional`)}</span>
        </div>
        <Label htmlFor="ai-setup-description" className="sr-only">{t(`${K}.descriptionCard`)}</Label>
        <Textarea
          id="ai-setup-description"
          value={text}
          maxLength={MAX_PLAN_PROMPT_CHARS}
          rows={9}
          className="min-h-52 resize-y rounded-xl border-primary/60 bg-card text-base leading-relaxed"
          placeholder={t(`${P}.placeholder`)}
          onChange={(e) => setText(e.target.value)}
          disabled={disabled || s.busy}
        />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">{t(`${K}.includeLabel`)}</span>
          {INCLUDE.map((id) => (
            <button key={id} type="button" disabled={disabled || s.busy} title={t(`${F}.include.${id}.phrase`)} onClick={() => addPhrase(t(`${F}.include.${id}.phrase`))} className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent/50 disabled:opacity-50">
              + {t(`${F}.include.${id}.title`)}
            </button>
          ))}
        </div>
        <div className="text-xs tabular-nums text-muted-foreground">{t(`${P}.characters`, { count: text.length })}</div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/50 px-4 py-3">
          <span className="inline-flex items-center gap-2 text-sm font-medium"><Info className="h-4 w-4 text-muted-foreground" />{t(`${F}.textService`)}</span>
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 bg-card" onClick={() => s.setSettingsOpen(true)}>
            <Settings2 className="h-4 w-4" />{t(`${F}.textServiceSettings`)}
          </Button>
        </div>
      </section>
    </div>
  )
}
