import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// Which view of the custom hero editor was used last: the form, or the game's own hero window ("Game view").
export type HeroEditorView = 'form' | 'game'

interface HeroEditorViewState {
  view: HeroEditorView
  setView: (view: HeroEditorView) => void
}

export const useHeroEditorViewStore = create<HeroEditorViewState>()(
  persist(
    (set) => ({
      view: 'form',
      setView: (view) => set({ view }),
    }),
    { name: 'oe-hero-editor-view', version: 1 },
  ),
)
