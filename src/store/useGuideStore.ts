import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface GuidePlace {
  articleId: string | null
  sectionId: string | null
}

interface GuideStore {
  /** Currently displayed article ID, or null for the index */
  activeArticleId: string | null
  /** Section of the active article to scroll to and highlight; set by a link or a search hit, consumed by the article view. */
  activeSectionId: string | null
  /** The places visited before the current one, for the Back button. */
  history: GuidePlace[]
  /** Annotation paths the user has dismissed this session + persisted across reloads */
  dismissedAnnotations: string[]
  /** Annotations loaded from the active template (_annotations map) */
  templateAnnotations: Record<string, string>

  navigateTo(articleId: string, sectionId?: string): void
  goBack(): void
  clearActiveSection(): void
  dismissAnnotation(path: string): void
  clearDismissedAnnotations(): void
}

const MAX_HISTORY = 30

export const useGuideStore = create<GuideStore>()(
  persist(
    (set) => ({
      activeArticleId: null,
      activeSectionId: null,
      history: [],
      dismissedAnnotations: [],
      templateAnnotations: {},

      navigateTo(articleId, sectionId) {
        set((s) => {
          const here: GuidePlace = { articleId: s.activeArticleId, sectionId: s.activeSectionId }
          const moved = here.articleId !== articleId || (sectionId ?? null) !== here.sectionId
          return {
            activeArticleId: articleId,
            activeSectionId: sectionId ?? null,
            history: moved && here.articleId ? [...s.history, here].slice(-MAX_HISTORY) : s.history,
          }
        })
      },

      goBack() {
        set((s) => {
          const previous = s.history[s.history.length - 1]
          if (!previous) return s
          return { activeArticleId: previous.articleId, activeSectionId: previous.sectionId, history: s.history.slice(0, -1) }
        })
      },

      clearActiveSection() {
        set({ activeSectionId: null })
      },

      dismissAnnotation(path) {
        set((s) => ({
          dismissedAnnotations: s.dismissedAnnotations.includes(path)
            ? s.dismissedAnnotations
            : [...s.dismissedAnnotations, path],
        }))
      },

      clearDismissedAnnotations() {
        set({ dismissedAnnotations: [] })
      },
    }),
    {
      name: 'oe-guide-store',
      // Only the dismissed annotations survive a restart; where the reader stands and its history start over.
      partialize: (s) => ({
        dismissedAnnotations: s.dismissedAnnotations,
      }),
    },
  ),
)
