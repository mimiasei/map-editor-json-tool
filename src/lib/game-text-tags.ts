// The markup of the game's texts, as parts the description editor offers instead of making the user remember it. Every name here
// was counted in Core.zip's English texts (Dec 2026): Positive_effect 2058x, Negative_effect 129x, Attention_Yellow 7x; the 13 icon
// codes below are all the `[icon:X]` tags used.

export const TEXT_STYLES = [
  { id: 'Positive_effect', key: 'positive' },
  { id: 'Negative_effect', key: 'negative' },
  { id: 'Attention_Yellow', key: 'highlight' },
] as const

export type TextStyleKey = (typeof TEXT_STYLES)[number]['key']

/** The inline icon codes, in the order the menu shows them (the stats first). */
export const TEXT_ICON_CODES = ['ATK', 'DEF', 'SP', 'KNW', 'LUCK', 'MOR', 'HP', 'SPD', 'INIT', 'DMG', 'PDMG', 'MDMG', 'ADMG'] as const

/** The key of a code's sprite in the extracted UI sprites (see ui_export.py). */
export function textIconSpriteKey(code: string): string {
  return `hero_texticon_${code.toLowerCase()}`
}

export interface TextEdit {
  value: string
  selectionStart: number
  selectionEnd: number
}

/** Wraps the selection in a tag pair; with nothing selected the pair is inserted with the caret between. */
export function wrapSelection(value: string, start: number, end: number, open: string, close: string): TextEdit {
  const next = value.slice(0, start) + open + value.slice(start, end) + close + value.slice(end)
  return { value: next, selectionStart: start + open.length, selectionEnd: end + open.length }
}

/** Replaces the selection with `text` and puts the caret after it. */
export function insertText(value: string, start: number, end: number, text: string): TextEdit {
  const caret = start + text.length
  return { value: value.slice(0, start) + text + value.slice(end), selectionStart: caret, selectionEnd: caret }
}
