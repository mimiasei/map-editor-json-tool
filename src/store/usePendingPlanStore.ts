// A plan made in the map-from-image window waits here for Generate on map, which applies it to the map that window created.
// It belongs to one map (`serial` is that map's documentSerial); another map being loaded makes it stale and Generate on map ignores it.

import { create } from 'zustand'
import type { PlannedTemplate } from '@/components/common/MapPlanPanel'

interface PendingPlanState {
  planned: PlannedTemplate | null
  serial: number
  set: (planned: PlannedTemplate, serial: number) => void
  clear: () => void
}

export const usePendingPlanStore = create<PendingPlanState>((set) => ({
  planned: null,
  serial: -1,
  set: (planned, serial) => set({ planned, serial }),
  clear: () => set({ planned: null, serial: -1 }),
}))
