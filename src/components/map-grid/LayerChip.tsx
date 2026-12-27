// A layer as a pill with its colour dot: a toggle in the Select row's "What to copy" strip, a plain label where it only lists what a copy carries.

import type { ReactNode } from 'react'

interface Props {
  color: string
  children: ReactNode
  /** Lit: the layer is on. */
  on?: boolean
  /** Makes the chip a toggle button; without it the chip is a label. */
  onClick?: () => void
  title?: string
  /** Looks switched off and unavailable, but stays clickable. */
  dim?: boolean
}

export function LayerChip({ color, children, on = true, onClick, title, dim }: Props) {
  const cls = `inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${on ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-muted/50 text-muted-foreground'} ${dim ? 'opacity-50' : ''}`
  const dot = <span className="h-2 w-2 shrink-0 rounded-full bg-border" style={{ background: on ? color : undefined }} aria-hidden />
  if (!onClick) return <span className={cls} title={title}>{dot}{children}</span>
  return <button type="button" aria-pressed={on} title={title} onClick={onClick} className={`${cls} hover:border-primary/60`}>{dot}{children}</button>
}
