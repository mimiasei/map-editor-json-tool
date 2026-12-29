// One place for the app's settings, laid out as in the Figma "Settings / General" frame: a title with a note, tabs, and a footer with Done.
// Appearance (theme editor), Language, Shortcuts and the Text writer key each live in their own tab, so there are no separate windows.

import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import LanguageSelect from '@/components/common/LanguageSelect'
import ThemeSettingsContent from '@/components/common/ThemeSettingsContent'
import HotkeysContent from '@/components/common/HotkeysContent'
import { TextWriterContent } from '@/components/story/TextWriterSettingsDialog'
import { isTauri } from '@/lib/native-fs'

export type SettingsTab = 'appearance' | 'language' | 'shortcuts' | 'textWriter'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The tab shown each time the window opens. */
  initialTab?: SettingsTab
}

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-[10px] border border-border bg-card px-3.5 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{title}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

export default function SettingsDialog({ open, onOpenChange, initialTab = 'appearance' }: Props) {
  const { t } = useTranslation()
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  useEffect(() => { if (open) setTab(initialTab) }, [open, initialTab])
  // The key lives in the operating system's credential store, which only the desktop app can reach.
  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'appearance', label: t('settings.tabAppearance') },
    { id: 'language', label: t('settings.tabLanguage') },
    { id: 'shortcuts', label: t('hotkeys.title') },
    ...(isTauri() ? [{ id: 'textWriter' as const, label: t('story.textWriterSettingsDialog.textWriter') }] : []),
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl gap-0 overflow-hidden p-0" onCloseAutoFocus={(e) => e.preventDefault()}>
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
        <div className="flex h-[min(540px,62vh)] flex-col">
          {tab === 'shortcuts' ? <HotkeysContent /> : (
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              {tab === 'appearance' && <ThemeSettingsContent />}
              {tab === 'language' && (
                <Row title={t('settings.language.label')} hint={t('settings.languageHint')}>
                  <LanguageSelect bare />
                </Row>
              )}
              {tab === 'textWriter' && <TextWriterContent />}
            </div>
          )}
        </div>
        <DialogFooter className="items-center border-t border-border bg-muted/40 px-6 py-3.5 sm:justify-between">
          <span className="text-xs text-muted-foreground">{t('settings.footerNote')}</span>
          <Button size="sm" onClick={() => onOpenChange(false)}>{t('shared.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
