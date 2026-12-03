// The Map Grid's background reference image. Session-only (the bytes are never saved with the map or the settings); a store rather than Map Grid state so that "Map from image"
// can hand the picture it was built from to the grid it opens.

import { create } from 'zustand'
import { imageMimeType } from '@/lib/map-grid/image-decode'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'

interface BackgroundImageState {
  url: string | null
  setImage: (fileName: string, buffer: ArrayBuffer) => void
  clear: () => void
}

export const useBackgroundImageStore = create<BackgroundImageState>((set, get) => ({
  url: null,
  setImage: (fileName, buffer) => {
    const previous = get().url
    if (previous) URL.revokeObjectURL(previous)
    set({ url: URL.createObjectURL(new Blob([buffer], { type: imageMimeType(fileName) })) })
  },
  clear: () => {
    const previous = get().url
    if (previous) URL.revokeObjectURL(previous)
    set({ url: null })
  },
}))

// A picture belongs to the map it was loaded for: opening, creating or clearing another map drops it.
let lastSerial = useMapDocumentStore.getState().documentSerial
useMapDocumentStore.subscribe((state) => {
  if (state.documentSerial === lastSerial) return
  lastSerial = state.documentSerial
  useBackgroundImageStore.getState().clear()
})
