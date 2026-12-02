// ─── A panel the user can drag inside its positioned parent ─────────────────
// Shared by the Map Grid's ToolToaster (anchored top-right) and the minimap (top-left). The panel sits at its anchor corner and is moved
// with a CSS translate; the offset is clamped so the whole panel stays inside the parent, kept for the session and in localStorage, and a
// double click on the handle puts it back. Only the handle element gets the pointer handlers, so the panel's own buttons keep their clicks.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

export interface DragOffset {
  dx: number
  dy: number
}

export type DragAnchor = 'top-left' | 'top-right'

const MARGIN = 16
const cache = new Map<string, DragOffset>()

function load(storageKey: string): DragOffset {
  const cached = cache.get(storageKey)
  if (cached) return cached
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) ?? 'null') as Partial<DragOffset> | null
    if (raw && Number.isFinite(raw.dx) && Number.isFinite(raw.dy)) return { dx: raw.dx as number, dy: raw.dy as number }
  } catch { /* not remembered */ }
  return { dx: 0, dy: 0 }
}

function remember(storageKey: string, offset: DragOffset): void {
  cache.set(storageKey, offset)
  try { localStorage.setItem(storageKey, JSON.stringify(offset)) } catch { /* not remembered */ }
}

/** `baseTop`: how far below the parent's top edge the panel starts (its own CSS top), so it can still be dragged all the way up and down. */
export function useDraggableOffset(storageKey: string, anchor: DragAnchor, resetTitle?: string, baseTop = 0) {
  const ref = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState<DragOffset>(() => load(storageKey))
  const drag = useRef<{ x: number; y: number; from: DragOffset } | null>(null)

  // Keeps the whole panel inside the parent: at its start (a smaller window than when it was left) and while dragging. From the anchor
  // corner it may go as far across as the parent is wide, and as far down as it is tall.
  const clamp = useCallback((o: DragOffset): DragOffset => {
    const el = ref.current
    const parent = el?.offsetParent as HTMLElement | null
    if (!el || !parent) return o
    const across = Math.max(0, parent.clientWidth - el.offsetWidth - MARGIN)
    const down = Math.max(0, parent.clientHeight - el.offsetHeight - MARGIN - baseTop)
    const dx = anchor === 'top-right' ? Math.min(0, Math.max(-across, o.dx)) : Math.max(0, Math.min(across, o.dx))
    return { dx, dy: Math.max(-baseTop, Math.min(down, o.dy)) }
  }, [anchor, baseTop])

  useLayoutEffect(() => { setOffset((o) => clamp(o)) }, [clamp])
  useEffect(() => {
    const onResize = () => setOffset((o) => clamp(o))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [clamp])

  const handleProps = {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      drag.current = { x: e.clientX, y: e.clientY, from: offset }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      setOffset(clamp({ dx: d.from.dx + e.clientX - d.x, dy: d.from.dy + e.clientY - d.y }))
    },
    onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
      if (!drag.current) return
      drag.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      remember(storageKey, offset)
    },
    onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
      if (!drag.current) return
      drag.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      remember(storageKey, offset)
    },
    onDoubleClick: () => {
      setOffset({ dx: 0, dy: 0 })
      remember(storageKey, { dx: 0, dy: 0 })
    },
    title: resetTitle,
  }

  return { ref, offset, handleProps }
}
