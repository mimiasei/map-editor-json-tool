// ─── Start screen ────────────────────────────────────────────────────────────
// What the Map tab shows while no map is loaded (TSE starts on the Map tab): ways to create a map, ways to open one, the recent files with a
// picture of each map, and the manual links in a bar at the bottom. It reuses the Toolbar's own handlers by dispatching the same window
// events as the native menu, so the unsaved-changes checks and error dialogs stay in one place.

import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import ThemeEditorDialog from '@/components/common/ThemeEditorDialog'
import { AiMagic, ArrowLeft, ArrowRight02, BookOpen, Clock, Dices, FilePlus, FolderOpen, GraduationCap, Import, Keyboard, Moon, Palette, Sparkles, Sun, Upload } from '@/components/ui/icons'
import { isTauri } from '@/lib/native-fs'
import { getRecentFiles, type RecentFile } from '@/lib/recent-files'
import { backfillRecentPreview } from '@/lib/recent-preview'
import { cn } from '@/lib/utils'
import { useTheme } from '@/hooks/useTheme'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'

const AUTHOR = 'Mikkel Syse Grøsland'
const RECENT_SHOWN = 3
const H2 = 'text-3xl font-bold tracking-tight text-foreground'

function fire(name: string, detail?: string) {
  window.dispatchEvent(detail === undefined ? new Event(name) : new CustomEvent(name, { detail }))
}

/** "3 days ago" in the UI language. */
function ago(ms: number, locale: string): string {
  const minutes = Math.round((ms - Date.now()) / 60000)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (Math.abs(minutes) < 60) return rtf.format(minutes, 'minute')
  if (Math.abs(minutes) < 60 * 24) return rtf.format(Math.round(minutes / 60), 'hour')
  if (Math.abs(minutes) < 60 * 24 * 30) return rtf.format(Math.round(minutes / 60 / 24), 'day')
  return rtf.format(Math.round(minutes / 60 / 24 / 30), 'month')
}

// A way to start a map: icon tile, title, one line, and the action in the accent colour.
function CreateCard({ icon, title, text, action, highlight, tour, onClick }: { icon: ReactNode; title: string; text: string; action: string; highlight?: boolean; tour?: string; onClick: () => void }) {
  return (
    <button
      type="button"
      data-start-cell
      data-tour={tour}
      onClick={onClick}
      className={cn(
        'flex min-h-44 flex-col items-start gap-1 rounded-2xl border p-5 text-left transition-colors hover:bg-accent/40',
        highlight ? 'border-primary/25 bg-accent/60' : 'border-border bg-card',
      )}
    >
      <span className="mb-auto flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-primary [&_svg]:h-5 [&_svg]:w-5">{icon}</span>
      <span className="mt-4 text-xl font-bold text-foreground">{title}</span>
      <span className="text-sm text-muted-foreground">{text}</span>
      <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary">{action}<ArrowRight02 className="h-4 w-4" /></span>
    </button>
  )
}

function OpenRow({ icon, title, text, onClick }: { icon: ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" data-start-cell onClick={onClick} className="flex w-full items-center gap-4 rounded-xl border border-border bg-card px-4 py-3 text-left transition-colors hover:bg-accent/40">
      <span className="text-primary [&_svg]:h-5 [&_svg]:w-5">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="block text-sm text-muted-foreground">{text}</span>
      </span>
      <ArrowRight02 className="h-4 w-4 shrink-0 text-muted-foreground" />
    </button>
  )
}

export default function StartScreen() {
  const { t, i18n } = useTranslation()
  const desktop = isTauri()
  const { theme, toggleTheme, skinLocked } = useTheme()
  const [themeEditorOpen, setThemeEditorOpen] = useState(false)
  const [version, setVersion] = useState<string | null>(null)
  const [recent, setRecent] = useState<RecentFile[]>(() => (desktop ? getRecentFiles() : []))
  // A loaded map is still there when the Map Grid's X brought us here.
  const mapLoaded = useMapContextStore((s) => s.context !== null)
  const openMapGrid = useViewBridgeStore((s) => s.openMapGrid)

  useEffect(() => {
    if (!desktop) return
    void import('@tauri-apps/api/app').then((m) => m.getVersion()).then(setVersion).catch(() => setVersion(null))
  }, [desktop])

  // Entries from before pictures were kept get theirs from the file, one at a time, for the few that are shown.
  useEffect(() => {
    if (!desktop) return
    let cancelled = false
    void (async () => {
      for (const f of getRecentFiles().slice(0, RECENT_SHOWN)) {
        if (cancelled) return
        if (f.kind !== 'map' || f.thumb) continue
        if (await backfillRecentPreview(f.path) && !cancelled) setRecent(getRecentFiles())
      }
    })()
    return () => { cancelled = true }
  }, [desktop])

  const folderOf = (path: string) => { const parts = path.replace(/\\/g, '/').split('/'); return parts.length > 1 ? parts[parts.length - 2] : '' }

  return (
    <div data-start-screen className="relative flex h-full flex-col overflow-hidden rounded-lg bg-background">
      <div className="min-h-0 flex-1 overflow-auto px-8 py-14 sm:px-14 lg:px-24">
        <div className="mx-auto max-w-[1280px] space-y-12">
          {mapLoaded && (
            <Button size="lg" className="w-full gap-2" onClick={openMapGrid}>
              <ArrowLeft className="h-4 w-4" />
              {t('startScreen.backToMap')}
            </Button>
          )}

          <header className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">{t('startScreen.title')}</p>
              <div className="-my-3 flex items-center gap-1">
                <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={() => setThemeEditorOpen(true)} title={t('layout.toolbar.themeEditor')} aria-label={t('layout.toolbar.themeEditor')}>
                  <Palette className="h-5 w-5" />
                </Button>
                {!skinLocked && (
                  <Button variant="ghost" size="sm" className="h-9 w-9 p-0" onClick={toggleTheme} title={theme === 'dark' ? t('layout.toolbar.switchToLightTheme') : t('layout.toolbar.switchToDarkTheme')} aria-label={theme === 'dark' ? t('layout.toolbar.switchToLightTheme') : t('layout.toolbar.switchToDarkTheme')}>
                    {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                  </Button>
                )}
              </div>
            </div>
            <h1 data-skin-display className="text-5xl font-bold tracking-tight text-foreground">{t('startScreen.heading')}</h1>
            <p className="max-w-2xl text-lg text-muted-foreground">{t('startScreen.tagline')}</p>
          </header>

          <section className="space-y-4">
            <div>
              <h2 className={H2}>{t('startScreen.createTitle')}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('startScreen.createIntro')}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {desktop && <CreateCard highlight icon={<FilePlus />} title={t('layout.toolbar.newMap')} text={t('startScreen.newMapText')} action={t('startScreen.startBlank')} tour="new-map" onClick={() => fire('oe:new-map')} />}
              <CreateCard icon={<Dices />} title={t('common.generateRandomMapDialog.generateRandomMap')} text={t('startScreen.randomText')} action={t('startScreen.openGenerator')} tour="random-map" onClick={() => fire('oe:random-map')} />
              {desktop && <CreateCard icon={<AiMagic />} title={t('layout.toolbar.menu.mapFromImage')} text={t('startScreen.aiText')} action={t('startScreen.openAiSetup')} onClick={() => fire('oe:ai-map-setup')} />}
            </div>
          </section>

          <div className={cn('grid items-start gap-6', desktop && 'lg:grid-cols-[1.9fr_1fr]')}>
            <section className="space-y-4">
              <h2 className={H2}>{t('startScreen.openTitle')}</h2>
              <div className="space-y-3">
                <OpenRow icon={desktop ? <FolderOpen /> : <Upload />} title={desktop ? t('startScreen.openMap') : t('layout.toolbar.importMap')} text={t('startScreen.openMapText')} onClick={() => fire('oe:open-map')} />
                {desktop && <OpenRow icon={<Import />} title={t('startScreen.importH3')} text={t('startScreen.importH3Text')} onClick={() => fire('oe:import-h3m')} />}
              </div>
            </section>

            {desktop && (
              <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
                <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground"><Clock className="h-5 w-5 text-primary" />{t('startScreen.recent')}</h2>
                {recent.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('startScreen.noRecent')}</p>
                ) : (
                  <div className="space-y-2">
                    {recent.slice(0, RECENT_SHOWN).map((f) => (
                      <div key={f.path} className="flex items-center rounded-xl border border-border bg-card transition-colors hover:bg-accent/40">
                        <button type="button" onClick={() => fire('oe:open-recent-file', f.path)} title={f.path} className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left">
                          {f.thumb ? (
                            <img src={f.thumb} alt="" className="h-12 w-14 shrink-0 rounded-md border border-border bg-muted object-contain" style={{ imageRendering: 'pixelated' }} />
                          ) : (
                            <span className="flex h-12 w-14 shrink-0 items-center justify-center rounded-md bg-accent text-primary"><FilePlus className="h-5 w-5" /></span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{f.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {[f.sizeX && f.sizeZ ? t('startScreen.sizeLine', { x: f.sizeX, z: f.sizeZ }) : folderOf(f.path), ago(f.openedAt, i18n.language)].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          <ArrowRight02 className="h-4 w-4 shrink-0 text-muted-foreground" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-x-1 gap-y-2 border-t border-border bg-card px-8 py-4 sm:px-14 lg:px-24">
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => fire('oe:manual')}><BookOpen className="h-4 w-4" />{t('startScreen.manual')}</Button>
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => fire('oe:welcome')}><GraduationCap className="h-4 w-4" />{t('onboarding.tutorials')}</Button>
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => fire('oe:hotkeys')}><Keyboard className="h-4 w-4" />{t('hotkeys.title')}</Button>
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => fire('oe:whats-new')}><Sparkles className="h-4 w-4" />{t('startScreen.whatsNew')}</Button>
        <span className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
          {t('startScreen.byAuthor', { author: AUTHOR })}
          {version && <span className="rounded-md bg-accent px-2 py-1 text-sm font-semibold text-accent-foreground">{`v${version}`}</span>}
        </span>
      </footer>
      <ThemeEditorDialog open={themeEditorOpen} onOpenChange={setThemeEditorOpen} />
    </div>
  )
}
