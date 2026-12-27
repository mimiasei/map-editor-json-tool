// ─── The grid picker ─────────────────────────────────────────────────────────
// One way to choose a catalog entry in the custom hero, artifact, object and buff tools: a search field, optional group chips, and a
// paged grid of large cards (icon, name, one detail line) instead of a scrolling list. Paging rather than scrolling keeps every card
// in view at once. Arrow keys move between cards, Page Up/Down change the page, Enter chooses.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Check, ChevronLeft, ChevronRight, Search, Trash2, X } from '@/components/ui/icons'
import { CatalogIcon, thumbnailPath } from '@/lib/catalog/thumbnails'
import GameText, { plainGameText } from '@/components/common/GameText'
import type { EntityEntry } from '@/schema/entities'
import { cn } from '@/lib/utils'
import { ScreenTip } from '@/components/tree/HeroTip'

const COLUMNS = 4
const ROWS = 3
const PAGE_SIZE = COLUMNS * ROWS

interface GridPickerProps {
  entries: EntityEntry[]
  /** The id that is chosen now (highlighted, and its page opens first). */
  value: string
  onPick: (id: string) => void
  /** Shows a Remove button in the footer when there is a value to remove. */
  onRemove?: () => void
  /** Extra controls on the left of the footer (a level or min/max field). */
  footer?: ReactNode
  /** Called after a pick or a remove, to close the popover that holds the picker. */
  close?: () => void
  /** When the caller has its own search field (a combobox input), its text; the picker then hides its own. */
  query?: string
  placeholder?: string
  /** Show a chip row for the entries' `group`s when there are at least two. On by default. */
  groupChips?: boolean
  /** Lets the first card of an empty value be reached from the search field with the arrow keys. */
  autoFocusSearch?: boolean
  /** Replaces the card's icon (the specialization art). */
  iconFor?: (entry: EntityEntry) => ReactNode
  /** A game-style hover box for the card's icon: its title and body, or nothing. */
  tipFor?: (entry: EntityEntry) => { title: string; body: ReactNode; art?: string } | undefined
  /** The host (a dialog) draws its own close X. */
  hideClose?: boolean
}

export default function GridPicker({ entries, value, onPick, onRemove, footer, close, query: externalQuery, placeholder, groupChips = true, autoFocusSearch = true, iconFor, tipFor, hideClose }: GridPickerProps) {
  const { t } = useTranslation()
  const [ownQuery, setOwnQuery] = useState('')
  const query = externalQuery ?? ownQuery
  const [group, setGroup] = useState<string | null>(null)
  const [page, setPage] = useState(() => {
    const at = entries.findIndex((e) => e.id === value)
    return at >= 0 ? Math.floor(at / PAGE_SIZE) : 0
  })
  const [active, setActive] = useState(() => Math.max(0, entries.findIndex((e) => e.id === value)) % PAGE_SIZE)
  const searchRef = useRef<HTMLInputElement>(null)
  const [tip, setTip] = useState<{ id: string; rect: DOMRect } | null>(null)

  const groups = useMemo(() => {
    const seen = new Set<string>()
    for (const e of entries) if (e.group) seen.add(e.group)
    return groupChips && seen.size >= 2 ? [...seen].sort((a, b) => a.localeCompare(b)) : []
  }, [entries, groupChips])

  // The search also reads the card's line and the game text (tags stripped), so "mana" finds the artifacts and spells that mention it.
  const haystacks = useMemo(
    () => new Map(entries.map((e) => [e, `${e.label}\n${e.id}\n${e.detail ?? ''}\n${e.description ? plainGameText(e.description) : ''}`.toLowerCase()])),
    [entries],
  )
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return entries.filter((e) => (group === null || e.group === group) && (!q || haystacks.get(e)?.includes(q)))
  }, [entries, haystacks, query, group])

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)
  const activeIndex = Math.min(active, Math.max(0, visible.length - 1))

  // A new search or group starts again from the first page. Not on mount: the picker opens on the page of the chosen item.
  // Compared with the last values rather than skipping the first run: React's dev double-run of effects would otherwise reset the page.
  const lastFilter = useRef(`${query}\u0000${group}`)
  useEffect(() => {
    const key = `${query}\u0000${group}`
    if (key === lastFilter.current) return
    lastFilter.current = key
    setPage(0)
    setActive(0)
  }, [query, group])

  // A caller's own hover box wins; otherwise an entry that carries the game's text gets one with its icon enlarged beside it.
  const tipOf = (e: EntityEntry) =>
    tipFor?.(e) ?? (e.description ? { title: e.label, body: <GameText text={e.description} />, art: thumbnailPath(e.icon) ?? undefined } : undefined)

  const choose = (id: string) => {
    onPick(id)
    close?.()
  }

  const goPage = (next: number) => {
    setPage(Math.max(0, Math.min(pages - 1, next)))
    setActive(0)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const move = (delta: number) => {
      e.preventDefault()
      const next = activeIndex + delta
      if (next < 0) { if (safePage > 0) { setPage(safePage - 1); setActive(PAGE_SIZE - 1) } }
      else if (next >= visible.length) { if (safePage < pages - 1) { setPage(safePage + 1); setActive(0) } }
      else setActive(next)
    }
    if (e.key === 'ArrowRight') move(1)
    else if (e.key === 'ArrowLeft') move(-1)
    else if (e.key === 'ArrowDown') move(COLUMNS)
    else if (e.key === 'ArrowUp') move(-COLUMNS)
    else if (e.key === 'PageDown') { e.preventDefault(); goPage(safePage + 1) }
    else if (e.key === 'PageUp') { e.preventDefault(); goPage(safePage - 1) }
    else if (e.key === 'Enter' && visible[activeIndex]) { e.preventDefault(); choose(visible[activeIndex].id) }
  }

  return (
    <div className="flex flex-col gap-3" onKeyDown={externalQuery === undefined ? onKeyDown : undefined}>
      {/* With hideClose the dialog draws its own X in the top-right corner, so the search row leaves room for it. */}
      <div className={cn('flex items-center gap-2', hideClose && 'pr-8')}>
      {externalQuery === undefined ? (
        <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-background px-3 focus-within:border-primary">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <Input
            ref={searchRef}
            autoFocus={autoFocusSearch}
            value={ownQuery}
            onChange={(e) => setOwnQuery(e.target.value)}
            placeholder={placeholder ?? t('tree.heroEditorDialog.gameWindow.search')}
            className="h-8 border-0 bg-transparent p-0 text-sm shadow-none outline-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          />
          <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{t('common.gridPicker.count', { shown: filtered.length, total: entries.length })}</span>
        </div>
      ) : <div className="flex-1" />}
      {close && !hideClose && (
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={close} aria-label={t('ui.close')} title={t('ui.close')}>
          <X className="h-4 w-4" />
        </Button>
      )}
      </div>

      {groups.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {[null, ...groups].map((g) => (
            <button
              key={g ?? '__all'}
              type="button"
              onClick={() => setGroup(g)}
              className={cn('rounded-full border px-3 py-1 text-xs font-medium transition-colors', group === g ? 'border-primary bg-primary/15 text-primary' : 'border-border text-muted-foreground hover:bg-accent')}
            >
              {g ?? t('common.gridPicker.all')}
            </button>
          ))}
        </div>
      )}

      {visible.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t('tree.heroEditorDialog.gameWindow.noMatches')}</p>
      ) : (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${COLUMNS}, minmax(0, 1fr))` }} role="listbox">
          {visible.map((e, i) => {
            const selected = e.id === value
            return (
              <div
                key={e.id}
                tabIndex={-1}
                role="option"
                aria-selected={selected}
                // A picker with its own hover box does not also get the browser's tooltip.
                title={tipOf(e) ? undefined : e.detail ? `${e.label}\n${e.detail}` : e.label}
                onClick={() => choose(e.id)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'relative flex min-h-[150px] cursor-pointer flex-col items-center gap-1.5 rounded-xl border-2 px-2 py-2.5 text-center transition-colors',
                  // The chosen card is loud on purpose: a solid accent border, a glow and a tinted fill, so it is found at a glance.
                  selected ? 'border-primary bg-primary/20 shadow-[0_0_0_3px_hsl(var(--primary)/0.25),0_0_18px_hsl(var(--primary)/0.35)]' : 'border-border bg-card hover:bg-accent',
                  i === activeIndex && 'ring-2 ring-primary/60',
                )}
              >
                {selected && <span className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow"><Check className="h-4 w-4" /></span>}
                <span
                  className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-xl border border-border bg-muted/50"
                  onMouseEnter={tipOf(e) ? (ev) => setTip({ id: e.id, rect: ev.currentTarget.getBoundingClientRect() }) : undefined}
                  onMouseLeave={tipOf(e) ? () => setTip(null) : undefined}
                >
                  {iconFor ? iconFor(e) : <CatalogIcon size={48} iconId={e.icon} name={e.label} />}
                </span>
                <span className="line-clamp-2 w-full break-words text-xs font-semibold leading-tight">{e.label}</span>
                {e.detail && <span className="line-clamp-3 w-full whitespace-pre-line break-words text-[10px] leading-tight text-muted-foreground">{e.detail}</span>}
                {selected && onRemove && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-auto h-7 w-full gap-1.5 border-destructive/50 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={(ev) => {
                      ev.stopPropagation()
                      onRemove()
                      close?.()
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {t('mapGrid.mapGridSettingsDialog.remove')}
                  </Button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {tip && (() => {
        const entry = entries.find((x) => x.id === tip.id)
        const content = entry && tipOf(entry)
        return content ? <ScreenTip rect={tip.rect} title={content.title} art={content.art}>{content.body}</ScreenTip> : null
      })()}

      <div className="flex items-center gap-3 border-t border-border pt-3">
        {footer}
        <div className="flex flex-1 items-center justify-center gap-2">
          {pages > 1 && (
            <>
              <Button type="button" variant="outline" size="icon" className="h-8 w-8" disabled={safePage === 0} onClick={() => goPage(safePage - 1)} aria-label={t('common.gridPicker.previous')} title={t('common.gridPicker.previous')}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="min-w-12 text-center text-xs font-medium tabular-nums">{t('common.gridPicker.page', { page: safePage + 1, pages })}</span>
              <Button type="button" variant="outline" size="icon" className="h-8 w-8" disabled={safePage >= pages - 1} onClick={() => goPage(safePage + 1)} aria-label={t('common.gridPicker.next')} title={t('common.gridPicker.next')}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
