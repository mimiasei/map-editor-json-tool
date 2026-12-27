// One flat colour per object group: the Map Grid's canvas swatch layer and the prefab library's previews.

import type { GridGroup } from '@/lib/map-grid/tile-index'

export const GROUP_COLORS: Record<GridGroup, string> = {
  units: '#e0554f',
  artifacts: '#c9a227',
  spawners: '#4f7fe0',
  interactables: '#5fae5a',
  resources: '#c97fe0',
  decorations: '#8a8a8a',
  zones: '#3fb8af',
}
