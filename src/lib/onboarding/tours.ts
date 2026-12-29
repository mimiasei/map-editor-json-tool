// ─── Tutorial definitions ────────────────────────────────────────────────────
// Short on purpose: each step is one action or one look, and every text is a locale key (onboarding.<tour>.<step>Title / Body).
// Targets are CSS selectors; the first visible match is highlighted, so a step can point at the start screen cell or the
// toolbar button, whichever is on screen. The attributes are `data-tour` on the components themselves.

import type { TourId } from '@/store/useOnboardingStore'

export interface TourStep {
  /** Locale key suffix: `onboarding.<tour>.<key>Title` and `...Body`. */
  key: string
  targets: string[]
  /** 'click': the user clicks the highlighted element, then the tour moves on. 'next': the card has a Next button. */
  advance: 'click' | 'next'
}

export const TOURS: Record<TourId, TourStep[]> = {
  create: [
    { key: 'newMap', targets: ['[data-tour="new-map"]'], advance: 'click' },
    { key: 'createMap', targets: ['[data-tour="new-map-create"]'], advance: 'click' },
    { key: 'paintMode', targets: ['[data-tour="paint-mode"]'], advance: 'click' },
    // The tool steps point at the tool's button but wait for Next: the user clicks the tool, works on the map, then moves on.
    { key: 'terrain', targets: ['[data-hotkey-tool="toolTerrain"]'], advance: 'next' },
    { key: 'level', targets: ['[data-hotkey-tool="toolLevel"]'], advance: 'next' },
    { key: 'water', targets: ['[data-hotkey-tool="toolWater"]'], advance: 'next' },
    { key: 'spawner', targets: ['[data-hotkey-tool="toolSpawner"]'], advance: 'next' },
    { key: 'objects', targets: ['[data-hotkey-tool="toolObjects"]'], advance: 'next' },
    { key: 'encounter', targets: ['[data-hotkey-tool="toolEncounter"]'], advance: 'next' },
    { key: 'validate', targets: ['[data-tour="validate"]'], advance: 'click' },
  ],
  generate: [
    { key: 'randomMap', targets: ['[data-tour="random-map"]', '[data-tour="new-map-more"]'], advance: 'click' },
    { key: 'sizePlayers', targets: ['[data-tour="rmg-size-players"]'], advance: 'next' },
    { key: 'generate', targets: ['[data-tour="rmg-generate"]'], advance: 'click' },
    { key: 'openMap', targets: ['[data-tour="rmg-open"]'], advance: 'click' },
  ],
}
