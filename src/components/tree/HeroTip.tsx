// ─── Game-style hover tooltips of the hero window's "Game view" ──────────────
// The game shows a dark framed box with a gold title when a slot, icon or button of its hero window is hovered. These are drawn
// inside the scaled canvas (so they scale with the window) at a spot given in the canvas's own coordinates. Texts are the game's
// own and carry its tags: <style=Positive_effect>..</style> (green), <b>..</b> and [icon:ATK].

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { HeroSprite } from '@/lib/ui-skin'

const SERIF = "Georgia, 'Times New Roman', serif"
const CREAM = '#f3e9d2'
const GOLD = '#d9b673'
const GREEN = '#8be04e'

// The inline icons of the game's texts that the hero window's sprites cover; the others (speed, initiative, HP, damage) are not
// extracted and are left out.
const INLINE_ICONS: Record<string, string> = {
  ATK: 'hero_icon_stats_attack',
  DEF: 'hero_icon_stats_defence',
  SP: 'hero_icon_stats_spellpower',
  KNW: 'hero_icon_stats_intelligence',
}

/** Renders a game text with its style, bold and icon tags. */
export function RichText({ text, art }: { text: string; art: Record<string, HeroSprite> | null }) {
  const out: ReactNode[] = []
  let green = false
  let bold = false
  let key = 0
  for (const part of text.split(/(<style=[A-Za-z_]+>|<\/style>|<b>|<\/b>|\[icon:[A-Za-z]+\]|\n)/)) {
    if (!part) continue
    if (part.startsWith('<style=')) green = part.includes('Positive')
    else if (part === '</style>') green = false
    else if (part === '<b>') bold = true
    else if (part === '</b>') bold = false
    else if (part === '\n') out.push(<br key={key++} />)
    else if (part.startsWith('[icon:')) {
      const sprite = art?.[INLINE_ICONS[part.slice(6, -1)]]
      if (sprite) out.push(<img key={key++} src={sprite.url} alt="" draggable={false} style={{ height: '1em', verticalAlign: '-0.15em', margin: '0 2px' }} />)
    } else {
      out.push(<span key={key++} style={{ color: green ? GREEN : undefined, fontWeight: bold ? 700 : undefined }}>{part}</span>)
    }
  }
  return <>{out}</>
}

interface TipBoxProps {
  /** The hovered rectangle in canvas coordinates; the box is placed against it. */
  at: CSSProperties
  place?: 'above' | 'below'
  width?: number
  title?: string
  children?: ReactNode
  /** The window canvas's width, so the box stays inside it. */
  canvasWidth?: number
}

/** The framed box itself. */
export function HeroTipBox({ at, place = 'below', width = 300, title, children, canvasWidth = 798 }: TipBoxProps) {
  const left = Math.max(4, Math.min(canvasWidth - width - 4, (at.left as number) + (at.width as number) / 2 - width / 2))
  const pos: CSSProperties =
    place === 'below'
      ? { top: (at.top as number) + (at.height as number) + 8 }
      : { top: (at.top as number) - 8, transform: 'translateY(-100%)' }
  return (
    <div
      role="tooltip"
      style={{
        position: 'absolute',
        left,
        width,
        boxSizing: 'border-box',
        padding: '10px 14px',
        background: '#1b1d33',
        border: '2px solid #6f6e82',
        borderRadius: 6,
        boxShadow: 'inset 0 0 0 2px #1b1d33, inset 0 0 0 3px #3d3c55, 0 6px 18px rgba(0,0,0,0.6)',
        color: CREAM,
        fontFamily: SERIF,
        fontSize: 15,
        lineHeight: 1.35,
        pointerEvents: 'none',
        zIndex: 50,
        ...pos,
      }}
    >
      {title && <div style={{ color: GOLD, fontWeight: 700, fontSize: 16, marginBottom: 6 }}>{title}</div>}
      {children}
    </div>
  )
}

/** Hover state for a tooltip: spread `handlers` on the hovered element and render `box` beside it. */
export function useTip() {
  const [on, setOn] = useState(false)
  return { on, handlers: { onMouseEnter: () => setOn(true), onMouseLeave: () => setOn(false) } }
}

/** A transparent hover area with a tooltip, for things that are not clickable (icons, labels). */
export function HoverTip(p: Omit<TipBoxProps, 'children'> & { children?: ReactNode }) {
  const { on, handlers } = useTip()
  return (
    <>
      <div {...handlers} style={{ ...p.at, position: 'absolute' }} />
      {on && <HeroTipBox {...p} />}
    </>
  )
}

/** The tallest the enlarged picture gets, even when the text box is taller (picked by the user on a screenshot). */
const MAX_ART = 190

/** The same framed box for things outside the scaled canvas (the browser popovers): fixed beside a screen rectangle, on the right
 *  of it when there is room, else on the left. Portalled to the body so no popover clips it. `art` is a larger picture shown next to
 *  the box at the box's own height. */
export function ScreenTip({ rect, title, width = 300, art, children }: { rect: DOMRect; title?: string; width?: number; art?: string; children?: ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [artSize, setArtSize] = useState(0)
  // The picture is square and as tall as the text box, which is only known once the text has laid out.
  useLayoutEffect(() => { if (art && boxRef.current) setArtSize(Math.min(boxRef.current.offsetHeight, MAX_ART)) }, [art, children, title])
  const room = width + (art ? 220 : 0) + 24
  const fitsRight = rect.right + room < window.innerWidth
  const top = Math.max(8, Math.min(window.innerHeight - 220, rect.top))
  const side: CSSProperties = fitsRight ? { left: rect.right + 12 } : { right: window.innerWidth - rect.left + 12 }
  return createPortal(
    <div role="tooltip" style={{ position: 'fixed', top, display: 'flex', gap: 10, alignItems: 'flex-start', pointerEvents: 'none', zIndex: 200, ...side }}>
      <div
        ref={boxRef}
        style={{
          width, boxSizing: 'border-box', padding: '10px 14px', background: '#1b1d33', border: '2px solid #6f6e82', borderRadius: 6,
          boxShadow: 'inset 0 0 0 2px #1b1d33, inset 0 0 0 3px #3d3c55, 0 6px 18px rgba(0,0,0,0.6)', color: CREAM, fontFamily: SERIF, fontSize: 15, lineHeight: 1.35,
        }}
      >
        {title && <div style={{ color: GOLD, fontWeight: 700, fontSize: 16, marginBottom: 6 }}>{title}</div>}
        {children}
      </div>
      {art && artSize > 0 && (
        <img
          src={art}
          alt=""
          draggable={false}
          style={{ order: fitsRight ? 1 : -1, width: artSize, height: artSize, objectFit: 'contain', borderRadius: 6, background: '#1b1d33', border: '2px solid #6f6e82', boxSizing: 'border-box', boxShadow: '0 6px 18px rgba(0,0,0,0.6)' }}
        />
      )}
    </div>,
    document.body,
  )
}
