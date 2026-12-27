// ─── Non-blocking notice banners ──────────────────────────────────────────────
// Strips shown under the toolbar for things the user should know but must not be
// interrupted by. Styling follows AnnotationBanner.

import { BookOpen, Download, ImageIcon, Info, X } from '@/components/ui/icons'
import { useState } from 'react'
import { useTranslation, Trans } from 'react-i18next'
import { Loader2 } from '@/components/ui/icons'
import { getGameDir } from '@/lib/game-dir'
import { extractUiSkin } from '@/lib/ui-skin'

interface StoryDraftBannerProps {
  onResume: () => void
  onDiscard: () => void
}

/** A Story Builder draft is waiting while the user edits the map. */
export function StoryDraftBanner({ onResume, onDiscard }: StoryDraftBannerProps) {
  const { t } = useTranslation()
  return (
    <div className="mx-3 mt-2 flex items-center gap-2 rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:border-blue-700/30 dark:bg-blue-950/40 dark:text-blue-200">
      <BookOpen className="h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-blue-400" />
      <span className="flex-1">{t('common.updateBanner.aStoryIsInProgress')}</span>
      <button type="button" onClick={onResume} className="shrink-0 font-medium underline underline-offset-2 hover:no-underline">
        {t('common.updateBanner.resumeStory')}
      </button>
      <button
        type="button"
        onClick={onDiscard}
        className="shrink-0 text-blue-500 transition-colors hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-200"
        aria-label={t('common.updateBanner.discardStoryDraft')}
        title={t('common.updateBanner.discardTheDraft')}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  )
}

interface UpdateBannerProps {
  version: string
  onOpen: () => void
  onDismiss: () => void
}

/**
 * "Version X available" strip. Dismissal is held in AppShell state, so it comes
 * back on the next launch while the update is still newer — the behaviour issue
 * #51 asks for.
 */
export function UpdateBanner({ version, onOpen, onDismiss }: UpdateBannerProps) {
  const { t } = useTranslation()
  return (
    <div className="mx-3 mt-2 flex items-center gap-2 rounded-md border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:border-blue-700/30 dark:bg-blue-950/40 dark:text-blue-200">
      <Download className="h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-blue-400" />
      <span className="flex-1">
        <Trans i18nKey="common.updateBanner.versionAvailable" values={{ version }} components={{ v: <span className="font-mono font-semibold" /> }} />
      </span>
      <button
        type="button"
        onClick={onOpen}
        className="shrink-0 font-medium underline underline-offset-2 hover:no-underline"
      >
        {t('shared.whatsNew')}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 text-blue-500 transition-colors hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-200"
        aria-label={t('common.updateBanner.dismissUpdateNotice')}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  )
}

interface RestoreBannerProps {
  fileName: string | null
  wasDirty: boolean
  onDismiss: () => void
}

/**
 * Shown once after an update restored the previous session. Restoring unsaved work
 * silently would be worse than saying so — the user needs to know the editor is
 * holding changes they never saved.
 */
export function RestoreBanner({ fileName, wasDirty, onDismiss }: RestoreBannerProps) {
  const { t } = useTranslation()
  return (
    <div className="mx-3 mt-2 flex items-start gap-2 rounded-md border border-green-300 bg-green-50 px-3 py-2 text-xs text-green-800 dark:border-green-700/30 dark:bg-green-950/40 dark:text-green-200">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600 dark:text-green-400" />
      <span className="flex-1">
        {fileName
          ? <Trans i18nKey="common.updateBanner.restoredFile" values={{ fileName }} components={{ f: <span className="font-mono" /> }} />
          : t('common.updateBanner.restoredWork')}
        {wasDirty && ` ${t('common.updateBanner.stillDirty')}`}
      </span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 text-green-600 transition-colors hover:text-green-800 dark:text-green-400 dark:hover:text-green-200"
        aria-label={t('common.updateBanner.dismissRestoreNotice')}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  )
}

interface ThumbnailsBannerProps {
  /** How many requested icons the last extraction never asked for. */
  count: number
  onExtract: () => void
  onDismiss: () => void
}

/**
 * Shown when the app now wants artwork the last extraction did not fetch — which is
 * what happens whenever a release teaches the extractor about new icons. Without this
 * the only symptom is silently missing portraits.
 */
export function ThumbnailsBanner({ count, onExtract, onDismiss }: ThumbnailsBannerProps) {
  const { t } = useTranslation()
  return (
    <div className="mx-3 mt-2 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/30 dark:bg-amber-950/40 dark:text-amber-200">
      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span className="flex-1">
        {t('common.updateBanner.newImages', { count })}
      </span>
      <button
        type="button"
        onClick={onExtract}
        className="shrink-0 font-medium underline underline-offset-2 hover:no-underline"
      >
        {t('common.updateBanner.extractNow')}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 text-amber-600 transition-colors hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-200"
        aria-label={t('common.updateBanner.dismissArtworkNotice')}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  )
}

interface SkinBannerProps {
  onDismiss: () => void
}

/**
 * Shown when the game's UI artwork (Game skin, hero window) was extracted by an older version and lacks sprites the
 * app now draws. Extracts in place; the sprites reload through the extraction event.
 */
export function SkinBanner({ onDismiss }: SkinBannerProps) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const extract = async () => {
    setError(null)
    const gameDir = await getGameDir()
    if (!gameDir) {
      setError(t('common.themeEditorDialog.gameSkinNoGame'))
      return
    }
    setBusy(true)
    try {
      await extractUiSkin(gameDir)
    } catch (e) {
      setError(t('common.themeEditorDialog.gameSkinFailed', { message: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mx-3 mt-2 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700/30 dark:bg-amber-950/40 dark:text-amber-200">
      <ImageIcon className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span className="flex-1">
        {error ?? t('common.updateBanner.skinOutdated')}
      </span>
      <button
        type="button"
        onClick={extract}
        disabled={busy}
        className="flex shrink-0 items-center gap-1 font-medium underline underline-offset-2 hover:no-underline disabled:opacity-60"
      >
        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
        {t('common.updateBanner.extractNow')}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 text-amber-600 transition-colors hover:text-amber-800 dark:text-amber-400 dark:hover:text-amber-200"
        aria-label={t('common.updateBanner.dismissArtworkNotice')}
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  )
}
