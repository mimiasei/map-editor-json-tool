// The form view's specialization field: shows the same round artwork, names and hover text as the Game view's picker,
// in a dialog in the middle of the window.
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown } from '@/components/ui/icons'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import GridPicker from '@/components/common/GridPicker'
import { RichText } from '@/components/tree/HeroTip'
import { useHeroArt } from '@/hooks/useHeroArt'
import type { EntityEntry } from '@/schema/entities'

export default function SpecializationPicker({ value, options, onChange }: { value: string; options: EntityEntry[]; onChange: (id: string) => void }) {
  const { t } = useTranslation()
  const art = useHeroArt()
  const [open, setOpen] = useState(false)
  const spriteUrl = (id: string) => (art?.[`hero_specicon_${id}`] ?? art?.hero_specicon_default_specialization)?.url
  const chosen = options.find((o) => o.id === value)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-8 w-full items-center gap-2 rounded-md border border-input bg-background px-2 text-left text-xs hover:bg-accent"
      >
        {value && spriteUrl(value) && <img src={spriteUrl(value)} alt="" draggable={false} className="size-5 rounded-full object-cover" />}
        <span className={chosen ? 'flex-1 truncate' : 'flex-1 truncate text-muted-foreground'}>{chosen ? chosen.label : value || t('tree.heroEditorDialog.selectSpecialization')}</span>
        <ChevronDown className="size-4 opacity-50" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100vh-24px)] w-[min(660px,calc(100vw-24px))] max-w-none overflow-y-auto p-3">
          <DialogTitle className="sr-only">{t('tree.heroEditorDialog.specialization')}</DialogTitle>
          <GridPicker
            entries={options}
            value={value}
            onPick={(id) => { onChange(id); setOpen(false) }}
            onRemove={value ? () => { onChange(''); setOpen(false) } : undefined}
            close={() => setOpen(false)}
            hideClose
            iconFor={(e) => <img src={spriteUrl(e.id)} alt="" draggable={false} style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }} />}
            tipFor={(e) => (e.description ? { title: e.label, body: <RichText text={e.description} art={art} />, art: spriteUrl(e.id) } : undefined)}
          />
        </DialogContent>
      </Dialog>
    </>
  )
}
