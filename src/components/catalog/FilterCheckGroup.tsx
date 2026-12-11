// ─── Collapsible checkbox filter section ──────────────────────────────────────
// The Game Database's filter sidebar section: a heading with a summary ("All" or "3/9") that folds
// the list, a "Show all" checkbox over one checkbox per key. Same FilterGroup model as FilterRows.

import { useState } from 'react'
import { Checkbox } from '@/components/ui/checkbox'
import { ChevronDown, ChevronUp } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'
import type { FilterGroup } from './FilterRows'

interface Props {
  label: string
  group: FilterGroup
  keys: string[]
  labelFor: (k: string) => string
  onChange: (g: FilterGroup) => void
  /** Checkbox columns under "Show all". */
  columns?: 1 | 2
  defaultOpen?: boolean
}

export default function FilterCheckGroup({ label, group, keys, labelFor, onChange, columns = 1, defaultOpen = false }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(defaultOpen)
  const isOn = (enabled: Record<string, boolean>, k: string) => enabled[k] ?? true
  const onCount = keys.filter((k) => isOn(group.enabled, k)).length
  const allOn = onCount === keys.length
  const toggleAll = () => {
    const next = !allOn
    onChange({ showAll: next, enabled: { ...group.enabled, ...Object.fromEntries(keys.map((k) => [k, next])) } })
  }
  const toggleKey = (k: string) => {
    const enabled = { ...group.enabled, [k]: !isOn(group.enabled, k) }
    onChange({ showAll: keys.every((key) => isOn(enabled, key)), enabled })
  }
  const Chevron = open ? ChevronUp : ChevronDown
  return (
    <section className="border-b border-border/70 px-4 py-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold">
        <span>{label}</span>
        <span className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
          {allOn ? t('catalog.gameDatabaseDialog.all') : `${onCount}/${keys.length}`}
          <Chevron aria-hidden className="h-3.5 w-3.5" />
        </span>
      </button>
      {open && (
        <div className="mt-2.5 space-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <Checkbox checked={allOn} onCheckedChange={toggleAll} />
            {t('catalog.filterRows.showAll')}
          </label>
          <div className={cn('grid gap-x-3 gap-y-2', columns === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
            {keys.map((k) => (
              <label key={k} className="flex min-w-0 cursor-pointer items-center gap-2 text-sm">
                <Checkbox checked={isOn(group.enabled, k)} onCheckedChange={() => toggleKey(k)} />
                <span className="truncate">{labelFor(k)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
