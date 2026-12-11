// ─── The Regions tool's state and strokes ────────────────────────────────────────────────────────────────────────────────────────────────────
// Forest and Mountains are hints (useRegionHintsStore) that Generate on Map fills; Arctic is Snow terrain, written into the map like any terrain paint; Erase removes hints. A freehand
// stroke is staged in local state (so the overlay shows it) and committed on pointer-up, like the Player Areas tool; a rectangle commits on release.

import { useCallback, useRef, useState } from 'react'
import { REGION_FOREST, REGION_MOUNTAIN, REGION_NONE, useRegionHintsStore, type RegionHint } from '@/store/useRegionHintsStore'

export type RegionKind = 'forest' | 'mountain' | 'arctic' | 'erase'
export const SNOW_BIOME = 4

const HINT_OF: Record<Exclude<RegionKind, 'arctic'>, RegionHint> = { forest: REGION_FOREST, mountain: REGION_MOUNTAIN, erase: REGION_NONE }

export function useRegionTool(options: { sizeX: number; sizeZ: number; paintArctic: (nodes: number[]) => void }) {
  const { sizeX, sizeZ } = options
  const [kind, setKind] = useState<RegionKind | null>(null)
  const [staged, setStaged] = useState<Map<number, RegionKind>>(new Map())
  const paintingRef = useRef(false)
  const arcticRef = useRef(options.paintArctic)
  arcticRef.current = options.paintArctic

  const stop = useCallback(() => {
    paintingRef.current = false
    setKind(null)
    setStaged((prev) => (prev.size ? new Map() : prev))
  }, [])

  /** Marks `tiles` (the brush's footprint) with the armed kind; shown by the overlay until `commit`. */
  const stage = useCallback((tiles: number[], armed: RegionKind) => {
    setStaged((prev) => {
      if (tiles.every((n) => prev.get(n) === armed)) return prev
      const next = new Map(prev)
      for (const n of tiles) next.set(n, armed)
      return next
    })
  }, [])

  const applyNodes = useCallback((nodes: number[], armed: RegionKind) => {
    if (nodes.length === 0) return
    if (armed === 'arctic') arcticRef.current(nodes)
    else useRegionHintsStore.getState().paint(nodes, HINT_OF[armed], sizeX, sizeZ)
  }, [sizeX, sizeZ])

  const commit = useCallback(() => {
    if (staged.size === 0) return
    const byKind = new Map<RegionKind, number[]>()
    for (const [node, k] of staged) byKind.set(k, [...(byKind.get(k) ?? []), node])
    setStaged(new Map())
    for (const [k, nodes] of byKind) applyNodes(nodes, k)
  }, [staged, applyNodes])

  /** Drops the stroke being drawn without committing it. */
  const discard = useCallback(() => setStaged((prev) => (prev.size ? new Map() : prev)), [])

  return { kind, setKind, staged, paintingRef, stop, stage, applyNodes, commit, discard }
}
