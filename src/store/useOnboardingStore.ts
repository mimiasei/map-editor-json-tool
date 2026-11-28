import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type TourId = 'create' | 'generate'

// Only `welcomeDismissed` and `completed` survive a restart; a tour in progress starts over.
interface OnboardingState {
  welcomeDismissed: boolean
  completed: Record<TourId, boolean>
  activeTour: TourId | null
  step: number
  /** Zoom (1 = 100%) the Map Grid applies to the next map it shows, then clears; set by the "Create a map" tutorial. */
  pendingZoom: number | null
  setPendingZoom: (zoom: number | null) => void
  setWelcomeDismissed: (dismissed: boolean) => void
  startTour: (id: TourId) => void
  goToStep: (step: number) => void
  endTour: (finished: boolean) => void
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set, get) => ({
      welcomeDismissed: false,
      completed: { create: false, generate: false },
      activeTour: null,
      step: 0,
      pendingZoom: null,
      setPendingZoom: (zoom) => set({ pendingZoom: zoom }),
      setWelcomeDismissed: (dismissed) => set({ welcomeDismissed: dismissed }),
      startTour: (id) => set({ activeTour: id, step: 0 }),
      goToStep: (step) => set({ step }),
      endTour: (finished) => {
        const { activeTour, completed } = get()
        set({ activeTour: null, step: 0, pendingZoom: null, completed: finished && activeTour ? { ...completed, [activeTour]: true } : completed })
      },
    }),
    {
      name: 'oe-onboarding',
      // v2: starting a tutorial used to set welcomeDismissed, which hid the welcome for good without the checkbox. Reset what that stored.
      version: 2,
      migrate: (stored) => ({ ...(stored as object), welcomeDismissed: false }),
      partialize: (s) => ({ welcomeDismissed: s.welcomeDismissed, completed: s.completed }),
    },
  ),
)
