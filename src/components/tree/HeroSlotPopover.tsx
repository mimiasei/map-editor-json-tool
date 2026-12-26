// ─── Click-a-slot popovers of the hero window's "Game view" ──────────────────
// Every editable slot of HeroWindow opens one of these: either a searchable list of catalog entries (unit, artifact,
// skill, specialization) or a few plain controls (stat number, level, min/max). The slot itself is drawn by the caller
// from the game's sprites, so the trigger here is just a transparent button laid over it.

import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Button } from '@/components/ui/button'
import { Trash2 } from '@/components/ui/icons'
import { CatalogIcon } from '@/lib/catalog/thumbnails'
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
      <PopoverContent className="p-2" style={{ width }} side="right" collisionPadding={12}>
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
  close: () => void
}

export function EntityPickList({ category, entries, value, onPick, onRemove, footer, close }: EntityPickListProps) {
  const { t } = useTranslation()
  const catalogEntries = useCatalogEntries(category ?? 'creature')
  const list = entries ?? (category ? catalogEntries : [])
  return (
    <div className="space-y-2">
      <Command className="rounded-md border">
        <CommandInput placeholder={t('tree.heroEditorDialog.gameWindow.search')} />
        <CommandList className="max-h-64">
          <CommandEmpty>{t('tree.heroEditorDialog.gameWindow.noMatches')}</CommandEmpty>
          {list.map((e) => (
            <CommandItem
              key={e.id}
              value={`${e.label} ${e.id}`}
              onSelect={() => {
                onPick(e.id)
                close()
              }}
              className={e.id === value ? 'bg-accent' : undefined}
            >
              <CatalogIcon size={20} iconId={e.icon} name={e.label} className="mr-2" />
              <span className="truncate">{e.label}</span>
            </CommandItem>
          ))}
        </CommandList>
      </Command>
      {footer}
      {onRemove && value && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-full justify-start gap-1 text-xs text-muted-foreground hover:text-destructive"
          onClick={() => {
            onRemove()
            close()
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          {t('mapGrid.mapGridSettingsDialog.remove')}
        </Button>
      )}
    </div>
  )
}
