import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// Select tool bar layout choices that outlive the dialog: whether the "What to copy" strip under the bar is folded to one line.
interface SelectBarState {
  copyStripHidden: boolean
  setCopyStripHidden: (hidden: boolean) => void
}

export const useSelectBarStore = create<SelectBarState>()(
  persist(
    (set) => ({
      copyStripHidden: false,
      setCopyStripHidden: (copyStripHidden) => set({ copyStripHidden }),
    }),
    { name: 'oe-select-bar', version: 1 },
  ),
)
