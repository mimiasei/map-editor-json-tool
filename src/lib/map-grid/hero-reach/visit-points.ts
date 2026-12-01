// ─── Visit points and starts for the hero reach overlay ───────────────────────
// Which placed objects a hero walks to (and the tiles he stands on to use them), classified with the Map Grid's own helpers.

import type { CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import type { PlacedObject } from '@/types/map-context'
import { accessNodesFor, PLAYER_START_SIDS } from '@/lib/map-grid/reachability-validation'
import { groupOf } from '@/lib/map-grid/tile-index'
import { resolveInteractableSubcategory } from '@/lib/map-grid/interactable-subcategories'
import { nativeBiomeOf } from './movement-model'

export type VisitKind = 'mine' | 'dwelling' | 'interactable' | 'resource' | 'randomCity' | 'portal' | 'encounter'

export const VISIT_KINDS: VisitKind[] = ['mine', 'dwelling', 'interactable', 'resource', 'randomCity', 'portal', 'encounter']

export interface VisitPoint {
  key: string
  sid: string
  kind: VisitKind
  /** The tile of the object itself, where its marker sits. */
  node: number
  /** The tiles a hero stands on to use it. */
  accessNodes: number[]
}

export interface ReachStart {
  key: string
  /** 1-based player slot (0 when the start has none). */
  owner: number
  /** City or hero start. */
  isCity: boolean
  /** The tile the hero begins on. */
  node: number
  factionSid?: string
  heroSid?: string
  /** Native biome from the faction or hero, null when random. */
  native: number | null
}

function kindOf(item: PlacedObject, catalog: GameCatalog | null): VisitKind | null {
  if (item.type === 2) return 'encounter'
  if (item.type !== 0) return null
  if (item.sid === 'random-squad') return 'encounter'
  if (item.sid === 'random-city' || (item.isCity && !PLAYER_START_SIDS.has(item.sid))) return 'randomCity'
  if (item.sid === 'random-res' || item.sid === 'random-item') return 'resource'
  const group = groupOf(item, catalog)
  if (group === 'resources' || group === 'artifacts') return 'resource'
  if (group === 'interactables') {
    const sub = resolveInteractableSubcategory(item.sid)
    if (sub === 'mines') return 'mine'
    if (sub === 'dwellings') return 'dwelling'
    if (sub === 'portals') return 'portal'
    return 'interactable'
  }
  if (group === 'spawners' && item.sid === 'random-hire') return 'interactable'
  return null
}

export function collectVisitPoints(placedObjects: PlacedObject[], catalogById: Map<string, CatalogMapObject>, catalog: GameCatalog | null, sizeX: number): VisitPoint[] {
  const out: VisitPoint[] = []
  for (const item of placedObjects) {
    if (item.type === 0 && PLAYER_START_SIDS.has(item.sid)) continue
    const kind = kindOf(item, catalog)
    if (!kind) continue
    const accessNodes = accessNodesFor(item, catalogById, sizeX)
    if (accessNodes.length === 0) continue
    out.push({ key: item.key, sid: item.sid, kind, node: item.node, accessNodes })
  }
  return out
}

export function collectStarts(placedObjects: PlacedObject[], catalogById: Map<string, CatalogMapObject>, catalog: GameCatalog | null, sizeX: number): ReachStart[] {
  const out: ReachStart[] = []
  for (const item of placedObjects) {
    if (item.type !== 0 || !PLAYER_START_SIDS.has(item.sid)) continue
    const access = accessNodesFor(item, catalogById, sizeX)
    const info = item.spawnerInfo
    out.push({
      key: item.key,
      owner: info?.owner ?? 0,
      isCity: item.sid === 'city-spawner',
      node: access[0] ?? item.node,
      factionSid: info?.factionSid,
      heroSid: info?.heroSid,
      native: nativeBiomeOf({ factionSid: info?.factionSid, heroSid: info?.heroSid }, catalog),
    })
  }
  return out
}
