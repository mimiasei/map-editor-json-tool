import { useState, useEffect, useMemo, Fragment } from 'react'
import { useGuideStore } from '@/store/useGuideStore'
import { useGuideIndex, loadGuideArticle } from '@/hooks/useGuideData'
import type { GuideArticle as GuideArticleType } from '@/hooks/useGuideData'
import GuideArticle from './GuideArticle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Search, ChevronLeft, ChevronRight, ArrowLeft } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'
import { guideCategoryLabel } from '@/lib/guideLoader'
import { searchGuides, foldForSearch, type GuideSearchHit } from '@/lib/guide-search'

/** The categories of the manual (the editor itself); the rest are the quest guides. The landing page shows the manual's articles first. */
const MANUAL_CATEGORIES = ['start', 'map', 'generate', 'check', 'app', 'quests']
const LANDING_CARDS = 6

/** The snippet with the searched words marked. The fold keeps the text's length, so positions in the folded text are positions in the snippet. */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  const folded = foldForSearch(text)
  const marks: [number, number][] = []
  for (const term of terms) {
    let from = 0
    for (let at = folded.indexOf(term, from); at !== -1; at = folded.indexOf(term, from)) {
      marks.push([at, at + term.length])
      from = at + term.length
    }
  }
  marks.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const m of marks) {
    const last = merged[merged.length - 1]
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1])
    else merged.push([...m])
  }
  let pos = 0
  return (
    <>
      {merged.map(([a, b], i) => {
        const before = text.slice(pos, a)
        pos = b
        return (
          <Fragment key={i}>
            {before}
            <mark className="rounded-sm bg-amber-400/40 text-foreground">{text.slice(a, b)}</mark>
          </Fragment>
        )
      })}
      {text.slice(pos)}
    </>
  )
}

/**
 * The inner content of the Guides panel.
 * Used both inside GuidesDialog (docked) and PanelShell (undocked Tauri window).
 * Reads all state from useGuideStore — no props needed.
 */
export function GuidesContent() {
  const { t, i18n } = useTranslation()
  const { activeArticleId, activeSectionId, history, navigateTo, goBack, clearActiveSection } = useGuideStore()
  const guideIndex = useGuideIndex()

  const [search, setSearch] = useState('')
  const [article, setArticle] = useState<GuideArticleType | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!activeArticleId) { setArticle(null); setLoadError(null); return }
    let cancelled = false
    setLoadError(null)
    loadGuideArticle(activeArticleId)
      .then((a) => { if (!cancelled) setArticle(a) })
      .catch((e) => { if (!cancelled) setLoadError(String(e)) })
    return () => { cancelled = true }
  }, [activeArticleId, i18n.language])

  const query = search.trim()
  // searchGuides reads the UI language itself, so the language has to re-run it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hits = useMemo<GuideSearchHit[]>(() => (query.length >= 2 ? searchGuides(query) : []), [query, i18n.language])

  const articlesByCategory = (categoryId: string) =>
    guideIndex.articles.filter((a) => a.category === categoryId).sort((a, b) => a.order - b.order)

  const articleTitle = (id: string) => guideIndex.articles.find((a) => a.id === id)?.title ?? id
  const categoryLabel = (id: string) => guideCategoryLabel(id, guideIndex.categories.find((c) => c.id === id)?.label ?? id)

  // The articles in reading order (the index is sorted by category, then order), for Previous and Next.
  const position = guideIndex.articles.findIndex((a) => a.id === activeArticleId)
  const previous = position > 0 ? guideIndex.articles[position - 1] : null
  const next = position >= 0 && position < guideIndex.articles.length - 1 ? guideIndex.articles[position + 1] : null
  const activeCategory = guideIndex.articles.find((a) => a.id === activeArticleId)?.category

  const open = (articleId: string, sectionId?: string) => { navigateTo(articleId, sectionId); setSearch('') }
  const landing = guideIndex.articles.filter((a) => MANUAL_CATEGORIES.includes(a.category)).slice(0, LANDING_CARDS)

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Search */}
      <div className="px-3 py-2 border-b border-border shrink-0 flex items-center gap-2">
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" title={t('guides.guidesPanel.back')} disabled={history.length === 0} onClick={goBack}>
          <ArrowLeft className="h-3.5 w-3.5" />
        </Button>
        <div className="relative flex-1">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="pl-7 h-7 text-xs"
            placeholder={t('guides.guidesPanel.searchGuides')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Sidebar */}
        <ScrollArea className="w-44 shrink-0 border-r border-border">
          <nav className="p-2 space-y-3">
            {guideIndex.categories.map((cat) => {
              const visible = articlesByCategory(cat.id)
              if (visible.length === 0) return null
              return (
                <div key={cat.id}>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground px-2 mb-1">
                    {categoryLabel(cat.id)}
                  </p>
                  {visible.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => open(a.id)}
                      className={cn(
                        'w-full text-left px-2 py-1 rounded text-xs flex items-center justify-between gap-1',
                        activeArticleId === a.id && !query
                          ? 'bg-accent text-accent-foreground'
                          : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
                      )}
                    >
                      <span className="truncate">{articleTitle(a.id)}</span>
                      {activeArticleId === a.id && !query && <ChevronRight className="h-3 w-3 shrink-0" />}
                    </button>
                  ))}
                </div>
              )
            })}
          </nav>
        </ScrollArea>

        {/* Search results, or the article body */}
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-4">
            {query.length >= 2 && (
              hits.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('guides.guidesPanel.noResults')}</p>
              ) : (
                <ul className="space-y-1">
                  {hits.map((h) => (
                    <li key={`${h.articleId}#${h.sectionId}`}>
                      <button type="button" onClick={() => open(h.articleId, h.sectionId)} className="w-full rounded-md px-2 py-1.5 text-left hover:bg-accent/50">
                        <span className="block text-xs font-medium text-foreground">
                          {h.articleTitle}{h.heading ? ` › ${h.heading}` : ''}
                        </span>
                        <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">{categoryLabel(h.category)}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground"><Highlighted text={h.snippet} terms={h.terms} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              )
            )}
            {query.length < 2 && !activeArticleId && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">{t('guides.guidesPanel.selectAGuideFromThe')}</p>
                <div className="grid grid-cols-2 gap-2">
                  {landing.map((a) => (
                    <button key={a.id} type="button" onClick={() => open(a.id)}
                      className="rounded-md border border-border p-2 text-left hover:bg-accent/50">
                      <span className="block text-[10px] uppercase tracking-wide text-muted-foreground">{categoryLabel(a.category)}</span>
                      <span className="block text-xs font-medium">{a.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {query.length < 2 && activeArticleId && loadError && <p className="text-xs text-destructive">{t('guides.guidesPanel.failedToLoad', { loadError })}</p>}
            {query.length < 2 && activeArticleId && !loadError && !article && <p className="text-xs text-muted-foreground">{t('shared.loading')}</p>}
            {query.length < 2 && article && (
              <>
                {activeCategory && <p className="mb-1 text-[10px] uppercase tracking-wide text-muted-foreground">{categoryLabel(activeCategory)}</p>}
                <GuideArticle
                  title={article.title}
                  sections={article.sections}
                  // Only once the article for the link is the one on screen, so the target is not spent on the previous article.
                  activeSectionId={article.id === activeArticleId ? activeSectionId : null}
                  onSectionShown={clearActiveSection}
                />
                <div className="mt-6 flex items-center justify-between gap-2 border-t border-border pt-3">
                  {previous ? (
                    <Button variant="ghost" size="sm" className="h-auto max-w-[48%] justify-start whitespace-normal py-1 text-left text-xs" title={t('guides.guidesPanel.previous')} onClick={() => open(previous.id)}>
                      <ChevronLeft className="mr-1 h-3 w-3 shrink-0" />{previous.title}
                    </Button>
                  ) : <span />}
                  {next ? (
                    <Button variant="ghost" size="sm" className="h-auto max-w-[48%] justify-end whitespace-normal py-1 text-right text-xs" title={t('guides.guidesPanel.next')} onClick={() => open(next.id)}>
                      {next.title}<ChevronRight className="ml-1 h-3 w-3 shrink-0" />
                    </Button>
                  ) : <span />}
                </div>
              </>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}

export default GuidesContent
