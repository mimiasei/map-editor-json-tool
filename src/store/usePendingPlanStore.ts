// What the map-from-image window hands to Generate on map: the plan (if the description made one) and the order to finish the map as soon as the dialog opens.
// A map made from a picture is always finished that way, with or without a plan.
// It belongs to one map (`serial` is that map's documentSerial); another map being loaded makes it stale and Generate on map ignores it.

import { create } from 'zustand'
import type { PlannedTemplate } from '@/components/common/MapPlanPanel'

interface PendingPlanState {
  planned: PlannedTemplate | null
  serial: number
  /** Generate on map finishes the map by itself as soon as it opens (the plan is the description of a finished map). */
  autoFinish: boolean
  /** What AI Map Setup already did to the painting for the plan (cities added), for the result panel. */
  notes: string[]
  set: (planned: PlannedTemplate | null, serial: number, autoFinish?: boolean, notes?: string[]) => void
  clear: () => void
}

export const usePendingPlanStore = create<PendingPlanState>((set) => ({
  planned: null,
  serial: -1,
  autoFinish: false,
  notes: [],
  set: (planned, serial, autoFinish = false, notes = []) => set({ planned, serial, autoFinish, notes }),
  clear: () => set({ planned: null, serial: -1, autoFinish: false, notes: [] }),
}))
