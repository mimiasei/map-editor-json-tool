// ─── Click-a-slot popovers of the hero window's "Game view" ──────────────────
// Every editable slot of HeroWindow opens one of these: either a searchable list of catalog entries (unit, artifact,
// skill, specialization) or a few plain controls (stat number, level, min/max). The slot itself is drawn by the caller
// from the game's sprites, so the trigger here is just a transparent button laid over it.

import { useState, type CSSProperties, type ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import GridPicker from '@/components/common/GridPicker'
import { useCatalogEntries } from '@/components/common/EntityCombobox'
import type { EntityCategory, EntityEntry } from '@/schema/entities'
import { HeroTipBox, useTip } from '@/components/tree/HeroTip'

interface HeroSlotPopoverProps {
  /** Where the invisible hit area sits (the slot's own box inside the window). */
  at: CSSProperties
  title: string
  /** The popover's body; call `close` to dismiss it. */
  children: (close: () => void) => ReactNode
  disabled?: boolean
  /** Popover width in px (the list pickers want more than a number box). */
  width?: number
  /** The game-style hover box shown instead of the browser's title tooltip. */
  tip?: { title?: string; body: ReactNode; place?: 'above' | 'below'; width?: number }
}

export function HeroSlotPopover({ at, title, children, disabled, width = 260, tip }: HeroSlotPopoverProps) {
  const [open, setOpen] = useState(false)
  const hover = useTip()
  return (
    <>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={tip ? undefined : title}
          aria-label={title}
          {...(tip ? hover.handlers : {})}
          disabled={disabled}
          className="rounded-md outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
          style={{ ...at, cursor: 'pointer', background: 'transparent', border: 0, padding: 0 }}
        />
      </PopoverTrigger>
      <PopoverContent className="p-3" style={{ width }} side="right" collisionPadding={12}>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
    {tip && hover.on && !open && <HeroTipBox at={at} place={tip.place} width={tip.width} title={tip.title}>{tip.body}</HeroTipBox>}
    </>
  )
}

interface EntityPickListProps {
  category?: EntityCategory
  /** A fixed list instead of a catalog category (the specialization choices). */
  entries?: EntityEntry[]
  value: string
  onPick: (id: string) => void
  onRemove?: () => void
  /** Extra controls under the list (min/max, level). */
  footer?: ReactNode
  /** Ids that are taken elsewhere and are left out (the slot's own `value` stays). */
  excludeIds?: string[]
  iconFor?: (entry: EntityEntry) => ReactNode
  tipFor?: (entry: EntityEntry) => { title: string; body: ReactNode; art?: string } | undefined
  close: () => void
}

export function EntityPickList({ category, entries, value, onPick, onRemove, footer, excludeIds, iconFor, tipFor, close }: EntityPickListProps) {
  const catalogEntries = useCatalogEntries(category ?? 'creature')
  const all = entries ?? (category ? catalogEntries : [])
  const list = excludeIds ? all.filter((e) => e.id === value || !excludeIds.includes(e.id)) : all
  return <GridPicker entries={list} value={value} onPick={onPick} onRemove={onRemove} footer={footer} close={close} iconFor={iconFor} tipFor={tipFor} />
}
