// Form of the "Message" quick template (New from Template). Layout from the Figma redesign (file "TSE – Template dialogs",
// screen B): form on the left, live in-game preview on the right.
import { useTranslation } from 'react-i18next'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { PortraitThumb } from '@/lib/catalog/thumbnails'
import { SpeakerCard, WhenFields } from '@/components/guides/TemplateFormParts'
import { Input } from '@/components/ui/input'
import type { RewardInput } from '@/lib/message-template'
import { cn } from '@/lib/utils'

const P = 'guides.templatePickerDialog.message.'

interface Props {
  value: RewardInput
  onChange: (next: RewardInput) => void
  /** The Reward template: also asks for the gold. */
  reward?: boolean
}

export default function MessageTemplateForm({ value, onChange, reward }: Props) {
  const { t } = useTranslation()
  const set = (patch: Partial<RewardInput>) => onChange({ ...value, ...patch })

  return (
    <div className="grid gap-7 md:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
      <div className="space-y-5">
        <div className="space-y-2">
          <Label>{t(`${P}text`)}</Label>
          <Textarea rows={5} value={value.text} onChange={(e) => set({ text: e.target.value })} placeholder={t(`${P}textPlaceholder`)} />
          <p className="text-[11px] text-muted-foreground">{t(`${P}characters`, { count: value.text.length })}</p>
        </div>
        {reward && (
          <div className="space-y-2">
            <Label>{t(`${P}goldLabel`)}</Label>
            <Input type="number" min={1} className="w-40" value={value.gold} onChange={(e) => set({ gold: e.target.value })} placeholder="10000" />
            <p className="text-[11px] text-muted-foreground">{t(`${P}goldHint`)}</p>
          </div>
        )}
        <WhenFields value={value} onChange={set} />
        <SpeakerCard value={value} onChange={set} />
      </div>

      <div className="space-y-2.5">
        <p className="flex items-baseline gap-2 text-[11px]">
          <span className="font-semibold uppercase tracking-wider text-muted-foreground">{t(`${P}previewTitle`)}</span>
          <span className="text-muted-foreground">{t(`${P}previewHint`)}</span>
        </p>
        {/* Fixed dark palette on purpose: it imitates the game's own dialog, not the editor theme. */}
        <div className="relative h-72 overflow-hidden rounded-lg border border-border bg-gradient-to-br from-slate-800 to-slate-950">
          {value.portrait && value.icon && (
            <div className="absolute left-3 top-0 h-52 w-40 overflow-hidden">
              <PortraitThumb iconId={value.icon} name={value.speaker} size={160} height={208} />
            </div>
          )}
          {value.portrait && value.speaker.trim() && (
            <span className="absolute left-3 top-[188px] rounded bg-[#b8a17f] px-3.5 py-1 text-[13px] font-semibold text-[#261a0f]">{value.speaker}</span>
          )}
          <div className="absolute inset-x-3 bottom-3 flex min-h-[80px] items-start rounded-md border border-slate-600 bg-[#12172e] p-4">
            <p className={cn('whitespace-pre-wrap text-[13px] leading-[19px]', value.text.trim() ? 'font-medium text-slate-100' : 'text-slate-500')}>
              {value.text.trim() || t(`${P}previewEmpty`)}
            </p>
          </div>
        </div>
        <p className="text-[11px] text-muted-foreground">{t(`${P}previewNote`)}</p>
      </div>
    </div>
  )
}
