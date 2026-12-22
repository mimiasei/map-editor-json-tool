// ─── Shared placement auto-fix pass (bounds + entrance) ─────────────────────
// The bounds-then-entrance auto-fix sequence used by both "Generate Random
// Map" (rmg/generate-map-file.ts) and "Import H3 Map" (h3-import/import-h3m-
// file.ts) — extracted here once both call sites needed the exact same
// sequence, not speculatively.

import i18n from '@/lib/i18n'
import type { MapContainer } from '@/lib/map-write'
import type { GameCatalog } from '@/lib/catalog/types'
import { applyMapEdit } from '@/lib/map-save'
import { extractMapContext } from '@/lib/map-extract'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { computeBoundsAutoFix } from './bounds-autofix'
import { computeEntranceAutoFix } from './entrance-autofix'
import { computeReachabilityAutoFix, computeReachabilityGuarantee } from './reachability-validation'
import { computeElevationRampGuarantee } from './elevation-ramp-guarantee'
import { computeConnectivityGuarantee } from './connectivity-guarantee'
import { computeWaterSpeckGuarantee } from './water-specks'
import { computeOverlapAutoFix } from './overlap-autofix'
import { unburyPickups } from './pickup-unbury'
import { computeIsolationFix } from './isolation-autofix'
import { duplicateEncounterIds } from './encounter-dedupe'
import { computeElevationSpikeAutoFix } from './elevation-spike-autofix'
import { findMapValidationIssues, describeMapValidationIssue } from './map-validation'

export interface PlacementAutoFixResult {
  fixed: MapContainer
  warnings: string[]
}

// A single entrance-autofix pass computes every relocation target against
// one static snapshot of the map, so two DIFFERENT violations resolved in
// the same call can end up relying on each other's now-stale state (e.g.
// one violation's relocation destination lands under a second violation's
// own about-to-be-decided relocation's new footprint) — confirmed via a
// real H3 import (Ville'de'Porte.h3m, 2026-09-11): human_city (id 1900)'s
// own self-relocation (to satisfy its OWN blocked entrance) landed a solid
// footprint cell on portal_3 (id 670)'s approach ring, a conflict neither
// violation's own candidate search could see in a single pass since each
// only knows about decisions made EARLIER in that same pass, never later
// ones. Re-running entrance-autofix against the freshly-updated state until
// a pass makes no further changes catches exactly this, matching how a
// human re-checking the map after every edit would. Capped rather than
// unbounded — a real map has always converged in 2-3 passes in testing, and
// a hard cap guarantees this can never loop forever even for some
// pathological oscillating case that hasn't been seen yet.
const MAX_ENTRANCE_AUTOFIX_PASSES = 5

// Same re-run-to-convergence rationale as the entrance loop above: one
// reachability round's fixes (a deletion opening a path, a target relocated
// onto what's now someone else's claimed tile) can change what the next
// round sees, and the blocking-chain BFS itself is only ever computed
// against one static snapshot per call.
const MAX_REACHABILITY_AUTOFIX_PASSES = 5

// Same convergence rationale as the loops above — one round's relocation can
// change what the next round's overlap scan sees (e.g. a moved item landing
// on a different decoration's footprint).
const MAX_OVERLAP_AUTOFIX_PASSES = 5

// One isolated start is fixed per round, so this is about the number of players on a map.
const MAX_ISOLATION_AUTOFIX_PASSES = 8

export interface PlacementAutoFixOptions {
  /** Generated maps only (issue #248): after the normal passes, additionally
   *  guarantee every elevated area has a working ramp and every placement is
   *  reachable — by MOVING an unreachable target to a safe reachable tile
   *  (deleting it only if none exists). Off for H3 import and the Map Grid,
   *  where the target is human-authored content that must never be moved. */
  guaranteeReachability?: boolean
  /** Only these objects/squads may be moved or deleted (Generate on this map: what the user placed is never touched). Omitted: any. */
  mayChange?: (entityType: number, id: number) => boolean
  /** Objects that may be DELETED to free an entrance, when `mayChange` would not allow it (the H3 import's cave rocks: kept everywhere else, but a rock that
   *  stands on an object's entrance goes, because moving the object instead had no place to go). Omitted: `mayChange` decides. */
  mayDeleteForEntrance?: (entityType: number, id: number) => boolean
  /** Whether the elevation spike fix may repaint levels. Default true. */
  fixElevation?: boolean
  /** Tiles nothing may be moved onto (the H3 import: rock and the border, where a footprint can lie on one level yet be sealed inside a mountain). */
  forbiddenNodes?: Set<number>
  /** Called with 0-1 as the passes advance (a large imported map takes about a minute; the import dialog shows it). Estimated from measured passes, not exact. */
  onProgress?: (fraction: number) => void
}

export function runPlacementAutoFix(container: MapContainer, catalog: GameCatalog | null, options: PlacementAutoFixOptions = {}): PlacementAutoFixResult {
  const may = options.mayChange ?? (() => true)
  let reported = 0
  const progress = (fraction: number) => {
    if (fraction <= reported) return
    reported = fraction
    options.onProgress?.(fraction)
  }
  const readContext = (c: MapContainer) => ({ ...extractMapContext(containerToRawBlocks(c)), forbiddenNodes: options.forbiddenNodes })
  let fixed = container
  const boundsCtx = readContext(fixed)
  const bounds = computeBoundsAutoFix(boundsCtx, catalog)
  const boundsFixes = bounds.fixes.filter((fix) => may(0, fix.id))
  for (const fix of boundsFixes) {
    fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: 0, entityId: fix.id, newNode: fix.toNode }).container
  }

  progress(0.02)
  let entranceFixCount = 0
  for (let pass = 0; pass < MAX_ENTRANCE_AUTOFIX_PASSES; pass++) {
    const entranceCtx = readContext(fixed)
    const entranceAll = computeEntranceAutoFix(entranceCtx, catalog)
    const entrance = { deletions: entranceAll.deletions.filter((d) => (options.mayDeleteForEntrance ?? may)(0, d.id)), relocations: entranceAll.relocations.filter((r) => may(0, r.id)) }
    if (entrance.deletions.length === 0 && entrance.relocations.length === 0) break
    const entranceTotal = entrance.deletions.length + entrance.relocations.length
    let entranceDone = 0
    const entranceStep = () => progress(0.02 + 0.07 * (pass + ++entranceDone / entranceTotal))
    for (const del of entrance.deletions) {
      fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: 0, entityId: del.id }).container
      entranceStep()
    }
    for (const rel of entrance.relocations) {
      fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: 0, entityId: rel.id, newNode: rel.toNode }).container
      entranceStep()
    }
    entranceFixCount += entrance.deletions.length + entrance.relocations.length
  }

  progress(0.37)
  let reachabilityFixCount = 0
  for (let pass = 0; pass < MAX_REACHABILITY_AUTOFIX_PASSES; pass++) {
    const reachabilityCtx = readContext(fixed)
    const reachabilityAll = computeReachabilityAutoFix(reachabilityCtx, catalog)
    const reachability = { deletions: reachabilityAll.deletions.filter((d) => may(d.entityType, d.id)), relocations: reachabilityAll.relocations.filter((r) => may(r.entityType, r.id)) }
    if (reachability.deletions.length === 0 && reachability.relocations.length === 0) break
    const reachabilityTotal = reachability.deletions.length + reachability.relocations.length
    let reachabilityDone = 0
    const reachabilityStep = () => progress(0.37 + 0.035 * (pass + ++reachabilityDone / reachabilityTotal))
    for (const del of reachability.deletions) {
      fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: del.entityType, entityId: del.id }).container
      reachabilityStep()
    }
    for (const rel of reachability.relocations) {
      fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: rel.entityType, entityId: rel.id, newNode: rel.toNode }).container
      reachabilityStep()
    }
    reachabilityFixCount += reachability.deletions.length + reachability.relocations.length
  }

  // A player start walled off from every other player by a few objects: clear that chain (isolation-autofix.ts), one start per round.
  for (let pass = 0; pass < MAX_ISOLATION_AUTOFIX_PASSES; pass++) {
    const isolation = computeIsolationFix(readContext(fixed), catalog, may)
    if (isolation.deletions.length === 0 && isolation.relocations.length === 0) break
    for (const del of isolation.deletions) fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: 0, entityId: del.id }).container
    for (const rel of isolation.relocations) fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: 0, entityId: rel.id, newNode: rel.toNode }).container
  }

  progress(0.545)
  let overlapFixCount = 0
  for (let pass = 0; pass < MAX_OVERLAP_AUTOFIX_PASSES; pass++) {
    const overlapCtx = readContext(fixed)
    const overlap = { relocations: computeOverlapAutoFix(overlapCtx, catalog, may).relocations.filter((r) => may(r.entityType, r.id)) }
    if (overlap.relocations.length === 0) break
    let overlapDone = 0
    for (const rel of overlap.relocations) {
      fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: rel.entityType, entityId: rel.id, newNode: rel.toNode }).container
      progress(0.545 + 0.09 * (pass + ++overlapDone / overlap.relocations.length))
    }
    overlapFixCount += overlap.relocations.length
  }

  // A larger object can still stand on a pickup after the passes above (the overlap pass gives up when it finds no place): move it out.
  if (catalog) fixed = unburyPickups(fixed, catalog, may).container

  progress(0.99)
  // The relocations above can stack two encounters on one tile, which the game cannot load.
  for (const id of duplicateEncounterIds(readContext(fixed).placedObjects, may)) {
    fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: 0, entityId: id }).container
  }

  const spikeCtx = readContext(fixed)
  const spike = options.fixElevation === false ? { levelChanges: [], climbClears: [] } : computeElevationSpikeAutoFix(spikeCtx)
  if (spike.levelChanges.length > 0) {
    fixed = applyMapEdit(fixed, { kind: 'paintLevel', changes: spike.levelChanges }).container
  }
  if (spike.climbClears.length > 0) {
    fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: spike.climbClears.map((node) => ({ node, climb: 0 as const })) }).container
  }

  let guaranteeFixCount = 0
  if (options.guaranteeReachability) {
    const rampCtx = readContext(fixed)
    const ramps = computeElevationRampGuarantee(rampCtx, catalog)
    if (ramps.levelChanges.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintLevel', changes: ramps.levelChanges }).container
    if (ramps.climbClears.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: ramps.climbClears.map((node) => ({ node, climb: 0 as const })) }).container
    if (ramps.climbAdds.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: ramps.climbAdds.map((node) => ({ node, climb: 1 as const })) }).container
    guaranteeFixCount += ramps.climbAdds.length + ramps.levelChanges.length

    const connectivity = computeConnectivityGuarantee(readContext(fixed), catalog)
    for (const del of connectivity.decorationDeletions) {
      fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: 0, entityId: del.id }).container
    }
    if (connectivity.waterReclaims.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintWater', changes: connectivity.waterReclaims.map((node) => ({ node, waterId: 0 })) }).container
    if (connectivity.levelChanges.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintLevel', changes: connectivity.levelChanges }).container
    if (connectivity.climbClears.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: connectivity.climbClears.map((node) => ({ node, climb: 0 as const })) }).container
    if (connectivity.climbAdds.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: connectivity.climbAdds.map((node) => ({ node, climb: 1 as const })) }).container
    guaranteeFixCount += connectivity.decorationDeletions.length + connectivity.waterReclaims.length + connectivity.climbAdds.length + connectivity.levelChanges.length

    for (let pass = 0; pass < MAX_REACHABILITY_AUTOFIX_PASSES; pass++) {
      const guaranteeCtx = readContext(fixed)
      const guarantee = computeReachabilityGuarantee(guaranteeCtx, catalog)
      if (guarantee.relocations.length === 0 && guarantee.deletions.length === 0) break
      for (const rel of guarantee.relocations) {
        fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: rel.entityType, entityId: rel.id, newNode: rel.toNode }).container
      }
      for (const del of guarantee.deletions) {
        fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: del.entityType, entityId: del.id }).container
      }
      guaranteeFixCount += guarantee.relocations.length + guarantee.deletions.length
    }
  }

  if (options.guaranteeReachability) {
    // The relocation loop above can bury a ramp's tile under a moved object
    // — re-run the ramp guarantee on the finished placements.
    const finalRamps = computeElevationRampGuarantee(readContext(fixed), catalog)
    if (finalRamps.levelChanges.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintLevel', changes: finalRamps.levelChanges }).container
    if (finalRamps.climbClears.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: finalRamps.climbClears.map((node) => ({ node, climb: 0 as const })) }).container
    if (finalRamps.climbAdds.length > 0) fixed = applyMapEdit(fixed, { kind: 'paintClimb', changes: finalRamps.climbAdds.map((node) => ({ node, climb: 1 as const })) }).container
    guaranteeFixCount += finalRamps.climbAdds.length + finalRamps.levelChanges.length

    const specks = computeWaterSpeckGuarantee(readContext(fixed), catalog)
    for (const id of specks.decorationDeletions) {
      fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: 0, entityId: id }).container
    }
    if (specks.floodChanges.length > 0) {
      fixed = applyMapEdit(fixed, { kind: 'paintWater', changes: specks.floodChanges }).container
      fixed = applyMapEdit(fixed, { kind: 'paintLevel', changes: specks.floodChanges.map(({ node }) => ({ node, level: -1 })) }).container
    }
  }

  const remaining = findMapValidationIssues(readContext(fixed), catalog)
  const warnings: string[] = []
  const fixedCount = boundsFixes.length + entranceFixCount + reachabilityFixCount + overlapFixCount + spike.levelChanges.length + guaranteeFixCount
  if (fixedCount > 0) warnings.push(i18n.t('validate.map.autoFixed', { count: fixedCount }))
  for (const issue of remaining) {
    warnings.push(i18n.t('validate.map.unresolved', { issue: describeMapValidationIssue(issue) }))
  }

  return { fixed, warnings }
}
