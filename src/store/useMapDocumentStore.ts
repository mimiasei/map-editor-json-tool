// ─── In-memory .map document (issue #195 follow-up) ─────────────────────────
// Holds the currently-open .map's container (header + chunks) entirely in
// memory, mirroring how useScenarioStore already holds the JSON scenario
// document — every edit applies directly here via applyEdit(), and nothing
// touches disk until an explicit commitToDisk() (the app's unified Save).
// Undo/redo is zundo temporal() over `container`, same `limit: 100`
// convention useScenarioStore's own temporal() already uses, and the same
// `store.temporal.getState().clear()` self-reference pattern
// useScenarioStore's setScenario/resetScenario already establish for
// resetting history on a fresh load.

import { create } from 'zustand'
import { temporal } from 'zundo'
import { applyMapEdit, writeMapChunks, type MapSaveEdit, type MapSaveResult } from '@/lib/map-save'
import { withFreshMapHash, type MapContainer } from '@/lib/map-write'
import type { ScenarioFile } from '@/types/scenario'
import type { RawMapBlocks } from '@/lib/map-parser'
import { extractMapContext } from '@/lib/map-extract'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useStackOrderStore } from '@/store/useStackOrderStore'
import { findMapValidationIssues, type MapValidationIssue } from '@/lib/map-grid/map-validation'
import { computeBoundsAutoFix } from '@/lib/map-grid/bounds-autofix'
import { computeEntranceAutoFix } from '@/lib/map-grid/entrance-autofix'
import { duplicateEncounterIds } from '@/lib/map-grid/encounter-dedupe'
import { computeIsolationFix } from '@/lib/map-grid/isolation-autofix'
import { computeReachabilityAutoFix, findUnreachablePlacements, type UnreachablePlacement } from '@/lib/map-grid/reachability-validation'

// Same re-run-to-convergence rationale as auto-fix-pass.ts's own identical
// constants (used by the RMG/H3-import orchestration layer) — a single
// entrance or reachability auto-fix pass only ever computes against one
// static snapshot, so re-deriving and re-running until a pass makes no
// further changes catches fixes that only became visible after an earlier
// fix in the same run. Capped, not unbounded, for the same reason.
const MAX_ENTRANCE_AUTOFIX_PASSES = 5
const MAX_REACHABILITY_AUTOFIX_PASSES = 5

/** Cheap in-memory equivalent of parseMapFile's gzip-then-JSON-parse pass —
 *  reused here so applyEdit can re-sync useMapContextStore on every single
 *  edit without a wasteful gzip round-trip; writeMapChunks still goes
 *  through the real parseMapFile against the actual written bytes, since
 *  that's the one place "what really landed on disk" matters. Missing
 *  chunks become `{}`, matching parseMapFile's own fallback for a map that
 *  ships with fewer than 4 blocks. */
export function containerToRawBlocks(container: MapContainer): RawMapBlocks {
  const decoder = new TextDecoder('utf-8')
  const parse = (i: number): unknown => {
    const chunk = container.chunks[i]
    if (!chunk) return {}
    try {
      return JSON.parse(decoder.decode(chunk))
    } catch {
      return {}
    }
  }
  return {
    block1: parse(0) as RawMapBlocks['block1'],
    block2: parse(1) as RawMapBlocks['block2'],
    block3: parse(2) as RawMapBlocks['block3'],
    block4: parse(3) as RawMapBlocks['block4'],
  }
}

/** Result of `commitToDisk` — the write always happens; `mapValidationIssues`
 *  (see below) is set alongside it whenever at least one placed object fails
 *  a save-time check (see map-validation.ts — currently: a footprint
 *  extending past the map's edge, or an entrance/interaction cell fully
 *  blocked by another object/water/an unramped elevation wall), purely so a
 *  post-save warning dialog can show the offending objects. Save itself is
 *  never blocked by this. */
export type CommitResult = { status: 'saved' } & MapSaveResult

interface MapDocumentStore {
  container: MapContainer | null
  mapIsDirty: boolean
  /** The Map Grid's selection area (1 = selected, one byte per tile), or null. Kept here so it is part of the undo history, with the edits it limits. */
  selectionMask: Uint8Array | null
  /** Goes up whenever a different map is loaded or the map is closed (not on edits, undo or redo), so panels can drop state that belongs to the old map. */
  documentSerial: number
  setSelectionMask: (mask: Uint8Array | null) => void
  /** Set by `commitToDisk` after a successful write whenever a save-time
   *  check finds a problem, so a single, app-shell-level dialog can show the
   *  offending objects as a post-save warning; cleared by
   *  `clearMapValidationIssues`. */
  mapValidationIssues: MapValidationIssue[] | null
  clearMapValidationIssues: () => void
  /** Set by a save when the map has no way to win (win-condition-check.ts), once per loaded map, so the toolbar can open the Check map window. */
  winConditionNotice: boolean
  winNoticeSerial: number | null
  noteMissingWinCondition: () => void
  clearWinConditionNotice: () => void
  /** Fixes every current validation issue it safely can: an out-of-bounds
   *  violator is relocated to an in-bounds, non-colliding, reachable tile
   *  (`bounds-autofix.ts`) via the same `moveObject` edit the Map Grid's own
   *  Move tool uses; a blocked entrance has its purely-decorative blocker
   *  deleted (`entrance-autofix.ts`) — never a real object, and never the
   *  entrance's own target. No new write paths either way. Re-derives
   *  `mapValidationIssues` from the result afterward (empty if everything
   *  was fixed) so the dialog reacts the same way it already does after any
   *  other edit. Returns a summary for the dialog to show. */
  autoFixMapValidationIssues: () => { fixedCount: number; unresolvedCount: number }
  /** Deletes objects named by the validation dialog (the flagged object or what blocks its entrance), as undoable edits, and re-derives the issue list. */
  deleteMapValidationObjects: (objectIds: number[]) => void
  /** On-demand full placement check + auto-fix (bounds, entrance-to-
   *  convergence, and portal-aware reachability-to-convergence) for the
   *  Toolbar's manual "Validate" button — manually-built maps get the exact
   *  same repair pass "Generate Random Map"/"Import H3 Map" already run
   *  automatically (auto-fix-pass.ts's runPlacementAutoFix), just triggered
   *  on demand instead of always-on. Unlike autoFixMapValidationIssues above
   *  (save-time-only, bounds+entrance single-pass), this never touches
   *  `mapValidationIssues` — that field exclusively drives the separate
   *  save-blocking dialog (MapValidationErrorDialog, gated on
   *  `issues !== null`), and setting it here would pop that dialog
   *  unexpectedly during a manual on-demand check. The caller keeps its own
   *  local state for what to display. Each fix is applied via the real
   *  applyEdit (not a throwaway MapContainer rebuild), so it's covered by
   *  the same undo history/dirty flag as any other edit. */
  autoFixMapPlacementIssues: () => { fixedCount: number; remainingIssues: MapValidationIssue[]; remainingUnreachable: UnreachablePlacement[] }
  /** Load a freshly-opened .map's container — resets dirty state and undo history. */
  loadContainer: (container: MapContainer) => void
  /** Apply one edit to the in-memory document. Throws (leaving the store
   *  untouched — applyMapEdit never mutates its input) if the edit's own
   *  verification fails, same contract every MapSaveEdit caller already
   *  relied on from saveMapFile. Re-syncs useMapContextStore immediately so
   *  every render (grid icons, info panel) reflects the edit, full-
   *  fidelity, with no staging/preview-merge layer needed anywhere — the
   *  document itself now *is* the current state. Returns the id an
   *  'addObject'/'addMarker' edit allocated, if any. */
  applyEdit: (edit: MapSaveEdit) => number | undefined
  /** Runs `build`, which calls `apply` for each edit, and stores the result as ONE undo step (a paste is many edits). Nothing is stored if `build` throws. */
  applyEditsAsOne: (build: (apply: (edit: MapSaveEdit) => number | undefined) => void) => void
  /** Persist the current in-memory document to `mapFilePath` — always
   *  writes and clears mapIsDirty; also sets `mapValidationIssues` (see
   *  CommitResult) when a save-time check finds a problem, purely for the
   *  post-save warning dialog to show. */
  commitToDisk: (mapFilePath: string, scenario?: ScenarioFile) => Promise<CommitResult>
  /** Gives the loaded map a new hash (see `withFreshMapHash`). Not an undo step: undoing it would bring the duplicate hash back. */
  assignFreshHash: () => void
  /** Discard the loaded document without writing anything — used on New/
   *  closing a map, mirroring useMapContextStore's own clearContext(). */
  clear: () => void
  /** Step the zundo history back/forward one edit and re-sync
   *  useMapContextStore — zundo's own undo()/redo() (on
   *  `useMapDocumentStore.temporal`) mutate `container` directly, bypassing
   *  applyEdit's own re-sync, so callers should use these instead of
   *  reaching into `.temporal` themselves. */
  undo: () => void
  redo: () => void
}

export const useMapDocumentStore = create<MapDocumentStore>()(
  temporal(
    (set, get) => ({
      container: null,
      mapIsDirty: false,
      selectionMask: null,
      documentSerial: 0,
      // Not a map edit, so the map does not become dirty; the change is still one undo step.
      setSelectionMask: (selectionMask) => set({ selectionMask }),
      mapValidationIssues: null,
      clearMapValidationIssues: () => set({ mapValidationIssues: null }),
      winConditionNotice: false,
      winNoticeSerial: null,
      noteMissingWinCondition: () => set((s) => (s.winNoticeSerial === s.documentSerial ? s : { winConditionNotice: true, winNoticeSerial: s.documentSerial })),
      clearWinConditionNotice: () => set({ winConditionNotice: false }),

      autoFixMapValidationIssues: () => {
        const current = get().container
        if (!current) throw new Error('No .map document is currently loaded')
        const catalog = useCatalogStore.getState().catalog
        const context = extractMapContext(containerToRawBlocks(current))
        const bounds = computeBoundsAutoFix(context, catalog)
        for (const fix of bounds.fixes) {
          get().applyEdit({ kind: 'moveObject', entityType: 0, entityId: fix.id, newNode: fix.toNode })
        }
        // Re-derive from the post-move document before computing entrance
        // fixes — a moved object's old footprint no longer blocks anything,
        // and its new one might (rare, but cheap to get right by re-reading
        // rather than assuming).
        const afterBounds = get().container
        const entranceContext = afterBounds ? extractMapContext(containerToRawBlocks(afterBounds)) : context
        const entrance = computeEntranceAutoFix(entranceContext, catalog)
        for (const deletion of entrance.deletions) {
          get().applyEdit({ kind: 'deleteObject', entityType: 0, entityId: deletion.id })
        }
        for (const relocation of entrance.relocations) {
          get().applyEdit({ kind: 'moveObject', entityType: 0, entityId: relocation.id, newNode: relocation.toNode })
        }
        const after = get().container
        const remaining = after ? findMapValidationIssues(extractMapContext(containerToRawBlocks(after)), catalog) : []
        set({ mapValidationIssues: remaining.length > 0 ? remaining : null })
        const fixedCount = bounds.fixes.length + entrance.deletions.length + entrance.relocations.length
        return { fixedCount, unresolvedCount: remaining.length }
      },

      deleteMapValidationObjects: (objectIds) => {
        for (const id of objectIds) get().applyEdit({ kind: 'deleteObject', entityType: 0, entityId: id })
        const after = get().container
        const remaining = after ? findMapValidationIssues(extractMapContext(containerToRawBlocks(after)), useCatalogStore.getState().catalog) : []
        set({ mapValidationIssues: remaining.length > 0 ? remaining : null })
      },

      autoFixMapPlacementIssues: () => {
        const current = get().container
        if (!current) throw new Error('No .map document is currently loaded')
        const catalog = useCatalogStore.getState().catalog

        const boundsCtx = extractMapContext(containerToRawBlocks(current))
        const bounds = computeBoundsAutoFix(boundsCtx, catalog)
        for (const fix of bounds.fixes) {
          get().applyEdit({ kind: 'moveObject', entityType: 0, entityId: fix.id, newNode: fix.toNode })
        }

        let entranceFixCount = 0
        for (let pass = 0; pass < MAX_ENTRANCE_AUTOFIX_PASSES; pass++) {
          const entranceCtx = extractMapContext(containerToRawBlocks(get().container ?? current))
          const entrance = computeEntranceAutoFix(entranceCtx, catalog)
          if (entrance.deletions.length === 0 && entrance.relocations.length === 0) break
          for (const del of entrance.deletions) get().applyEdit({ kind: 'deleteObject', entityType: 0, entityId: del.id })
          for (const rel of entrance.relocations) get().applyEdit({ kind: 'moveObject', entityType: 0, entityId: rel.id, newNode: rel.toNode })
          entranceFixCount += entrance.deletions.length + entrance.relocations.length
        }

        let reachabilityFixCount = 0
        for (let pass = 0; pass < MAX_REACHABILITY_AUTOFIX_PASSES; pass++) {
          const reachabilityCtx = extractMapContext(containerToRawBlocks(get().container ?? current))
          const reachability = computeReachabilityAutoFix(reachabilityCtx, catalog)
          if (reachability.deletions.length === 0 && reachability.relocations.length === 0) break
          for (const del of reachability.deletions) get().applyEdit({ kind: 'deleteObject', entityType: del.entityType, entityId: del.id })
          for (const rel of reachability.relocations) get().applyEdit({ kind: 'moveObject', entityType: rel.entityType, entityId: rel.id, newNode: rel.toNode })
          reachabilityFixCount += reachability.deletions.length + reachability.relocations.length
        }

        // A player start walled off from every other player: clear the chain of objects between them (one start per round).
        let isolationFixCount = 0
        for (let pass = 0; pass < 8; pass++) {
          const isolation = computeIsolationFix(extractMapContext(containerToRawBlocks(get().container ?? current)), catalog, () => true)
          if (isolation.deletions.length === 0 && isolation.relocations.length === 0) break
          for (const del of isolation.deletions) get().applyEdit({ kind: 'deleteObject', entityType: 0, entityId: del.id })
          for (const rel of isolation.relocations) get().applyEdit({ kind: 'moveObject', entityType: 0, entityId: rel.id, newNode: rel.toNode })
          isolationFixCount += isolation.deletions.length + isolation.relocations.length
        }

        // The relocations above can stack two encounters on one tile, which the game cannot load; also repairs a map that already has some.
        const duplicateEncounters = duplicateEncounterIds(extractMapContext(containerToRawBlocks(get().container ?? current)).placedObjects)
        for (const id of duplicateEncounters) get().applyEdit({ kind: 'deleteObject', entityType: 0, entityId: id })

        const finalCtx = extractMapContext(containerToRawBlocks(get().container ?? current))
        const remainingIssues = findMapValidationIssues(finalCtx, catalog)
        const remainingUnreachable = findUnreachablePlacements(finalCtx, catalog)
        const fixedCount = bounds.fixes.length + entranceFixCount + reachabilityFixCount + isolationFixCount + duplicateEncounters.length
        return { fixedCount, remainingIssues, remainingUnreachable }
      },

      loadContainer: (container) => {
        set({ container, mapIsDirty: false, selectionMask: null, documentSerial: get().documentSerial + 1 })
        useMapDocumentStore.temporal.getState().clear()
        useStackOrderStore.getState().reset((containerToRawBlocks(container).block2 as { objectsFreeId?: number }).objectsFreeId ?? Infinity)
      },

      applyEdit: (edit) => {
        const current = get().container
        if (!current) throw new Error('No .map document is currently loaded')
        const { container: next, newId } = applyMapEdit(current, edit)
        set({ container: next, mapIsDirty: true })
        useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(next)))
        return newId
      },

      applyEditsAsOne: (build) => {
        const start = get().container
        if (!start) throw new Error('No .map document is currently loaded')
        let working = start
        build((edit) => {
          const { container: next, newId } = applyMapEdit(working, edit)
          working = next
          return newId
        })
        if (working === start) return
        set({ container: working, mapIsDirty: true })
        useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(working)))
      },

      commitToDisk: async (mapFilePath, scenario) => {
        const current = get().container
        if (!current) throw new Error('No .map document is currently loaded')
        const result = await writeMapChunks(mapFilePath, current, scenario)
        // No post-save issue dialog: a map in progress is expected to have open problems, and the toolbar's Validate button lists them on demand.
        set({ mapIsDirty: false })
        return { status: 'saved', ...result }
      },

      assignFreshHash: () => {
        const current = get().container
        if (!current) return
        const temporal = useMapDocumentStore.temporal.getState()
        temporal.pause()
        set({ container: withFreshMapHash(current) })
        temporal.resume()
      },

      clear: () => {
        set({ container: null, mapIsDirty: false, selectionMask: null, documentSerial: get().documentSerial + 1 })
        useMapDocumentStore.temporal.getState().clear()
        useStackOrderStore.getState().reset(Infinity)
      },

      undo: () => {
        useMapDocumentStore.temporal.getState().undo()
        const current = get().container
        if (current) useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(current)))
        // A selection-only step in the history is not an unsaved change to the map.
        set({ mapIsDirty: useMapDocumentStore.temporal.getState().pastStates.some((s) => s.container !== current) })
      },
      redo: () => {
        const before = get().container
        useMapDocumentStore.temporal.getState().redo()
        const current = get().container
        if (current) useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(current)))
        // Redoing a selection-only step leaves the map as it was.
        if (current !== before) set({ mapIsDirty: true })
      },
    }),
    {
      partialize: (state) => ({ container: state.container, selectionMask: state.selectionMask }),
      equality: (a, b) => a.container === b.container && a.selectionMask === b.selectionMask,
      limit: 100,
    },
  ),
)

/** Persist the in-memory .map document to `mapFilePath` if (and only if) it
 *  has unsaved edits — a no-op otherwise (no path known, or nothing
 *  pending). Shared by every top-level Save/Save As entry point (issue
 *  #195 follow-up: Save is unified — one action covers both the .map and
 *  the scenario JSON, instead of the .map side having its own separate
 *  save trigger inside the Map Grid). The write always succeeds — a
 *  save-time validation problem only pops a post-save warning dialog
 *  (`useMapDocumentStore`'s `mapValidationIssues`), it never aborts the
 *  save. */
export async function commitMapIfDirty(mapFilePath: string | null): Promise<{ status: 'saved' | 'skipped' }> {
  const { mapIsDirty, commitToDisk } = useMapDocumentStore.getState()
  if (mapIsDirty && mapFilePath) {
    const result = await commitToDisk(mapFilePath)
    return { status: result.status }
  }
  return { status: 'skipped' }
}
