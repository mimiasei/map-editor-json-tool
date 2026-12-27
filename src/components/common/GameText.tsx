// A game text ("<style=Positive_effect>+4 [icon:SP]</style> Spell Power") as readable rich text: green for positive values, bold where
// the game bolds, its inline icons when they are extracted (otherwise left out: the words after them already name the stat) and
// "X" where the number is not in the data.

import type { ReactNode } from 'react'
import { useHeroArt } from '@/hooks/useHeroArt'
import { textIconSpriteKey } from '@/lib/game-text-tags'

const TAGS = /(<style=[A-Za-z_]+>|<\/style>|<b>|<\/b>|<i>|<\/i>|\[icon:[A-Za-z]+\]|\n)/

/** The text with every game tag removed, for places that cannot render styles (tooltips, search). */
export function plainGameText(text: string): string {
  return text.replace(/<\/?style[^>]*>|<\/?[bi]>/g, '').replace(/\s*\[icon:[A-Za-z]+\]/g, '').replace(/\{\d\}/g, 'X')
}

/** True when the text still has an amount the data could not fill in. */
export function hasUnknownAmount(text: string): boolean {
  return /\{\d\}/.test(text)
}

/** `onDark`: the surface is dark in every theme (the game's tooltip look), so the white icons stay as they are. */
export default function GameText({ text, className, onDark }: { text: string; className?: string; onDark?: boolean }) {
  const art = useHeroArt()
  const out: ReactNode[] = []
  let positive = false
  let negative = false
  let attention = false
  let bold = false
  let italic = false
  let key = 0
  for (const part of text.replace(/\{\d\}/g, 'X').split(TAGS)) {
    if (!part) continue
    if (part.startsWith('<style=')) {
      positive = part.includes('Positive')
      negative = part.includes('Negative')
      attention = part.includes('Attention')
    } else if (part === '</style>') {
      positive = false
      negative = false
      attention = false
    } else if (part === '<b>') bold = true
    else if (part === '</b>') bold = false
    else if (part === '<i>') italic = true
    else if (part === '</i>') italic = false
    else if (part === '\n') out.push(<br key={key++} />)
    else if (part.startsWith('[icon:')) {
      const sprite = art?.[textIconSpriteKey(part.slice(6, -1))]
      // The game's icons are white; on a light surface they are inverted to black.
      if (sprite) out.push(<img key={key++} src={sprite.url} alt="" draggable={false} className={onDark ? undefined : 'invert dark:invert-0'} style={{ height: '1.1em', width: 'auto', display: 'inline', verticalAlign: '-0.2em', margin: '0 2px' }} />)
    }
    else {
      const cls = [positive ? 'font-semibold text-emerald-600 dark:text-emerald-400' : '', negative ? 'font-semibold text-red-600 dark:text-red-400' : '', attention ? 'font-semibold text-amber-500' : '', bold ? 'font-bold' : '', italic ? 'italic' : ''].filter(Boolean).join(' ')
      out.push(cls ? <span key={key++} className={cls}>{part.replace(/^\s+(?=\S)/, ' ')}</span> : part)
    }
  }
  return <span className={className}>{out}</span>
}
