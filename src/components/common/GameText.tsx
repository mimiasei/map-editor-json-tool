// A game text ("<style=Positive_effect>+4 [icon:SP]</style> Spell Power") as readable rich text: green for positive values, bold where
// the game bolds, no inline icon tags (the words after them already name the stat) and "X" where the number is not in the data.

import type { ReactNode } from 'react'

const TAGS = /(<style=[A-Za-z_]+>|<\/style>|<b>|<\/b>|\[icon:[A-Za-z]+\]|\n)/

/** The text with every game tag removed, for places that cannot render styles (tooltips, search). */
export function plainGameText(text: string): string {
  return text.replace(/<\/?style[^>]*>|<\/?b>/g, '').replace(/\s*\[icon:[A-Za-z]+\]/g, '').replace(/\{\d\}/g, 'X')
}

/** True when the text still has an amount the data could not fill in. */
export function hasUnknownAmount(text: string): boolean {
  return /\{\d\}/.test(text)
}

export default function GameText({ text, className }: { text: string; className?: string }) {
  const out: ReactNode[] = []
  let positive = false
  let negative = false
  let bold = false
  let key = 0
  for (const part of text.replace(/\{\d\}/g, 'X').split(TAGS)) {
    if (!part) continue
    if (part.startsWith('<style=')) {
      positive = part.includes('Positive')
      negative = part.includes('Negative')
    } else if (part === '</style>') {
      positive = false
      negative = false
    } else if (part === '<b>') bold = true
    else if (part === '</b>') bold = false
    else if (part === '\n') out.push(<br key={key++} />)
    else if (part.startsWith('[icon:')) continue
    else {
      const cls = [positive ? 'font-semibold text-emerald-600 dark:text-emerald-400' : '', negative ? 'font-semibold text-red-600 dark:text-red-400' : '', bold ? 'font-bold' : ''].filter(Boolean).join(' ')
      out.push(cls ? <span key={key++} className={cls}>{part.replace(/^\s+(?=\S)/, ' ')}</span> : part)
    }
  }
  return <span className={className}>{out}</span>
}
