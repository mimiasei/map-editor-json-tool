// ─── Small building blocks of the Generate Random Map window ─────────────────
// Cards, switch rows, value chips and link rows in the look of the Figma mockups (theme tokens only). Kept apart from the dialog, which is
// mostly state and handlers.

import type { ReactNode } from 'react'
import FieldInfo from '@/components/common/FieldInfo'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { ArrowRight02 } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

export function RmgCard({ title, hint, children, className }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border border-border bg-card p-5', className)}>
      <h2 data-skin-display className="text-xl font-bold tracking-tight text-foreground">{title}</h2>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  )
}

export function RmgSwitchRow({ id, label, info, checked, onChange, disabled }: { id: string; label: string; info?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={cn('flex items-center justify-between gap-2 rounded-lg border px-3 py-2', checked ? 'border-primary/30 bg-accent/60' : 'border-border bg-background/60')}>
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id} className="text-sm font-normal">{label}</Label>
        {info && <FieldInfo text={info} />}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  )
}

export function RmgChip({ children }: { children: ReactNode }) {
  return <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-semibold tabular-nums text-primary">{children}</span>
}

/** A labelled slider with its exact value in a chip. */
export function RmgSliderField({ label, info, chip, children }: { label: string; info?: string; chip: string; children: ReactNode }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Label className="text-sm font-medium">{label}</Label>
          {info && <FieldInfo text={info} />}
        </div>
        <RmgChip>{chip}</RmgChip>
      </div>
      {children}
    </div>
  )
}

/** A bordered row that opens something: icon, title, one line, arrow. */
export function RmgLinkRow({ icon, title, text, onClick, disabled }: { icon: ReactNode; title: string; text: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="flex w-full items-center gap-3 rounded-lg border border-border bg-background/60 px-3 py-2.5 text-left transition-colors hover:bg-accent/40 disabled:opacity-50 [&_svg]:h-4 [&_svg]:w-4">
      <span className="text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{text}</span>
      </span>
      <ArrowRight02 className="text-muted-foreground" />
    </button>
  )
}
