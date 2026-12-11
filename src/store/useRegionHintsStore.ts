// The Regions tool's hint layer: per map tile "this is meant to be forest" or "meant to be mountains", for Generate on Map to fill with trees and ranges.
// Session-only by choice (never saved with the map, not part of its undo history) and dropped when another map is loaded or started, like the Generate-on-map report.
// Arctic is not a hint: it is Snow terrain, written into the map.

import { create } from 'zustand'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'

export const REGION_NONE = 0
export const REGION_FOREST = 1
export const REGION_MOUNTAIN = 2
export type RegionHint = typeof REGION_NONE | typeof REGION_FOREST | typeof REGION_MOUNTAIN

interface RegionHintsState {
  sizeX: number
  sizeZ: number
  /** One byte per tile in node order (node = z * sizeX + x); empty until something is painted. */
  hints: Uint8Array
  /** Tiles carrying a hint, per kind. */
  forestTiles: number
  mountainTiles: number
  /** Whether the overlay shows while no Regions brush is armed. */
  visible: boolean
  paint: (nodes: readonly number[], kind: RegionHint, sizeX: number, sizeZ: number) => void
  clear: () => void
  setVisible: (visible: boolean) => void
}

const EMPTY = new Uint8Array(0)

export const useRegionHintsStore = create<RegionHintsState>((set, get) => ({
  sizeX: 0, sizeZ: 0, hints: EMPTY, forestTiles: 0, mountainTiles: 0, visible: true,
  paint: (nodes, kind, sizeX, sizeZ) => {
    const current = get()
    // A copy, so subscribers see a new array; the tool's strokes are one commit each, not one per pointer move.
    const hints = current.sizeX === sizeX && current.sizeZ === sizeZ && current.hints.length === sizeX * sizeZ ? current.hints.slice() : new Uint8Array(sizeX * sizeZ)
    for (const n of nodes) if (n >= 0 && n < hints.length) hints[n] = kind
    let forestTiles = 0
    let mountainTiles = 0
    for (let i = 0; i < hints.length; i++) { if (hints[i] === REGION_FOREST) forestTiles++; else if (hints[i] === REGION_MOUNTAIN) mountainTiles++ }
    set({ sizeX, sizeZ, hints, forestTiles, mountainTiles })
  },
  clear: () => set({ sizeX: 0, sizeZ: 0, hints: EMPTY, forestTiles: 0, mountainTiles: 0 }),
  setVisible: (visible) => set({ visible }),
}))

// Hints belong to the map they were painted on: opening, creating or clearing another map drops them.
let lastSerial = useMapDocumentStore.getState().documentSerial
useMapDocumentStore.subscribe((state) => {
  if (state.documentSerial === lastSerial) return
  lastSerial = state.documentSerial
  useRegionHintsStore.getState().clear()
})
