// ─── Guide and manual search ─────────────────────────────────────────────────
// Full-text search over every article in the UI language (an article without a translation is searched in English, as it is shown).
// All typed words must appear (any order); a hit in the title weighs most, then the section heading, then the text. Letters are folded to
// their base letter and lower case, so "gelande" finds "Gelände". The fold keeps the text's length, so a match position in the folded text
// is also the position in the original, which the snippet is cut from.

import i18n from '@/lib/i18n'
import { listGuideArticles, type GuideArticle } from '@/lib/guideLoader'

export interface GuideSearchHit {
  articleId: string
  articleTitle: string
  category: string
  sectionId: string
  /** The section's heading; absent for the intro text before the first heading. */
  heading?: string
  /** A piece of the section's text around the first match, markdown removed. */
  snippet: string
  /** The folded query words, for marking the match in the snippet. */
  terms: string[]
  score: number
}

interface IndexedSection {
  article: GuideArticle
  sectionId: string
  heading?: string
  foldedTitle: string
  foldedHeading: string
  foldedText: string
  text: string
}

const MIN_TERM_LENGTH = 2
const SNIPPET_LENGTH = 90

/** Lower case, accents and marks removed, one character out for every character in (so indexes line up). */
export function foldForSearch(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    const base = c.normalize('NFD')[0] ?? c
    out += (base.toLowerCase()[0] ?? base)
  }
  return out
}

/** Markdown syntax out of a piece of text: links keep their label, emphasis marks, table bars and list bullets go. */
function plainText(markdown: string): string {
  return markdown
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#]/g, '')
    .replace(/^\s*[-+]\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/^[\s:-]+$/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const indexByLanguage = new Map<string, IndexedSection[]>()

function indexFor(language: string): IndexedSection[] {
  const cached = indexByLanguage.get(language)
  if (cached) return cached
  const out: IndexedSection[] = []
  for (const article of listGuideArticles()) {
    for (const section of article.sections) {
      const text = plainText([section.body, section.note ?? '', section.warning ?? ''].join(' '))
      out.push({
        article,
        sectionId: section.id,
        heading: section.heading,
        foldedTitle: foldForSearch(article.title),
        foldedHeading: foldForSearch(section.heading ?? ''),
        foldedText: foldForSearch(text),
        text,
      })
    }
  }
  indexByLanguage.set(language, out)
  return out
}

function snippetAround(text: string, folded: string, terms: string[]): string {
  let at = -1
  for (const term of terms) {
    const i = folded.indexOf(term)
    if (i !== -1 && (at === -1 || i < at)) at = i
  }
  if (at === -1) return text.slice(0, SNIPPET_LENGTH)
  const start = Math.max(0, at - 25)
  const end = Math.min(text.length, start + SNIPPET_LENGTH)
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`
}

export function searchGuides(query: string, limit = 30): GuideSearchHit[] {
  const terms = foldForSearch(query).split(/\s+/).filter((t) => t.length >= MIN_TERM_LENGTH)
  if (terms.length === 0) return []
  const hits: GuideSearchHit[] = []
  for (const s of indexFor(i18n.language)) {
    let score = 0
    let all = true
    for (const term of terms) {
      const inTitle = s.foldedTitle.includes(term)
      const inHeading = s.foldedHeading.includes(term)
      const inText = s.foldedText.includes(term)
      if (!inTitle && !inHeading && !inText) { all = false; break }
      score += (inTitle ? 6 : 0) + (inHeading ? 4 : 0) + (inText ? 1 : 0)
      // A word that starts with the term reads as a better match than the term in the middle of one.
      if (s.foldedHeading.startsWith(term) || s.foldedHeading.includes(` ${term}`)) score += 1
    }
    if (!all) continue
    hits.push({
      articleId: s.article.id,
      articleTitle: s.article.title,
      category: s.article.category,
      sectionId: s.sectionId,
      heading: s.heading,
      snippet: snippetAround(s.text, s.foldedText, terms),
      terms,
      score,
    })
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit)
}
