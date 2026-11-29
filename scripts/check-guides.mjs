// Checks the in-app guides and manual (src/data/guides): every translation has the same articles, the same section ids in the same order, the
// same guide: links, valid front matter, and every guide: link points at an existing article and section. Warns about long sections and about
// **bold** UI labels of the manual that are not a value in that language's UI file (the manual should use the interface's own words).
// Usage: npm run check:guides   (exit code 1 when an error is found; warnings do not fail)

import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const guidesDir = join(root, 'src', 'data', 'guides')
const LANGS = ['fr', 'de', 'nb', 'pl', 'uk', 'ru']
/** The articles that make up the manual (the rest are the older quest guides): their bold labels are checked against the UI text. */
const MANUAL_CATEGORIES = new Set(['start', 'map', 'generate', 'check', 'app', 'quests'])
const MAX_SECTION_WORDS = 80

const errors = []
const warnings = []
const err = (m) => errors.push(m)
const warn = (m) => warnings.push(m)

function parse(file) {
  const raw = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) return { meta: {}, sections: [], body: raw, ok: false }
  const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]))
  const sections = []
  for (const part of m[2].split(/\n(?=## )/)) {
    const t = part.trim()
    if (!t) continue
    const head = t.startsWith('## ') ? t.split('\n')[0].slice(3) : null
    const id = head ? head.match(/\{#([A-Za-z0-9_-]+)\}\s*$/)?.[1] : '(intro)'
    sections.push({ id, head, text: head ? t.split('\n').slice(1).join('\n') : t })
  }
  return { meta, sections, body: m[2], ok: true }
}

const links = (body) => [...body.matchAll(/guide:([a-z0-9-]+)(?:#([A-Za-z0-9_-]+))?/g)].map((x) => (x[2] ? `${x[1]}#${x[2]}` : x[1]))

const english = new Map()
for (const f of readdirSync(guidesDir).filter((x) => x.endsWith('.md'))) english.set(f.replace(/\.md$/, ''), parse(join(guidesDir, f)))

// English: front matter, section ids, links resolve
for (const [id, a] of english) {
  if (!a.ok || !a.meta.title || !a.meta.category || !a.meta.order) err(`${id}: front matter needs title, category and order`)
  const ids = a.sections.map((s) => s.id)
  if (MANUAL_CATEGORIES.has(a.meta.category)) {
    for (const s of a.sections) if (s.head && !s.id) err(`${id}: heading "${s.head}" has no {#id}`)
    if (new Set(ids).size !== ids.length) err(`${id}: duplicate section id`)
    for (const s of a.sections) {
      const words = s.text.split(/\s+/).filter(Boolean).length
      if (words > MAX_SECTION_WORDS) warn(`${id}#${s.id}: ${words} words (over ${MAX_SECTION_WORDS})`)
    }
  }
  for (const l of links(a.body)) {
    const [target, section] = l.split('#')
    const t = english.get(target)
    if (!t) err(`${id}: link to unknown article "${target}"`)
    else if (section && !t.sections.some((s) => s.id === section)) err(`${id}: link to unknown section "${target}#${section}"`)
  }
}

// Translations
for (const code of LANGS) {
  const dir = join(guidesDir, code)
  if (!existsSync(dir)) { err(`${code}: no folder`); continue }
  const files = new Set(readdirSync(dir).filter((x) => x.endsWith('.md')).map((x) => x.replace(/\.md$/, '')))
  const ui = JSON.parse(readFileSync(join(root, 'src', 'locales', `${code}.json`), 'utf8'))
  const uiValues = new Set()
  ;(function walk(o) { for (const v of Object.values(o)) typeof v === 'string' ? uiValues.add(v.replace(/\s*\{\{[^}]*\}\}.*$/, '').replace(/[\s(]+$/, '').replace(/[:：]\s*$/, '').trim().toLowerCase()) : walk(v) })(ui)
  for (const [id, en] of english) {
    if (!files.has(id)) { err(`${code}/${id}: missing translation`); continue }
    const tr = parse(join(dir, `${id}.md`))
    if (!tr.ok || !tr.meta.title) err(`${code}/${id}: front matter needs a title`)
    const a = en.sections.map((s) => s.id).join(',')
    const b = tr.sections.map((s) => s.id).join(',')
    if (en.meta.category && MANUAL_CATEGORIES.has(en.meta.category) && a !== b) err(`${code}/${id}: section ids differ (en: ${a} / ${code}: ${b})`)
    else if (en.sections.length !== tr.sections.length) err(`${code}/${id}: ${tr.sections.length} sections, English has ${en.sections.length}`)
    if ([...new Set(links(en.body))].sort().join() !== [...new Set(links(tr.body))].sort().join()) err(`${code}/${id}: guide: links differ from English`)
    if (MANUAL_CATEGORIES.has(en.meta.category)) {
      for (const s of tr.sections) {
        const words = s.text.split(/\s+/).filter(Boolean).length
        if (words > MAX_SECTION_WORDS * 1.3) warn(`${code}/${id}#${s.id}: ${words} words`)
      }
      // The glossary defines terms; they are not UI labels.
      if (id !== 'glossary') for (const m of tr.body.matchAll(/\*\*([^*]+)\*\*/g)) {
        const label = m[1].replace(/[:：]\s*$/, '').trim().toLowerCase()
        if (!uiValues.has(label) && label.split(/\s+/).length <= 5) warn(`${code}/${id}: **${m[1]}** is not a UI text in ${code}.json`)
      }
    }
  }
  for (const f of files) if (!english.has(f)) err(`${code}/${f}: no English article of that name`)
}

for (const w of warnings) console.log('warning:', w)
for (const e of errors) console.log('ERROR:', e)
console.log(`${english.size} articles, ${LANGS.length} translations: ${errors.length} error(s), ${warnings.length} warning(s)`)
process.exit(errors.length > 0 ? 1 : 0)
