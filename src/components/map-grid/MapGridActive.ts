// Whether the Map Grid is the view on screen. The grid stays mounted under the Quests editor and the Game Database so its camera, selection and
// tool survive, and it is rebuilt from the map only once; while it is covered its animation loops must stand still.

import { createContext, useContext } from 'react'

export const MapGridActiveContext = createContext(true)

export function useMapGridActive(): boolean {
  return useContext(MapGridActiveContext)
}
