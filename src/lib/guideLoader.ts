import i18n from '@/lib/i18n'
// ─── Guide Markdown loader ────────────────────────────────────────────────────
// Loads all .md files in src/data/guides/ at build time via Vite glob. A translation of an article lives in
// src/data/guides/<language code>/<same file name>; an article without one is shown in English.
// Each file has YAML frontmatter (title, category, order) followed by
// sections delimited by ## headings. Notes and warnings are expressed as
// blockquotes prefixed with **Note:** or **Warning:** at the end of a section.
//
// This replaces the manual index.json + individual .json article files.
// To add a new guide: drop a .md file in src/data/guides/ — no registry needed.

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GuideSection {
  /** Stable anchor for links and search hits: the `{#id}` written after the heading, else a slug of it. Same in every language when the id is written. */
  id: string
  heading?: string
  body: string
  note?: string
  warning?: string
}

export interface GuideArticle {
  id: string
  title: string
  category: string
  sections: GuideSection[]
}

export interface GuideArticleMeta {
  id: string
  title: string
  category: string
  order: number
}

export interface GuideCategory {
  id: string
  label: string
}

export interface GuideIndex {
  categories: GuideCategory[]
  articles: GuideArticleMeta[]
}

// ─── Category labels ──────────────────────────────────────────────────────────
// Adding a new category: add an entry here and use the id in guide frontmatter.

const CATEGORY_LABELS: Record<string, string> = {
  // The manual (the editor itself), then the quest guides.
  'start':           'Start',
  'map':             'Map',
  'generate':        'Generate',
  'check':           'Check',
  'app':             'App',
  'quests':          'Quests',
  'getting-started': 'Getting Started',
  'concepts':        'Core Concepts',
  'recipes':         'Recipes & Patterns',
  'troubleshooting': 'Gotchas & Workarounds',
}

/** UI-language name of a category; an unknown id is shown as is. */
export function guideCategoryLabel(id: string, fallback: string): string {
  const key = `guides.categories.${id}`
  return i18n.exists(key) ? i18n.t(key as 'guides.categories.recipes') : fallback
}

// ─── Raw file glob ────────────────────────────────────────────────────────────

const rawGlob = import.meta.glob('../data/guides/**/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const BASE_CODE = 'en'

/** language code -> article id -> raw markdown. The English files sit directly in guides/, a translation in guides/<code>/. */
const rawByLanguage = new Map<string, Map<string, string>>()
for (const [path, raw] of Object.entries(rawGlob)) {
  const code = path.match(/guides\/([a-z-]+)\/[^/]+\.md$/)?.[1] ?? BASE_CODE
  if (!rawByLanguage.has(code)) rawByLanguage.set(code, new Map())
  rawByLanguage.get(code)!.set(idFromPath(path), raw)
}

/** The markdown of an article in the UI language, or in English when it has not been translated. */
function rawFor(id: string): string | undefined {
  return rawByLanguage.get(i18n.language)?.get(id) ?? rawByLanguage.get(BASE_CODE)?.get(id)
}

// ─── Parsers ──────────────────────────────────────────────────────────────────

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  if (!raw.startsWith('---')) return { meta: {}, body: raw }
  const end = raw.indexOf('\n---', 3)
  if (end === -1) return { meta: {}, body: raw }
  const fmBlock = raw.slice(3, end).trim()
  const body = raw.slice(end + 4).trimStart()
  const meta: Record<string, string> = {}
  for (const line of fmBlock.split('\n')) {
    const colon = line.indexOf(':')
    if (colon === -1) continue
    meta[line.slice(0, colon).trim()] = line.slice(colon + 1).trim()
  }
  return { meta, body }
}

/** `## Heading {#anchor}`: the anchor is part of the heading line in the file and is not shown. */
const HEADING_ID = /\s*\{#([A-Za-z0-9_-]+)\}\s*$/

function slugOf(heading: string, index: number): string {
  const slug = heading.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return slug || `s${index}`
}

function parseSections(body: string): GuideSection[] {
  // Split on lines that start a new ## heading
  const parts = body.split(/\n(?=## )/)
  const sections: GuideSection[] = []

  for (const part of parts) {
    const trimmed = part.trim()
    if (!trimmed) continue

    let heading: string | undefined
    let anchor: string | undefined
    let content: string

    if (trimmed.startsWith('## ')) {
      const nl = trimmed.indexOf('\n')
      const line = nl === -1 ? trimmed.slice(3).trim() : trimmed.slice(3, nl).trim()
      anchor = line.match(HEADING_ID)?.[1]
      heading = line.replace(HEADING_ID, '').trim()
      content = nl === -1 ? '' : trimmed.slice(nl + 1).trim()
    } else {
      content = trimmed
    }

    // Extract > **Note:** and > **Warning:** lines from the section body
    let note: string | undefined
    let warning: string | undefined
    const bodyLines: string[] = []

    for (const line of content.split('\n')) {
      const noteMatch = line.match(/^>\s*\*\*Note:\*\*\s*(.+)/)
      const warnMatch = line.match(/^>\s*\*\*Warning:\*\*\s*(.+)/)
      if (noteMatch) { note = noteMatch[1]; continue }
      if (warnMatch) { warning = warnMatch[1]; continue }
      // Skip blank blockquote continuation lines adjacent to note/warning
      if (line.match(/^>\s*$/) && (note !== undefined || warning !== undefined)) continue
      bodyLines.push(line)
    }

    // Unique within the article, so a link always lands on one section.
    let id = anchor ?? (heading !== undefined ? slugOf(heading, sections.length) : 'intro')
    while (sections.some((s) => s.id === id)) id = `${id}-${sections.length}`

    sections.push({
      id,
      ...(heading !== undefined ? { heading } : {}),
      body: bodyLines.join('\n').trim(),
      ...(note     !== undefined ? { note }    : {}),
      ...(warning  !== undefined ? { warning } : {}),
    })
  }

  return sections
}

function idFromPath(path: string): string {
  return path.replace(/^.*\//, '').replace(/\.md$/, '')
}

// ─── Parsed article map (eager — all built at module load time) ───────────────

const parsedArticles = new Map<string, GuideArticle>()

function parseArticle(id: string, raw: string): GuideArticle {
  const { meta, body } = parseFrontmatter(raw)
  return {
    id,
    title:    meta['title']    ?? id,
    category: meta['category'] ?? 'uncategorized',
    sections: parseSections(body),
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/** Build the full guide index from all parsed .md files. */
export function buildGuideIndex(): GuideIndex {
  const articleMetas: GuideArticleMeta[] = []

  // Category and order come from the English file, so a translation cannot reorder the list.
  for (const [id, raw] of rawByLanguage.get(BASE_CODE) ?? []) {
    const { meta } = parseFrontmatter(raw)
    const localized = parseFrontmatter(rawFor(id) ?? raw).meta
    articleMetas.push({
      id,
      title:    localized['title'] ?? meta['title'] ?? id,
      category: meta['category'] ?? 'uncategorized',
      order:    parseInt(meta['order'] ?? '99', 10),
    })
  }

  // Stable order: by category declaration order, then by article order within category
  const categoryOrder = Object.keys(CATEGORY_LABELS)
  articleMetas.sort((a, b) => {
    const catDiff = categoryOrder.indexOf(a.category) - categoryOrder.indexOf(b.category)
    return catDiff !== 0 ? catDiff : a.order - b.order
  })

  // Only include categories that have at least one article
  const usedCategories = new Set(articleMetas.map((a) => a.category))
  const categories: GuideCategory[] = categoryOrder
    .filter((id) => usedCategories.has(id))
    .map((id) => ({ id, label: CATEGORY_LABELS[id] ?? id }))

  return { categories, articles: articleMetas }
}

function articleSync(id: string): GuideArticle | undefined {
  const raw = rawFor(id)
  if (raw === undefined) return undefined
  const key = `${i18n.language}:${id}`
  let article = parsedArticles.get(key)
  if (!article) {
    article = parseArticle(id, raw)
    parsedArticles.set(key, article)
  }
  return article
}

/** Load a guide article by ID. Synchronous — all content is eager-loaded. */
export async function loadGuideArticle(id: string): Promise<GuideArticle> {
  const article = articleSync(id)
  if (!article) return Promise.reject(new Error(`Unknown guide article: ${id}`))
  return article
}

/** Every article in the UI language (English where untranslated), in the order of the index; category comes from the English file. */
export function listGuideArticles(): GuideArticle[] {
  return buildGuideIndex().articles.flatMap((meta) => {
    const article = articleSync(meta.id)
    return article ? [{ ...article, category: meta.category }] : []
  })
}
