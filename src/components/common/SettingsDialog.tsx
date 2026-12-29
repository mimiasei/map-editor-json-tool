// One place for the app's settings, laid out as in the Figma "Settings / General" frame: a title with a note, tabs, rows with a
// title, a hint and a control, and a footer with Done. The interface language is set right here; the theme editor, shortcuts and
// text writer key each keep their own window and open from their tab.

import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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

type TabId = 'appearance' | 'language' | 'shortcuts' | 'textWriter'

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export default function SettingsDialog({ open, onOpenChange, onOpenTheme, onOpenShortcuts, onOpenTextWriter }: Props) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<TabId>('appearance')
  // These open their own dialog, so this one closes first.
  const openOther = (fn: () => void) => () => { onOpenChange(false); setTimeout(fn, 0) }
  const open_ = t('layout.toolbar.menu.artworkOpen')
  // The key lives in the operating system's credential store, which only the desktop app can reach.
  const tabs: { id: TabId; label: string }[] = [
    { id: 'appearance', label: t('settings.tabAppearance') },
    { id: 'language', label: t('settings.tabLanguage') },
    { id: 'shortcuts', label: t('hotkeys.title') },
    ...(isTauri() ? [{ id: 'textWriter' as const, label: t('story.textWriterSettingsDialog.textWriter') }] : []),
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0">
        <DialogHeader className="space-y-0.5 px-6 pb-4 pt-5">
          <DialogTitle className="text-xl font-bold">{t('layout.toolbar.settings')}</DialogTitle>
          <DialogDescription className="text-[13px]">{t('settings.subtitle')}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-1 border-b border-border px-6" role="tablist">
          {tabs.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[13px] transition-colors ${tab === id ? 'border-primary font-semibold text-primary' : 'border-transparent font-medium text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="space-y-3 px-6 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">{tabs.find((x) => x.id === tab)?.label}</p>
          <div className="divide-y divide-border overflow-hidden rounded-[10px] border border-border bg-card">
            {tab === 'appearance' && (
              <Row title={t('layout.toolbar.themeEditor')} hint={t('settings.themeHint')}>
                <Button size="sm" variant="secondary" onClick={openOther(onOpenTheme)}>{open_}</Button>
              </Row>
            )}
            {tab === 'language' && (
              <Row title={t('settings.language.label')} hint={t('settings.languageHint')}>
                <LanguageSelect bare />
              </Row>
            )}
            {tab === 'shortcuts' && (
              <Row title={t('hotkeys.title')} hint={t('settings.shortcutsHint')}>
                <Button size="sm" variant="secondary" onClick={openOther(onOpenShortcuts)}>{open_}</Button>
              </Row>
            )}
            {tab === 'textWriter' && (
              <Row title={t('settings.keyTitle')} hint={t('settings.keyHint')}>
                <Button size="sm" variant="secondary" onClick={openOther(onOpenTextWriter)}>{t('settings.changeKey')}</Button>
              </Row>
            )}
          </div>
        </div>
        <DialogFooter className="items-center rounded-b-lg border-t border-border bg-muted/40 px-6 py-3.5 sm:justify-between">
          <span className="text-xs text-muted-foreground">{t('settings.footerNote')}</span>
          <Button size="sm" onClick={() => onOpenChange(false)}>{t('shared.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
