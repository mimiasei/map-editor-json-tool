// ─── Choosing the Border Guard's look (Border Guard script template) ─────────────────────────────────────────────────
// Two real objects can stand in as the guard. Each is a button showing its rendered image at full size (the game's own render when the user has made the
// renders, else the extracted thumbnail), so the choice is made by looking. The barracks is shown mirrored: that is how it is placed, entrance facing left.

import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useObjectRenderStore } from '@/store/useObjectRenderStore'
import { objectRender } from '@/lib/object-render/render-index'
import { thumbnailPath } from '@/lib/catalog/thumbnails'
import { BORDER_GUARD_STYLES, guardRotationOf } from '@/lib/h3-import/border-guards'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  value: string
  onSelect: (sourceSid: string) => void
}

const LOOK_SCALE = 0.25

export function GuardLookImage({ sid, className }: { sid: string; className?: string }) {
  // Redraws when a render job adds images.
  useObjectRenderStore((s) => s.index)
  const icon = useCatalogStore((s) => s.catalog?.mapObjects.find((o) => o.id === sid)?.icon)
  const render = objectRender(sid)
  const src = render?.src ?? (icon ? thumbnailPath(icon) : null)
  if (!src) return <span className="text-sm text-muted-foreground">{sid}</span>
  return (
    <img
      src={src}
      alt={sid}
      draggable={false}
      className={cn('max-w-none select-none', className)}
      // A quarter of the render's own size (its full size filled the screen); the mirrored look is how the object is placed.
      style={{ ...(render ? { width: render.w * LOOK_SCALE, height: render.h * LOOK_SCALE } : undefined), ...(guardRotationOf(sid) >= 10 ? { transform: 'scaleX(-1)' } : undefined) }}
    />
  )
}

export default function BorderGuardStyleDialog({ open, onOpenChange, value, onSelect }: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-fit max-h-[90vh] overflow-auto">
        <DialogHeader>
          <DialogTitle>{t('tree.scriptTemplateForms.keyLock.chooseLook')}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap items-end justify-center gap-4">
          {BORDER_GUARD_STYLES.map((sid) => (
            <button
              key={sid}
              type="button"
              onClick={() => { onSelect(sid); onOpenChange(false) }}
              className={cn(
                'flex flex-col items-center gap-2 rounded-md border-2 p-4 transition-colors hover:bg-accent/50',
                value === sid ? 'border-primary' : 'border-border hover:border-primary/50',
              )}
            >
              <GuardLookImage sid={sid} />
              <span className="text-sm font-medium">{t(`tree.scriptTemplateForms.keyLock.look.${sid}` as 'tree.scriptTemplateForms.keyLock.look.fort_campaign')}</span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
