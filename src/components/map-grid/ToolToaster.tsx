// ─── Map Grid — floating tool bar ─────────────────────────────────────────────
// A small panel in the map view that holds everything about the tool in use, with an X in its corner that ends the tool. It starts at the top
// right and can be dragged by its title; it stays where it was put (also for the next tool and the next session), and a double click on the
// title puts it back. Tools whose actions used to be a row of bare icons in the toolbar (Select first) put them here, labelled.
// It sits inside the map view's positioned container; the pointer handlers keep clicks on it from reaching the grid underneath.
// The dragging itself is useDraggableOffset, shared with the minimap.

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Cancel } from '@/components/ui/icons'
import { useDraggableOffset } from '@/hooks/useDraggableOffset'

interface Props {
  title: ReactNode
  onClose: () => void
  closeTitle?: string
  children: ReactNode
}

const STORAGE_KEY = 'oe-tool-toaster-offset'

export default function ToolToaster({ title, onClose, closeTitle, children }: Props) {
  const { t } = useTranslation()
  const { ref, offset, handleProps } = useDraggableOffset(STORAGE_KEY, 'top-right', t('mapGrid.mapGridDialog.toasterMoveTitle'))

  return (
    <div
      ref={ref}
      className="absolute right-2 top-2 z-[1000] w-64 rounded-lg bg-popover/95 p-2 text-xs shadow-lg ring-1 ring-border"
      style={{ transform: `translate(${offset.dx}px, ${offset.dy}px)` }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      data-nodrag
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        {/* The title is the handle: the X and the panel's own buttons keep their clicks. */}
        <div className="flex-1 cursor-grab touch-none select-none active:cursor-grabbing" {...handleProps}>
          <span className="text-sm font-semibold">{title}</span>
        </div>
        <Button variant="ghost" size="icon" className="h-6 w-6" title={closeTitle} onClick={onClose}>
          <Cancel className="h-3.5 w-3.5" />
        </Button>
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  )
}
