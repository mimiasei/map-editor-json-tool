// The one place an action type is chosen (designed in Figma, screens H, I and J of "TSE – Template dialogs redesign"): search that also reads
// the plain descriptions, the five most used actions, recent ones, the categories, and a detail pane that explains the highlighted action.
// Replaces the grouped dropdown in ActionForm and the small search popover of the trigger builder.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { ACTION_CATEGORIES, ACTION_LIST } from '@/schema/actions'
import type { ActionDef } from '@/schema/actions'
import { formatActionSentence, getActionCategoryIcon, getRecentTypes, recordRecentType } from '@/lib/trigger-visual'
import { TOP_ACTION_TYPES, searchActions, splitByWords } from '@/lib/action-picker'
import { useTooltips } from '@/hooks/useGuideData'
import { Clock, List, Search, Sparkles, X } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

const P = 'actions.actionPicker.'
export const CUSTOM_ACTION_TYPE = '__custom__'

export interface SuggestedActions {
  heading: string
  items: { type: string; paramIndex?: number }[]
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The action type that is chosen now: it opens selected. */
  current?: string
  onPick: (type: string, prefillParamIndex?: number) => void
  /** A list that accepts only some actions (a dialog's "Global" lists) offers only those. */
  typeFilter?: (type: string) => boolean
  hiddenTypes?: ReadonlySet<string>
  /** Adds the link for an action type the editor does not know; picking it reports CUSTOM_ACTION_TYPE. */
  allowCustom?: boolean
  /** Verbs for a selected map object, shown above everything else. */
  suggested?: SuggestedActions
}

interface Item extends ActionDef {
  blurb: string
  paramIndex?: number
}

type Section = 'suggested' | 'top' | 'recent' | string

export default function ActionPickerDialog({ open, onOpenChange, ...rest }: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(720px,92vh)] w-[calc(100vw-2rem)] max-w-[1040px] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0">
        <DialogHeader className="space-y-1 px-6 py-4 text-left">
          <DialogTitle className="text-lg">{t(`${P}title`)}</DialogTitle>
          <DialogDescription>{t(`${P}subtitle`)}</DialogDescription>
        </DialogHeader>
        {open && <PickerBody onClose={() => onOpenChange(false)} {...rest} />}
      </DialogContent>
    </Dialog>
  )
}

function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitByWords(text, query).map((part, i) =>
        part.match ? (
          <span key={i} className="font-semibold text-primary">
            {part.text}
          </span>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  )
}

function IconTile({ category, selected, size }: { category: string; selected: boolean; size: 'sm' | 'lg' }) {
  const Icon = getActionCategoryIcon(category)
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg',
        size === 'lg' ? 'h-10 w-10' : 'h-8 w-8',
        selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground/80',
      )}
    >
      <Icon className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} />
    </span>
  )
}

function PickerBody({
  onClose,
  current,
  onPick,
  typeFilter,
  hiddenTypes,
  allowCustom,
  suggested,
}: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const { t } = useTranslation()
  const tooltips = useTooltips()

  const items = useMemo<Item[]>(
    () =>
      ACTION_LIST.filter((a) => (!typeFilter || typeFilter(a.type)) && (!hiddenTypes?.has(a.type) || a.type === current)).map((a) => ({
        ...a,
        blurb: tooltips.actions[a.type]?.summary ?? a.description,
      })),
    [typeFilter, hiddenTypes, current, tooltips],
  )
  const byType = useMemo(() => new Map(items.map((i) => [i.type, i])), [items])

  const topItems = useMemo(() => TOP_ACTION_TYPES.map((type) => byType.get(type)).filter((i): i is Item => !!i), [byType])
  const recentItems = useMemo(() => getRecentTypes('action').map((type) => byType.get(type)).filter((i): i is Item => !!i), [byType])
  const suggestedItems = useMemo(
    () =>
      (suggested?.items ?? []).flatMap((s): Item[] => {
        const item = byType.get(s.type)
        return item ? [{ ...item, paramIndex: s.paramIndex }] : []
      }),
    [suggested, byType],
  )
  const categories = useMemo(
    () => ACTION_CATEGORIES.map((cat) => ({ name: cat, items: items.filter((i) => i.category === cat) })).filter((c) => c.items.length > 0),
    [items],
  )

  const [query, setQuery] = useState('')
  const [section, setSection] = useState<Section>(() => {
    if (suggested && suggestedItems.length > 0) return 'suggested'
    const cat = current ? byType.get(current)?.category : undefined
    // A list that accepts few actions has no useful "most used" row, so it opens on the first category.
    if (cat) return cat
    return topItems.length >= 3 ? 'top' : (categories[0]?.name ?? 'top')
  })
  const [filterCat, setFilterCat] = useState<string>('')
  const [selected, setSelected] = useState<string | undefined>(current && byType.has(current) ? current : undefined)

  const searching = query.trim() !== ''
  const results = useMemo(() => (searching ? searchActions(items, query) : []), [searching, items, query])
  const resultsInCat = filterCat ? results.filter((r) => r.category === filterCat) : results

  const list: Item[] = searching
    ? resultsInCat
    : section === 'suggested'
      ? suggestedItems
      : section === 'top'
        ? topItems
        : section === 'recent'
          ? recentItems
          : (categories.find((c) => c.name === section)?.items ?? [])

  // Nothing is selected until the user moves or clicks (the selection is cleared when the section or query changes), so the first action shows.
  const shownType = selected && byType.has(selected) ? selected : list[0]?.type
  const detail = shownType ? byType.get(shownType) : undefined
  // The list item carries the param index of a suggested verb, which the plain lookup does not.
  const detailItem = list.find((i) => i.type === shownType) ?? detail

  const itemRefs = useRef(new Map<string, HTMLElement>())
  useEffect(() => {
    if (shownType) itemRefs.current.get(shownType)?.scrollIntoView({ block: 'nearest' })
  }, [shownType])

  const pick = (item: Item | undefined) => {
    if (!item) return
    recordRecentType('action', item.type)
    onPick(item.type, item.paramIndex)
    onClose()
  }

  const move = (delta: number) => {
    if (list.length === 0) return
    const at = Math.max(0, list.findIndex((i) => i.type === shownType))
    setSelected(list[(at + delta + list.length) % list.length].type)
  }

  const sentence = useMemo(() => {
    if (!detail) return ''
    const p = detail.params.map((param) => `‹${param.label}›`)
    return formatActionSentence({ a: detail.type, p })
  }, [detail])

  const railButton = (key: Section, label: string, Icon: typeof List, count?: number) => (
    <button
      key={key}
      type="button"
      onClick={() => {
        setSection(key)
        setSelected(undefined)
      }}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm',
        section === key ? 'bg-accent font-semibold text-accent-foreground' : 'hover:bg-muted',
      )}
    >
      <Icon className={cn('h-4 w-4 shrink-0', section === key ? 'text-primary' : 'text-muted-foreground')} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined && <span className="text-[11px] text-muted-foreground">{count}</span>}
    </button>
  )

  const filterButton = (key: string, label: string, Icon: typeof List, count: number) => (
    <button
      key={key || 'all'}
      type="button"
      onClick={() => setFilterCat(key)}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm',
        filterCat === key ? 'bg-accent font-semibold text-accent-foreground' : 'hover:bg-muted',
      )}
    >
      <Icon className={cn('h-4 w-4 shrink-0', filterCat === key ? 'text-primary' : 'text-muted-foreground')} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="text-[11px] text-muted-foreground">{count}</span>
    </button>
  )

  const card = (item: Item, big: boolean) => {
    const isSel = item.type === shownType
    return (
      <button
        key={`${item.type}-${item.paramIndex ?? ''}`}
        ref={(el) => {
          if (el) itemRefs.current.set(item.type, el)
          else itemRefs.current.delete(item.type)
        }}
        type="button"
        onClick={() => setSelected(item.type)}
        onDoubleClick={() => pick(item)}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg border px-3 text-left transition-colors',
          big ? 'py-2.5' : 'py-2',
          isSel ? 'border-primary bg-accent' : 'border-border bg-background hover:bg-muted/60',
        )}
      >
        <IconTile category={item.category} selected={isSel} size={big ? 'lg' : 'sm'} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{item.label}</span>
          <span className="line-clamp-2 text-xs text-muted-foreground">
            <Highlight text={item.blurb} query={searching ? query : ''} />
          </span>
        </span>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{item.category}</span>
      </button>
    )
  }

  return (
    <>
      <div className="border-t px-6 py-3">
        <div className="flex items-center gap-2.5 rounded-lg border bg-background px-3 py-2 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setFilterCat('')
              setSelected(undefined)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                move(1)
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                move(-1)
              } else if (e.key === 'Enter') {
                e.preventDefault()
                pick(detailItem)
              }
            }}
            placeholder={t(`${P}searchPlaceholder`)}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {searching && <span className="shrink-0 text-[11px] text-muted-foreground">{t(`${P}resultCount`, { count: results.length })}</span>}
          {searching && (
            <button type="button" onClick={() => setQuery('')} className="shrink-0 text-muted-foreground hover:text-foreground" aria-label={t('ui.close')}>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid min-h-0 grid-cols-[216px_minmax(0,1fr)_312px] border-t">
        {/* Rail: the sections, or in a search the categories the results fall in */}
        <div className="space-y-0.5 overflow-y-auto bg-muted/40 p-2.5">
          {searching ? (
            <>
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`${P}showResultsIn`)}</p>
              {filterButton('', t(`${P}allCategories`), List, results.length)}
              {categories
                .map((c) => ({ ...c, n: results.filter((r) => r.category === c.name).length }))
                .filter((c) => c.n > 0)
                .map((c) => filterButton(c.name, c.name, getActionCategoryIcon(c.name), c.n))}
              <p className="px-2.5 pt-4 text-[11px] leading-4 text-muted-foreground">{t(`${P}searchNote`)}</p>
            </>
          ) : (
            <>
              {suggested && suggestedItems.length > 0 && railButton('suggested', suggested.heading, Sparkles, suggestedItems.length)}
              {topItems.length >= 3 && railButton('top', t(`${P}mostUsed`), Sparkles)}
              {railButton('recent', t(`${P}recentlyUsed`), Clock)}
              <p className="px-2.5 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`${P}categories`)}</p>
              {categories.map((c) => railButton(c.name, c.name, getActionCategoryIcon(c.name), c.items.length))}
            </>
          )}
        </div>

        {/* Main list */}
        <div className="min-w-0 space-y-2 overflow-y-auto p-5">
          {searching && list.length === 0 && <p className="text-sm text-muted-foreground">{t(`${P}noResults`)}</p>}
          {!searching && section === 'recent' && list.length === 0 && <p className="text-sm text-muted-foreground">{t(`${P}recentEmpty`)}</p>}
          {!searching && section === 'top' && <h3 className="pb-0.5 text-sm font-semibold">{t(`${P}mostUsed`)}</h3>}
          {list.map((item) => card(item, !searching && section === 'top'))}
          {!searching && section === 'top' && recentItems.length > 0 && (
            <div className="space-y-2 pt-3">
              <h3 className="text-sm font-semibold">{t(`${P}recentlyUsed`)}</h3>
              <div className="flex flex-wrap gap-2">
                {recentItems.map((r) => (
                  <button
                    key={r.type}
                    type="button"
                    onClick={() => setSelected(r.type)}
                    onDoubleClick={() => pick(r)}
                    className="rounded-full border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">{t(`${P}recentNote`)}</p>
            </div>
          )}
          {typeFilter && !searching && <p className="pt-2 text-[11px] text-muted-foreground">{t(`${P}filteredNote`)}</p>}
        </div>

        {/* Detail */}
        <div className="space-y-3.5 overflow-y-auto border-l bg-background p-5">
          {detail && (
            <>
              <div className="flex items-center gap-3">
                <IconTile category={detail.category} selected size="lg" />
                <div className="min-w-0">
                  <p className="text-base font-semibold leading-tight">{detail.label}</p>
                  <p className="text-[11px] text-muted-foreground">{detail.category}</p>
                </div>
              </div>
              <p className="text-xs leading-[18px]">{detail.blurb}</p>
              {sentence && (
                <section className="space-y-1.5 border-t pt-3">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`${P}inSentence`)}</h4>
                  <p className="rounded-lg border bg-card px-3 py-2 text-xs font-medium leading-[18px]">{sentence}</p>
                </section>
              )}
              {detail.params.length > 0 && (
                <section className="space-y-1.5">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`${P}fillIn`)}</h4>
                  <ul className="space-y-1">
                    {detail.params.map((param, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs leading-[17px]">
                        <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                        <span>
                          {param.label}
                          {!param.required && <span className="text-muted-foreground">{` (${t(`${P}optional`)})`}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {detail.description !== detail.blurb && (
                <section className="space-y-1.5">
                  <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t(`${P}details`)}</h4>
                  <p className="text-[11px] leading-4 text-muted-foreground">{detail.description}</p>
                </section>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3 border-t px-6 py-3">
        {allowCustom ? (
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground hover:underline"
            onClick={() => {
              onPick(CUSTOM_ACTION_TYPE)
              onClose()
            }}
          >
            {t(`${P}customType`)}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">{t(`${P}keysHint`)}</span>
        )}
        <div className="flex-1" />
        <Button variant="outline" onClick={onClose}>
          {t(`${P}cancel`)}
        </Button>
        <Button disabled={!detail} onClick={() => pick(detailItem)}>
          {t(`${P}useAction`, { name: detail?.label ?? '' })}
        </Button>
      </div>
    </>
  )
}
