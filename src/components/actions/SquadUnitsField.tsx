import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { CatalogCreature, CatalogSquadTemplate } from '@/lib/catalog/types'
import { minUnits } from '@/lib/squad-units'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

const P = 'actions.squadUnits.'

interface Props {
  template: CatalogSquadTemplate
  creatures: CatalogCreature[]
  /** The creature count, or undefined while the strength value is used. */
  units: number | undefined
  onUnits: (units: number | undefined) => void
  /** The strength value input, shown when the mode is "Strength value". */
  strengthInput: ReactNode
}

/** How big a spawned squad is: an exact creature count (Units) or the army value the game turns into a squad (Strength value).
 *  The count has a minimum of one creature per creature type of the squad template. */
export default function SquadUnitsField({ template, creatures, units, onUnits, strengthInput }: Props) {
  const { t } = useTranslation()
  const min = minUnits(template)
  const types = [...new Set(template.unitSids)]
  const single = types.length === 1
  const name = creatures.find((c) => c.id === types[0])?.name ?? types[0]
  const quick = [min, ...(single ? [5, 10, 25] : [3, 6, 12]).map((n) => n * min)].filter((n, i, all) => all.indexOf(n) === i)
  const inUnits = units !== undefined

  // Typing "1" on the way to "12" must not snap back to the minimum, so the field keeps its own text until it loses focus.
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft !== null ? Number(draft) : units
  const below = inUnits && draft !== null && (!Number.isFinite(typed) || (typed ?? 0) < min)

  const commit = (n: number) => {
    setDraft(null)
    onUnits(Math.max(min, Math.floor(n) || min))
  }

  return (
    <div className="w-full basis-full space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs">{t(`${P}sizeLabel`)}</Label>
        <div className="inline-flex rounded-md border border-input bg-background p-0.5 text-xs">
          {([true, false] as const).map((unitsMode) => (
            <button
              key={String(unitsMode)}
              type="button"
              onClick={() => {
                setDraft(null)
                onUnits(unitsMode ? (units ?? min) : undefined)
              }}
              className={cn(
                'rounded px-3 py-1 font-medium transition-colors',
                inUnits === unitsMode ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t(unitsMode ? `${P}modeUnits` : `${P}modeStrength`)}
            </button>
          ))}
        </div>
      </div>

      {inUnits ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" className="h-9 w-9 text-base" disabled={(units ?? min) <= min} onClick={() => commit((units ?? min) - 1)}>{'−'}</Button>
            <Input
              type="number"
              min={min}
              value={draft ?? String(units)}
              onChange={(e) => {
                setDraft(e.target.value)
                const n = Number(e.target.value)
                if (Number.isFinite(n) && n >= min) onUnits(Math.floor(n))
              }}
              onBlur={() => draft !== null && commit(Number(draft))}
              className={cn('h-9 w-24 text-center font-semibold', below && 'border-amber-500 focus-visible:ring-amber-500')}
            />
            <Button type="button" variant="outline" size="icon" className="h-9 w-9 text-base" onClick={() => commit((units ?? min) + 1)}>
              +
            </Button>
            <span className="text-sm text-muted-foreground">{single ? name : t(`${P}unitsTotal`, { min })}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{t(`${P}quick`)}</span>
            {quick.map((n) => (
              <Button key={n} type="button" size="sm" variant={units === n ? 'secondary' : 'outline'} className="h-7 px-3 text-xs" onClick={() => commit(n)}>
                {n}
              </Button>
            ))}
          </div>
          <p className={cn('text-[11px]', below ? 'text-amber-500' : 'text-muted-foreground')}>
            {below ? t(`${P}belowMin`, { min }) : single ? t(`${P}noteSingle`) : t(`${P}noteMulti`, { min })}
          </p>
        </div>
      ) : (
        strengthInput
      )}
    </div>
  )
}
