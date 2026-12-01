// ─── Map Grid "Reach" settings ────────────────────────────────────────────────
// What the hero-reach overlay shows and the movement numbers it uses. Persisted in its own localStorage key, like the other Map Grid view settings.

import { create } from 'zustand'
import { DEFAULT_MOVEMENT, type MovementParams } from '@/lib/map-grid/hero-reach/movement-model'
import type { VisitKind } from '@/lib/map-grid/hero-reach/visit-points'
import { MAX_REACH_DAYS } from '@/lib/map-grid/hero-reach/reach-world'

const KEY = 'oe-map-grid-reach'

export interface ReachSettings {
  /** The overlay is on. */
  enabled: boolean
  /** How many days of walking are shown. */
  days: number
  range: boolean
  dayLines: boolean
  routes: boolean
  /** Routes to every visit point a player can reach, not only the ones that player reaches first. */
  routesAll: boolean
  animate: boolean
  /** Routes between the players' starts. */
  routesToPlayers: boolean
  visit: Record<VisitKind, boolean>
  /** Mark visit points no start can reach. */
  showUnreachable: boolean
  guardsBlock: boolean
  portals: boolean
  movement: MovementParams
  /** Start key to a faction id, or 'none' (no native terrain), overriding what the map says. */
  factionOverride: Record<string, string>
  /** Start keys hidden from the overlay. */
  hidden: string[]
}

export const DEFAULT_REACH: ReachSettings = {
  enabled: false,
  days: 3,
  range: true,
  dayLines: true,
  routes: true,
  routesAll: false,
  animate: true,
  routesToPlayers: false,
  visit: { mine: true, dwelling: true, interactable: true, resource: true, randomCity: true, portal: true, encounter: false },
  showUnreachable: true,
  guardsBlock: false,
  portals: true,
  movement: DEFAULT_MOVEMENT,
  factionOverride: {},
  hidden: [],
}

function load(): ReachSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<ReachSettings> | null
    if (!raw) return DEFAULT_REACH
    return {
      ...DEFAULT_REACH,
      ...raw,
      days: Math.min(MAX_REACH_DAYS, Math.max(1, Math.round(raw.days ?? DEFAULT_REACH.days))),
      visit: { ...DEFAULT_REACH.visit, ...raw.visit },
      movement: { ...DEFAULT_MOVEMENT, ...raw.movement },
    }
  } catch {
    return DEFAULT_REACH
  }
}

interface ReachStore {
  settings: ReachSettings
  update: (patch: Partial<ReachSettings>) => void
  reset: () => void
}

export const useReachStore = create<ReachStore>((set, get) => ({
  settings: load(),
  update: (patch) => {
    const settings = { ...get().settings, ...patch }
    try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* private mode: the settings are just not kept */ }
    set({ settings })
  },
  reset: () => {
    try { localStorage.removeItem(KEY) } catch { /* nothing to remove */ }
    set({ settings: DEFAULT_REACH })
  },
}))
