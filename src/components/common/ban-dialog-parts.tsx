// Pieces the Spell and Artifact ban selectors share (RMG banned-sid pickers).

import { X } from '@/components/ui/icons'

/** A set with `value` added or removed. */
export function toggled<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  return next
}

/** The ban box: empty, or a muted red X when banned (a ban reads better as an X than a checkmark). */
export function BanMark({ banned }: { banned: boolean }) {
  return (
    <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${banned ? 'border-destructive/60 bg-destructive/10' : 'border-input'}`}>
      {banned && <X className="h-3 w-3 text-destructive/70" strokeWidth={3} />}
    </span>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`text-[11px] px-2 py-0.5 rounded border transition-colors ${
        on ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-muted-foreground line-through hover:bg-accent/50'
      }`}
    >
      {children}
    </button>
  )
}

export function ChipRow({ label, wrap, children }: { label: string; wrap?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex items-center gap-1.5 ${wrap ? 'flex-wrap' : ''}`}>
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

export const tabClass = (active: boolean) =>
  `flex items-center gap-1.5 px-3 py-1.5 text-xs border-b-2 -mb-px whitespace-nowrap transition-colors ${
    active ? 'border-primary text-foreground font-medium' : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-accent/40'
  }`

export const countBadge = (banned: number, total: number) => (
  <span className={`rounded px-1 text-[10px] tabular-nums ${banned > 0 ? 'bg-destructive/15 text-destructive' : 'bg-muted text-muted-foreground'}`}>
    {banned}/{total}
  </span>
)
