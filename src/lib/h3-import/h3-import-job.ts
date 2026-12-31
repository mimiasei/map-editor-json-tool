// ─── The heavy part of an H3 import, runnable off the main thread ────────────
// Converting a large map and fixing its placements is minutes of synchronous work in total (checked on [HotA] Barren Lands: about a minute even after
// the relocation search was bounded). On the main thread that froze the status text, the bar and the spinner for the whole stretch, whatever
// the code did to repaint between stages. This runs in a Web Worker (h3-import.worker.ts), so the dialog stays live, and in-line as the fallback.
// Everything here is plain data in and out (structured clone): no stores, no DOM.

import type { GameCatalog } from '@/lib/catalog/types'
import type { MapContainer } from '@/lib/map-write'
import type { CustomMapObjectDefinition } from '@/types/custom-map-object'
import type { DialogFlow } from '@/types/dialog'
import i18n from '@/lib/i18n'
import { convertH3mToMap, type H3ImportReport } from './convert-h3m-to-map'
import { applyMappingEdits, type MappingEdits } from './h3-object-mapping'
import { reportH3Stage, stageLabel, type H3ImportProgress } from './import-progress'
import { validateMapStructure } from '@/lib/map-grid/validate-map'
import { runPlacementAutoFix } from '@/lib/map-grid/auto-fix-pass'
import { extractMapContext } from '@/lib/map-extract'
import { containerToRawBlocks } from '@/store/useMapDocumentStore'
import { unburyPickups } from '@/lib/map-grid/pickup-unbury'
import { separateEncountersFromInteractables } from '@/lib/map-grid/encounter-separation'
import { repositionStrandedPortals } from './portal-reposition'
import { WATER_PORTAL_SID } from './water-portals'
import { findUnreachablePlacements, findIsolatedPlayerStarts, computeReachabilityGuarantee, type UnreachablePlacement, type IsolatedPlayerStart } from '@/lib/map-grid/reachability-validation'
import { applyMapEdit } from '@/lib/map-save'
import { parseH3mFile } from './parse-h3m'
import { buildSideBySideLayerAtlas } from './atlas'
import { buildGroundTruthWalkableSet } from './ground-truth-passability'
import { splitUnreachableByH3 } from './h3-reachability-compare'
import { computeOpeningFix } from '@/lib/map-grid/opening-autofix'
import { clearKeyEntrances } from './key-entrances'
import { BORDER_GUARD_SOURCE_SID, KEYMASTER_TENT_SOURCE_SID } from './border-guards'
import { beautifyArea } from '@/lib/rmg/beautify-area'
import { createSeededRng, seedFromString } from './scenery-variants'

export interface H3ImportJobInput {
  data: Uint8Array
  catalog: GameCatalog
  template: MapContainer
  /** The .h3m file name without its extension (prefixes every dialog and text id the import writes). */
  mapName: string
  /** The UI language, so the auto-fix warnings are written in it. */
  language: string
  /** The user's edits to the object mapping table (the mapping tool): the worker has its own copy of the table, so they travel with the job. */
  mappingEdits: MappingEdits
}

export interface H3ImportJobResult {
  container: MapContainer
  report: H3ImportReport
  localizationTokens: Record<string, string>
  customMapObjects: CustomMapObjectDefinition[]
  dialogFlows: Record<string, DialogFlow>
  validationErrors: string[]
  autoFixWarnings: string[]
  /** Still unreachable after the last pass, the ones the conversion cut off first, then the ones that are cut off in the H3 map too. */
  unreachablePlacements: UnreachablePlacement[]
  /** How many of unreachablePlacements are cut off in the H3 map as well (the map maker's own sealed pockets). */
  unreachableSealedInH3Count: number
  isolatedPlayerStarts: IsolatedPlayerStart[]
}

export async function runH3ImportJob(input: H3ImportJobInput, onProgress?: H3ImportProgress): Promise<H3ImportJobResult> {
  if (i18n.language !== input.language) await i18n.changeLanguage(input.language)
  applyMappingEdits(input.mappingEdits)
  const { container, report, localizationTokens, customMapObjects, dialogFlows, sealIds, landmarkIds, pocketSealIds, forbiddenNodes, waterPortalHomes } =
    await convertH3mToMap(input.data, input.catalog, input.template, undefined, onProgress, input.mapName)
  // The converter's custom map objects (the subterranean gates) are clones of real ones under a new sid the game's catalog does not list, so the
  // passes below get the catalog with those clones added: same footprint as the source, the clone's own name.
  const importCatalog: GameCatalog = customMapObjects.length === 0 ? input.catalog : {
    ...input.catalog,
    mapObjects: [...input.catalog.mapObjects, ...customMapObjects.flatMap((custom) => {
      const source = input.catalog.mapObjects.find((o) => o.id === custom.sourceObjectId)
      return source ? [{ ...source, id: custom.id, name: 'Subterranean Gate', raw: custom.template }] : []
    })],
  }
  // The cave rocks that close thin H3 walls stay (deleting or moving one opens a hole H3 does not have), and no elevation repaint: the
  // converter's levels are H3's rock and floor, and a lone rock tile is real H3 data (the spike fix would raise the floor tile it encloses).
  await reportH3Stage(onProgress, 'fixing', 78)
  const sealed = new Set(sealIds)
  // A shipyard portal is the only way onto its island: the fixes may not move it (the nearest free tile is often across the water, and the island
  // behind the pair is then cut off), so they move or remove whatever stands in its way instead.
  const portalIds = new Set(waterPortalHomes.map(([id]) => id))
  // A Border Guard stands where H3's did and opens once its tent is visited: no pass moves or deletes it, and the reachability checks look past it
  // (the rooms behind a guard are reachable once the key is found).
  const guardSids = new Set(customMapObjects.filter((c) => c.sourceObjectId === BORDER_GUARD_SOURCE_SID).map((c) => c.id))
  const guardIds = new Set(extractMapContext(containerToRawBlocks(container)).placedObjects.filter((o) => o.type === 0 && guardSids.has(o.sid)).map((o) => o.id))
  const lookPastGuards = <T extends { placedObjects: { sid: string }[] }>(context: T): T => (guardSids.size === 0 ? context : { ...context, placedObjects: context.placedObjects.filter((o) => !guardSids.has(o.sid)) })
  const fixOptions = {
    mayChange: (entityType: number, id: number) => !(entityType === 0 && (sealed.has(id) || portalIds.has(id) || guardIds.has(id))),
    fixElevation: false,
    forbiddenNodes,
  }
  // The border guards and tents are bigger than their H3 objects: free their entrances of decoration before the auto-fix would move them.
  const keySids = new Set(customMapObjects.filter((c) => c.sourceObjectId === BORDER_GUARD_SOURCE_SID || c.sourceObjectId === KEYMASTER_TENT_SOURCE_SID).map((c) => c.id))
  const keyEntrancesFree = clearKeyEntrances(container, importCatalog, keySids, (id) => !sealed.has(id))
  const { fixed: autoFixedFirst, warnings: autoFixWarnings } = runPlacementAutoFix(keyEntrancesFree, importCatalog, {
    ...fixOptions,
    // The auto-fix is the longest stretch (about a minute on a large map): its own progress fills the 78-90 range of the bar.
    onProgress: (fraction) => onProgress?.(stageLabel('fixing'), 78 + 6 * fraction, 'fixing'),
  })

  // The generator's own placement rules over the whole map (Beautify, scenery only): scenery beside lone pickups and encounters, trees or rock beside mines, the
  // foot of the mountain ranges, beaches, river banks, fauna and the map-edge frame. No tile tidy-ups, road shaping or ground repaint: the converter's rock, floor
  // and roads are H3's. Its own auto-fix keeps off everything that was already there; the last auto-fix and the reachability repair below then cover what it added.
  const placed = extractMapContext(containerToRawBlocks(autoFixedFirst))
  // Not the level-1 tiles: the converter's rock (the wall around each layer and H3's own rock) stays bare; decoration goes on the level-0 floor only.
  const everything = Uint8Array.from(placed.levelsMap, (level) => (level === 1 ? 0 : 1))
  const beautified = await beautifyArea(
    autoFixedFirst, importCatalog, { mask: everything, edge: null }, { smoothGround: false, unbury: false, tidy: false },
    createSeededRng(seedFromString(`${input.mapName}-beautify`)),
    (label, pct) => onProgress?.(label, 84 + 6 * (pct / 100), 'fixing'),
  )
  const autoFixed = beautified.container

  // The auto-fix moves objects too, so a shipyard portal is judged by where it ended up: one standing in a pocket cut off from its island moves into
  // the island's biggest open region (portal-reposition.ts). Done on the final map, so nothing after it can close the portal in again.
  const repositionPortals = (target: MapContainer) => {
    const decoderPortals = new TextDecoder('utf-8')
    const placedBlocks = extractMapContext(containerToRawBlocks(target))
    const b2Portals = JSON.parse(decoderPortals.decode(target.chunks[1])) as { objects: { sid: string; ids: number[]; nodes: number[]; rotations: number[]; levels: number[] }[] }
    const moved = repositionStrandedPortals(
      new Map(b2Portals.objects.map((group) => [group.sid, group])), WATER_PORTAL_SID, placedBlocks.sizeX, placedBlocks.sizeZ,
      { levelsMap: placedBlocks.levelsMap, climbsMap: placedBlocks.climbsMap, waterMap: placedBlocks.waterMap },
      importCatalog, new Map(importCatalog.mapObjects.map((o) => [o.id, o])), forbiddenNodes, new Map(waterPortalHomes),
    )
    report.shipyardPortalsMoved += moved.moved
    report.shipyardPortalsStranded = moved.stranded
    if (moved.moved > 0) target.chunks[1] = new TextEncoder().encode(JSON.stringify(b2Portals))
  }
  repositionPortals(autoFixed)

  // H3 lets a monster stand on an object's own tile; in OE that leaves an interactable with an encounter on top of it (encounter-separation.ts).
  const separated = separateEncountersFromInteractables(autoFixed, importCatalog).container
  // The steps above move things after the auto-fix, so a pickup can have ended up under something again.
  const unburied = unburyPickups(separated, importCatalog, fixOptions.mayChange).container
  // The steps above change the map after the auto-fix ran, so it runs once more as the last pass, the same as pressing Auto-fix in the validator.
  // (An RMG map never needs this: its generator ends with the auto-fix. An import moves objects afterwards.)
  const landmarks = new Set(landmarkIds)
  const pockets = new Set(pocketSealIds)
  const last = runPlacementAutoFix(unburied, importCatalog, {
    ...fixOptions,
    mayChange: (entityType, id) => !(entityType === 0 && (portalIds.has(id) || guardIds.has(id) || (sealed.has(id) && !landmarks.has(id)))),
    // A cave rock on an object's entrance goes; the rocks that wall a player into a pocket never do.
    mayDeleteForEntrance: (entityType, id) => !(entityType === 0 && pockets.has(id)),
  })
  autoFixWarnings.push(...last.warnings)
  let fixed = separateEncountersFromInteractables(last.fixed, importCatalog).container
  // The passes since the first move (the last auto-fix, mostly) can close a portal in again, and the fix may not move a portal itself.
  repositionPortals(fixed)

  await reportH3Stage(onProgress, 'validating', 90)
  let finalContext = lookPastGuards(extractMapContext(containerToRawBlocks(fixed)))
  let unreachablePlacements = findUnreachablePlacements(finalContext, importCatalog)
  let unreachableSealedInH3Count = 0
  // What is still cut off is mostly cut off in the H3 map too (sealed pockets the map maker filled); the few the conversion cut off, a squad or a
  // building left in a nook the auto-fix will not open because an interactable is in the way, are moved to the nearest reachable tile.
  if (unreachablePlacements.length > 0) {
    const parsed = parseH3mFile(input.data)
    const atlas = buildSideBySideLayerAtlas(parsed.shape.size, parsed.shape.size, Array.from({ length: parsed.shape.layers }, (_, i) => i))
    // The H3 ground and the converted map share one node grid; if they ever differ the comparison is skipped rather than guessed.
    if (atlas.atlasWidth === finalContext.sizeX && atlas.atlasHeight === finalContext.sizeZ) {
      const h3Walkable = buildGroundTruthWalkableSet(parsed, atlas)
      let split = splitUnreachableByH3(finalContext, importCatalog, unreachablePlacements, h3Walkable)
      // First open what plugs the way (a room whose Quest Guard the import left out): decoration goes, an interactable in the corridor moves aside.
      // Sealed cave rocks may go too here, as the way in is the point; the rocks that wall a player into a pocket never do.
      const mayOpen = (entityType: number, id: number) => !(entityType === 0 && (portalIds.has(id) || pockets.has(id) || guardIds.has(id)))
      for (let round = 0; round < 24 && split.fromConversion.length > 0; round++) {
        const plan = computeOpeningFix(
          { ...lookPastGuards(extractMapContext(containerToRawBlocks(fixed))), forbiddenNodes }, importCatalog, mayOpen,
          split.fromConversion.map((u) => ({ entityType: u.entityType, id: u.id })),
        )
        if (!plan) break
        for (const del of plan.deletions) fixed = applyMapEdit(fixed, { kind: 'deleteObject', entityType: 0, entityId: del.id }).container
        for (const rel of plan.relocations) fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: 0, entityId: rel.id, newNode: rel.toNode }).container
        finalContext = lookPastGuards(extractMapContext(containerToRawBlocks(fixed)))
        unreachablePlacements = findUnreachablePlacements(finalContext, importCatalog)
        split = splitUnreachableByH3(finalContext, importCatalog, unreachablePlacements, h3Walkable)
      }
      if (split.fromConversion.length > 0) {
        const movable = new Set(split.fromConversion.map((u) => `${u.entityType}:${u.id}`))
        for (let pass = 0; pass < 3; pass++) {
          const guarantee = computeReachabilityGuarantee(lookPastGuards(extractMapContext(containerToRawBlocks(fixed))), importCatalog, {
            only: (entityType, id) => movable.has(`${entityType}:${id}`) && !(entityType === 0 && (portalIds.has(id) || (sealed.has(id) && !landmarks.has(id)))),
            keepWhenNoSpot: true,
          })
          if (guarantee.relocations.length === 0) break
          for (const rel of guarantee.relocations) fixed = applyMapEdit(fixed, { kind: 'moveObject', entityType: rel.entityType, entityId: rel.id, newNode: rel.toNode }).container
        }
        finalContext = lookPastGuards(extractMapContext(containerToRawBlocks(fixed)))
        unreachablePlacements = findUnreachablePlacements(finalContext, importCatalog)
        split = splitUnreachableByH3(finalContext, importCatalog, unreachablePlacements, h3Walkable)
      }
      unreachableSealedInH3Count = split.sealedInH3.length
      unreachablePlacements = [...split.fromConversion, ...split.sealedInH3]
    }
  }
  const isolatedPlayerStarts = findIsolatedPlayerStarts(finalContext, importCatalog)

  const decoder = new TextDecoder('utf-8')
  const b1 = JSON.parse(decoder.decode(fixed.chunks[0])) as Record<string, unknown>
  const b2 = JSON.parse(decoder.decode(fixed.chunks[1])) as Record<string, unknown>
  const { errors: validationErrors } = validateMapStructure(b1, b2)

  return { container: fixed, report, localizationTokens, customMapObjects, dialogFlows, validationErrors, autoFixWarnings, unreachablePlacements, unreachableSealedInH3Count, isolatedPlayerStarts }
}
