// Pieces shared by the quick-template forms (Message, Conversation): the "when" picker and the speaker card.
// The texts live under `guides.templatePickerDialog.message.*`, which both templates use.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { CalendarClock, Minus, Plus, RefreshCw, UserRound } from '@/components/ui/icons'
import { PortraitThumb } from '@/lib/catalog/thumbnails'
import { useCatalogStore } from '@/store/useCatalogStore'
import HeroPickerDialog from '@/components/catalog/HeroPickerDialog'
import { ANY_TURN_VALUE, type MessageInput } from '@/lib/message-template'
import { cn } from '@/lib/utils'

const WEEKS = ['1', '2', '3', '4']
const DAYS = ['1', '2', '3', '4', '5', '6', '7']
const P = 'guides.templatePickerDialog.message.'

type When = Pick<MessageInput, 'month' | 'week' | 'day'>
type Speaker = Pick<MessageInput, 'portrait' | 'icon' | 'speaker'>

function Chip({ label, selected, onClick, wide }: { label: string; selected: boolean; onClick: () => void; wide?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'h-8 rounded-md border text-sm font-medium transition-colors',
        wide ? 'px-2.5' : 'w-8',
        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-muted hover:border-primary/50',
      )}
    >
      {label}
    </button>
  )
}

export function WhenFields({ value, onChange }: { value: When; onChange: (patch: Partial<When>) => void }) {
  const { t } = useTranslation()
  const monthAny = value.month === ANY_TURN_VALUE
  const monthNumber = monthAny ? 1 : Math.max(1, Number(value.month) || 1)

  const anyChip = (key: keyof When) => (
    <Chip
      wide
      label={t(`${P}any`)}
      selected={value[key] === ANY_TURN_VALUE}
      // Leaving "Any" goes back to 1, the first valid value.
      onClick={() => onChange({ [key]: value[key] === ANY_TURN_VALUE ? '1' : ANY_TURN_VALUE })}
    />
  )
  const rowLabel = (text: string) => <span className="w-12 shrink-0 text-xs text-muted-foreground">{text}</span>

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        <CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />
        {t(`${P}whenToShow`)}
      </div>
      <div className="flex items-center gap-3">
        {rowLabel(t(`${P}month`))}
        <div className="flex h-8 items-center rounded-md border border-border bg-muted">
          <button type="button" disabled={monthAny || monthNumber <= 1} onClick={() => onChange({ month: String(monthNumber - 1) })} aria-label="−" className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40">
            <Minus className="h-3.5 w-3.5" />
          </button>
          <span className={cn('w-10 text-center text-sm font-medium', monthAny && 'text-muted-foreground')}>{monthAny ? '–' : monthNumber}</span>
          <button type="button" disabled={monthAny} onClick={() => onChange({ month: String(monthNumber + 1) })} aria-label="+" className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        {anyChip('month')}
      </div>
      <div className="flex items-center gap-3">
        {rowLabel(t(`${P}week`))}
        <div className="flex gap-1">
          {anyChip('week')}
          {WEEKS.map((n) => <Chip key={n} label={n} selected={value.week === n} onClick={() => onChange({ week: n })} />)}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {rowLabel(t(`${P}day`))}
        <div className="flex gap-1">
          {anyChip('day')}
          {DAYS.map((n) => <Chip key={n} label={n} selected={value.day === n} onClick={() => onChange({ day: n })} />)}
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">{t(`${P}whenHint`)}</p>
    </div>
  )
}

export function SpeakerCard({ value, onChange, hint }: { value: Speaker; onChange: (patch: Partial<Speaker>) => void; hint?: string }) {
  const { t } = useTranslation()
  const [pickerOpen, setPickerOpen] = useState(false)
  const portraitsLoaded = (useCatalogStore((s) => s.catalog)?.heroes?.length ?? 0) > 0

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <p className="text-sm font-medium">{t(`${P}addSpeaker`)}</p>
          <p className="text-xs text-muted-foreground">{hint ?? t(`${P}addSpeakerHint`)}</p>
        </div>
        <Switch checked={value.portrait} onCheckedChange={(on) => onChange({ portrait: on })} aria-label={t(`${P}addSpeaker`)} />
      </div>
      {value.portrait && (
        <div className="flex items-center gap-3.5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
            {value.icon ? <PortraitThumb iconId={value.icon} name={value.speaker} size={64} /> : <UserRound className="h-6 w-6 text-muted-foreground" />}
          </div>
          <div className="flex-1 space-y-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t(`${P}speakerName`)}</Label>
              <Input value={value.speaker} onChange={(e) => onChange({ speaker: e.target.value })} />
            </div>
            <Button type="button" variant="outline" size="sm" disabled={!portraitsLoaded} title={portraitsLoaded ? undefined : t(`${P}loadCoreZip`)} onClick={() => setPickerOpen(true)}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              {value.icon ? t(`${P}changePortrait`) : t(`${P}choosePortrait`)}
            </Button>
          </div>
        </div>
      )}
      <HeroPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        mode="portrait"
        value={value.icon}
        title={t(`${P}portraitTitle`)}
        // The name is a suggestion the user can edit, as in the dialog editor's portrait browser.
        onSelect={(entry) => onChange({ icon: entry.icon, speaker: entry.name })}
      />
    </div>
  )
}
