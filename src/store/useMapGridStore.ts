// ─── Map Grid selection store ────────────────────────────────────────────────
// Which tile is selected in the Map Grid dialog's cell-info column (issue
// #125). Kept in its own store (rather than local useState in
// MapGridDialog.tsx) so AppShell's panel-sync broadcast effect can read it
// via getState() for the undocked cross-window mirror, same as it already
// does for useScenarioStore/useMapContextStore.

import { create } from 'zustand'
import type { ObjectClipboard } from '@/lib/map-grid/clipboard'

const FUZZY_KEY = 'oe-map-grid-fuzzy-edge'
function loadFuzzy(): { on: boolean; width: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(FUZZY_KEY) ?? 'null') as { on?: unknown; width?: unknown } | null
    const width = typeof raw?.width === 'number' ? Math.min(5, Math.max(1, Math.round(raw.width))) : 1
    return { on: raw?.on === true, width }
  } catch { return { on: false, width: 1 } }
}
function saveFuzzy(on: boolean, width: number): void {
  try { localStorage.setItem(FUZZY_KEY, JSON.stringify({ on, width })) } catch { /* private mode: the setting just isn't kept */ }
}

interface MapGridStore {
  /** The tile area painting is limited to (1 = selected, one byte per tile), or null for the whole map. Not part of the document's undo. */
  selectionMask: Uint8Array | null
  setSelectionMask: (mask: Uint8Array | null) => void
  /** On the edge of the area, object tools place only non-blocking objects. */
  fuzzyEdge: boolean
  /** How many tiles in from the area's edge the fuzzy edge reaches (1-5). */
  fuzzyEdgeWidth: number
  setFuzzyEdge: (on: boolean, width?: number) => void
  /** Tile node clicked in the grid, or null if none/cleared. */
  selectedNode: number | null
  /** True once the user closes the column via its own X — the column stays
   *  hidden until a new cell is clicked (selectNode always reopens it). */
  columnClosed: boolean
  focusRequest: FocusRequest | null
  /** Copied objects (Ctrl+C in the Select tool). Kept here, not in the dialog, so it survives closing the Map Grid. */
  clipboard: ObjectClipboard | null
  setClipboard: (clipboard: ObjectClipboard | null) => void
  selectNode: (node: number) => void
  closeColumn: () => void
  requestFocus: (x: number, z: number) => void
  clearFocusRequest: () => void
}

interface FocusRequest { x: number; z: number; requestId: number }

let nextFocusRequestId = 0

export const useMapGridStore = create<MapGridStore>((set, get) => ({
    selectionMask: null,
    setSelectionMask: (selectionMask) => set({ selectionMask }),
    fuzzyEdge: loadFuzzy().on,
    fuzzyEdgeWidth: loadFuzzy().width,
    setFuzzyEdge: (on, width) => {
      const w = width ?? get().fuzzyEdgeWidth
      saveFuzzy(on, w)
      set({ fuzzyEdge: on, fuzzyEdgeWidth: w })
    },
    selectedNode: null,
    columnClosed: false,
    focusRequest: null,
    clipboard: null,
    setClipboard: (clipboard) => set({ clipboard }),
    selectNode: (node) => set({ selectedNode: node, columnClosed: false }),
    closeColumn: () => set({ columnClosed: true }),
    requestFocus: (x, z) => set({ focusRequest: { x, z, requestId: ++nextFocusRequestId } }),
    clearFocusRequest: () => set({ focusRequest: null }),
}))
