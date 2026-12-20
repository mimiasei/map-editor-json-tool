import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PortraitThumb } from '@/lib/catalog/thumbnails'
import { useCatalogStore } from '@/store/useCatalogStore'
import HeroPickerDialog from '@/components/catalog/HeroPickerDialog'
import type { MessageInput } from '@/lib/message-template'

const WEEKS = ['1', '2', '3', '4']
const DAYS = ['1', '2', '3', '4', '5', '6', '7']

interface Props {
  value: MessageInput
  onChange: (next: MessageInput) => void
}

export default function MessageTemplateForm({ value, onChange }: Props) {
  const { t } = useTranslation()
  const [pickerOpen, setPickerOpen] = useState(false)
  const portraitsLoaded = (useCatalogStore((s) => s.catalog)?.heroes?.length ?? 0) > 0
  const set = (patch: Partial<MessageInput>) => onChange({ ...value, ...patch })
  const p = 'guides.templatePickerDialog.message.'

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>{t(`${p}text`)}</Label>
        <Textarea rows={4} value={value.text} onChange={(e) => set({ text: e.target.value })} placeholder={t(`${p}textPlaceholder`)} />
      </div>

      <div className="space-y-1.5">
        <Label>{t(`${p}whenToShow`)}</Label>
        <div className="flex gap-2">
          <Select value={value.week} onValueChange={(week) => set({ week })}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>{WEEKS.map((n) => <SelectItem key={n} value={n}>{t(`${p}weekN`, { n })}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={value.day} onValueChange={(day) => set({ day })}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>{DAYS.map((n) => <SelectItem key={n} value={n}>{t(`${p}dayN`, { n })}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">{t(`${p}whenHint`)}</p>
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <Checkbox checked={value.portrait} onCheckedChange={(on) => set({ portrait: on === true })} />
          {t(`${p}showPortrait`)}
        </label>
        {value.portrait && (
          <div className="flex items-center gap-3 rounded-md border border-border p-2">
            {value.icon && <PortraitThumb iconId={value.icon} name={value.speaker} size={56} />}
            <div className="flex-1 space-y-1.5">
              {value.icon && <Input value={value.speaker} onChange={(e) => set({ speaker: e.target.value })} placeholder={t(`${p}speakerName`)} />}
              <Button type="button" variant="outline" size="sm" disabled={!portraitsLoaded} title={portraitsLoaded ? undefined : t(`${p}loadCoreZip`)} onClick={() => setPickerOpen(true)}>
                {value.icon ? t(`${p}changePortrait`) : t(`${p}choosePortrait`)}
              </Button>
            </div>
          </div>
        )}
      </div>

      <HeroPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        mode="portrait"
        value={value.icon}
        title={t(`${p}portraitTitle`)}
        // The name is a suggestion the user can edit, as in the dialog editor's portrait browser.
        onSelect={(entry) => set({ icon: entry.icon, speaker: entry.name })}
      />
    </div>
  )
}
