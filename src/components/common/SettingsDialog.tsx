// One place for the app's settings: the interface language is set right here; the theme editor, shortcuts and text writer
// key each keep their own window and open from this list.

import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import LanguageSelect from '@/components/common/LanguageSelect'
import { isTauri } from '@/lib/native-fs'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenTheme: () => void
  onOpenShortcuts: () => void
  onOpenTextWriter: () => void
}

export default function SettingsDialog({ open, onOpenChange, onOpenTheme, onOpenShortcuts, onOpenTextWriter }: Props) {
  const { t } = useTranslation()
  // These open their own dialog, so this one closes first.
  const openOther = (fn: () => void) => () => { onOpenChange(false); setTimeout(fn, 0) }
  const rows: { title: string; action: string; onClick: () => void }[] = [
    { title: t('layout.toolbar.themeEditor'), action: t('layout.toolbar.menu.artworkOpen'), onClick: openOther(onOpenTheme) },
    { title: t('hotkeys.title'), action: t('layout.toolbar.menu.artworkOpen'), onClick: openOther(onOpenShortcuts) },
    // The key lives in the operating system's credential store, which only the desktop app can reach.
    ...(isTauri() ? [{ title: t('story.textWriterSettingsDialog.textWriter'), action: t('layout.toolbar.menu.artworkOpen'), onClick: openOther(onOpenTextWriter) }] : []),
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('layout.toolbar.settings')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <LanguageSelect />
          <div className="space-y-2">
            {rows.map((row) => (
              <div key={row.title} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                <span className="text-sm font-semibold">{row.title}</span>
                <Button size="sm" variant="secondary" onClick={row.onClick}>{row.action}</Button>
              </div>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
