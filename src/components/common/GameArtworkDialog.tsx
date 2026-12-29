// The three jobs that pull artwork out of the installed game, listed in one window. Each keeps its own dialog or routine;
// this only gathers the entry points (thumbnails, object images, the game skin the interface can be drawn with).

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { getGameDir } from '@/lib/game-dir'
import { extractUiSkin } from '@/lib/ui-skin'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Thumbnails the catalog wants that are not extracted yet. */
  pendingIcons: number
  onOpenThumbnails: () => void
  onOpenObjectImages: () => void
}

export default function GameArtworkDialog({ open, onOpenChange, pendingIcons, onOpenThumbnails, onOpenObjectImages }: Props) {
  const { t } = useTranslation()
  const [skinBusy, setSkinBusy] = useState<{ done: number; total: number } | null>(null)
  const [skinMessage, setSkinMessage] = useState<string | null>(null)

  const extractSkin = async () => {
    setSkinMessage(null)
    const gameDir = await getGameDir()
    if (!gameDir) {
      setSkinMessage(t('common.themeEditorDialog.gameSkinNoGame'))
      return
    }
    setSkinBusy({ done: 0, total: 0 })
    try {
      const result = await extractUiSkin(gameDir, (p) => setSkinBusy({ done: p.done, total: p.total }))
      if (result.missing.length > 0) setSkinMessage(t('common.themeEditorDialog.gameSkinMissing', { count: result.missing.length }))
    } catch (e) {
      setSkinMessage(t('common.themeEditorDialog.gameSkinFailed', { message: e instanceof Error ? e.message : String(e) }))
    } finally {
      setSkinBusy(null)
    }
  }

  // The other two jobs open their own dialog, so this one closes first.
  const openJob = (job: () => void) => () => { onOpenChange(false); setTimeout(job, 0) }

  const jobs: { title: string; description: string; badge?: number; action: string; onClick: () => void; disabled?: boolean; note?: string | null }[] = [
    { title: t('layout.toolbar.menu.extractThumbnails'), description: t('layout.toolbar.menu.artworkThumbnailsDescription'), badge: pendingIcons, action: t('layout.toolbar.menu.artworkOpen'), onClick: openJob(onOpenThumbnails) },
    { title: t('layout.toolbar.menu.renderObjectImages'), description: t('layout.toolbar.menu.artworkObjectImagesDescription'), action: t('layout.toolbar.menu.artworkOpen'), onClick: openJob(onOpenObjectImages) },
    {
      title: t('common.themeEditorDialog.gameSkin'),
      description: t('common.themeEditorDialog.gameSkinDescription'),
      action: skinBusy ? t('common.themeEditorDialog.gameSkinExtracting', { done: skinBusy.done, total: skinBusy.total }) : t('common.themeEditorDialog.gameSkinExtract'),
      onClick: () => { void extractSkin() },
      disabled: skinBusy !== null,
      note: skinMessage,
    },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('layout.toolbar.menu.gameArtwork')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          {jobs.map((job) => (
            <div key={job.title} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-sm font-semibold">
                  {job.title}
                  {job.badge ? <Badge variant="secondary" className="h-4 px-1 text-[10px] text-amber-600">{job.badge}</Badge> : null}
                </p>
                <p className="text-xs text-muted-foreground">{job.description}</p>
                {job.note && <p className="mt-1 text-xs text-destructive">{job.note}</p>}
              </div>
              <Button size="sm" variant="secondary" className="shrink-0" onClick={job.onClick} disabled={job.disabled}>{job.action}</Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
