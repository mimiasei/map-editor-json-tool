// Runs the hero reach search for every start of the open map while the Reach overlay is on, a moment after the last edit or setting change.
// The search is fast (about 30 ms per start at 512x512), so it runs on the main thread, after a short debounce.

import { useEffect, useState } from 'react'
import { useCatalogStore } from '@/store/useCatalogStore'
import type { MapContext } from '@/types/map-context'
import { nativeBiomeOfFaction } from '@/lib/map-grid/hero-reach/movement-model'
import { searchReach, type ReachResult } from '@/lib/map-grid/hero-reach/reach-search'
import { prepareReachWorld, type ReachWorld } from '@/lib/map-grid/hero-reach/reach-world'
import { computeVisitReach, type VisitReach } from '@/lib/map-grid/hero-reach/reach-visits'
import type { ReachStart } from '@/lib/map-grid/hero-reach/visit-points'
import { useReachStore } from '@/store/useReachStore'

export interface PlayerReach {
  start: ReachStart
  /** Native biome used (the faction override applied). */
  native: number | null
  /** Colour slot, stable for a given start order. */
  colorIndex: number
  result: ReachResult
}

export interface ReachData {
  world: ReachWorld
  players: PlayerReach[]
  /** Who gets to each visit point first, and when. */
  visits: VisitReach[]
}

const DEBOUNCE_MS = 250

export function useHeroReach(context: MapContext | null): { data: ReachData | null; computing: boolean } {
  const catalog = useCatalogStore((s) => s.catalog)
  const enabled = useReachStore((s) => s.settings.enabled)
  const movement = useReachStore((s) => s.settings.movement)
  const guardsBlock = useReachStore((s) => s.settings.guardsBlock)
  const portals = useReachStore((s) => s.settings.portals)
  const factionOverride = useReachStore((s) => s.settings.factionOverride)
  const [data, setData] = useState<ReachData | null>(null)
  const [computing, setComputing] = useState(false)
  // Only what the search reads, so a change to anything else (a label, a marker) does not restart it.
  const tilesMap = context?.tilesMap
  const roadsMap = context?.roadsMap
  const levelsMap = context?.levelsMap
  const climbsMap = context?.climbsMap
  const waterMap = context?.waterMap
  const placedObjects = context?.placedObjects

  useEffect(() => {
    const ctx = context
    if (!enabled || !ctx || ctx.sizeX <= 0 || ctx.sizeZ <= 0) { setData(null); setComputing(false); return }
    setComputing(true)
    const timer = window.setTimeout(() => {
      const world = prepareReachWorld(ctx, catalog, movement, { guardsBlock, portals })
      const players: PlayerReach[] = world.starts.map((start, i) => {
        const override = factionOverride[start.key]
        const native = override ? (override === 'none' ? null : nativeBiomeOfFaction(override)) : start.native
        return { start, native, colorIndex: start.owner > 0 ? start.owner - 1 : i, result: searchReach(world.input, start.node, native) }
      })
      setData({ world, players, visits: computeVisitReach(world.visitPoints, players) })
      setComputing(false)
    }, DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, catalog, movement, guardsBlock, portals, factionOverride, tilesMap, roadsMap, levelsMap, climbsMap, waterMap, placedObjects, context?.sizeX, context?.sizeZ])

  return { data, computing }
}
