// ─── "Generate Random Map" orchestration (issue #210, Milestone 1) ─────────
// Same shape as create-map.ts's createNewMap()/h3-import's importH3mFile():
// read the bundled blank-map template resource → build a fresh container
// (generateRandomMap) → load it in-memory through the exact same path Import
// Map/New Map/Import H3 Map all use (loadParsedMapFile), so the rest of the
// app treats a freshly-generated map no differently from one just opened —
// except it has no file path yet. Tauri-only, for the same reason
// create-map.ts is: needs real filesystem read access for the template
// resource. Also needs a loaded GameCatalog (same requirement as Import H3
// Map) — Milestone 1's zone population places real catalog objects
// (mines/dwellings) and needs their real footprints to avoid overlap.

import i18n from '@/lib/i18n'
import { isTauri, readBinaryFile } from '@/lib/native-fs'
import { readMapContainer, buildMapContainer, gzipBytes, gunzipBytes, type MapContainer } from '@/lib/map-write'
import { loadParsedMapFile, type OpenMapResult } from '@/lib/map-file'
import { useMapDocumentStore, containerToRawBlocks } from '@/store/useMapDocumentStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { generateRandomMap, type GenerateRandomMapOptions } from './generate-random-map'
import type { BalanceReport } from './balance-analyzer'
import { generateTerrain, type GenerateTerrainOptions, type TerrainResult } from './generate-terrain'
import { runPlacementAutoFix } from '@/lib/map-grid/auto-fix-pass'
import { extractMapContext } from '@/lib/map-extract'
import { findUnreachablePlacements, findIsolatedPlayerStarts, type UnreachablePlacement, type IsolatedPlayerStart } from '@/lib/map-grid/reachability-validation'
import { closeGuardFreeRoutesInContainer } from './zone-mirror-routes'
import { yieldToUI } from '@/lib/async-utils'
import { computePlayerBalance, type PlayerBalance } from '@/lib/map-grid/player-balance'
import { runQualityPass } from './quality-pass'
import type { RmgQuality } from './classic-presets'
import { createStageTimer, type GenerationTimings } from './stage-timer'

/** A generation scoring below this is re-rolled (up to `MAX_BALANCE_ATTEMPTS`
 *  total); the best-scoring attempt wins. */
export const BALANCE_TARGET_SCORE = 85
export const MAX_BALANCE_ATTEMPTS = 4
/** Below the minimum acceptable score a map is not accepted while attempts remain: it keeps re-rolling up to `MAX_ATTEMPTS_BELOW_MIN` total. */
const MAX_ATTEMPTS_BELOW_MIN = 10
const MAX_MIN_ACCEPTABLE_SCORE = 67
const FLOOR_MIN_ACCEPTABLE_SCORE = 30

/** Fairness scores fall with the player count and rise with the map area, so one fixed minimum would be out of reach for many players
 *  on a small map. Fitted to the 60th percentile of single attempts (Classic defaults, about 1,270 generations: 48-256 tiles square, 2-8
 *  players, 30 seeds per cell up to 160 and 3 above, rmse 4.6 points): about 55% of attempts pass, 1 to 5 attempts expected per map,
 *  capped at two thirds. Re-fit after changing the layouts or the balance score. */
export function minAcceptableFairness(sizeX: number, sizeZ: number, playerCount: number): number {
  const fitted = 12 + 6.2 * Math.log2(sizeX * sizeZ) - 6.5 * playerCount
  return Math.max(FLOOR_MIN_ACCEPTABLE_SCORE, Math.min(MAX_MIN_ACCEPTABLE_SCORE, Math.round(fitted)))
}

interface QualityPreset {
  /** Fairness attempts while the score is at or above the minimum, and while below it (see MAX_ATTEMPTS_BELOW_MIN). */
  attempts: number
  attemptsBelowMin: number
  /** A map scoring at least this is accepted. */
  targetScore: number
  /** Rounds of the quality pass (quality-pass.ts); 0 skips it. */
  passIterations: number
}

/** Normal is what the generator always did, plus one round of the quality pass. */
export const QUALITY_PRESETS: Record<RmgQuality, QualityPreset> = {
  fast: { attempts: 1, attemptsBelowMin: 1, targetScore: BALANCE_TARGET_SCORE, passIterations: 0 },
  normal: { attempts: MAX_BALANCE_ATTEMPTS, attemptsBelowMin: MAX_ATTEMPTS_BELOW_MIN, targetScore: BALANCE_TARGET_SCORE, passIterations: 1 },
  thorough: { attempts: 8, attemptsBelowMin: 14, targetScore: 90, passIterations: 3 },
}

export interface GenerateRandomMapFileOptions extends GenerateRandomMapOptions {
  mapName: string
  quality?: RmgQuality
  /** Last step before the file is written: gets the finished map and the zone of every tile, returns the map to write (names, ids). */
  dress?: (container: MapContainer, zoneIdByNode: ArrayLike<number>) => MapContainer
}

/** Reads the same bundled `template.map`/loaded-catalog pair
 *  `generateRandomMapFile` itself reads, for callers (the live-preview
 *  dialog) that need it without going through a full generation — kept
 *  here rather than in `generate-terrain.ts` so that file stays
 *  environment-agnostic (no Tauri fs, no store access), matching this
 *  file's own existing role as the Tauri/store orchestration layer. */
export async function readTemplateAndCatalog(): Promise<{ template: MapContainer; catalogById: Map<string, import('@/lib/catalog/types').CatalogMapObject> } | null> {
  if (!isTauri()) return null
  const catalog = useCatalogStore.getState().catalog
  if (!catalog) throw new Error('Load Game Data first (More → Game Data) so map objects can be resolved.')

  const { resourceDir, join } = await import('@tauri-apps/api/path')
  const templatePath = await join(await resourceDir(), 'resources', 'template.map')
  const templateBuffer = await readBinaryFile(templatePath)
  if (!templateBuffer) throw new Error(`Could not read the blank-map template at "${templatePath}"`)
  const template = readMapContainer(await gunzipBytes(new Uint8Array(templateBuffer)))
  const catalogById = new Map(catalog.mapObjects.map((o) => [o.id, o]))
  return { template, catalogById }
}

/**
 * Live-preview entry point (issue #210) — terrain only, no full generation.
 * Returns `null` outside Tauri, same convention as `generateRandomMapFile`.
 */
export async function previewTerrain(options: GenerateTerrainOptions): Promise<TerrainResult | null> {
  const loaded = await readTemplateAndCatalog()
  if (!loaded) return null
  return generateTerrain(loaded.template, loaded.catalogById, options)
}

export interface GeneratedMapBytes {
  bytes: Uint8Array
  balanceReport: BalanceReport
  playerBalance: PlayerBalance | null
  unreachablePlacements: UnreachablePlacement[]
  isolatedPlayerStarts: IsolatedPlayerStart[]
  warnings: string[]
  timings: GenerationTimings
}

/** The whole generation pipeline up to the finished gzipped `.map` bytes,
 *  with no editor-store side effects — shared by the dialog (via
 *  `generateRandomMapFile`) and the headless CLI path (issue #258). Returns
 *  `null` only when not running in Tauri. */
export async function generateRandomMapBytes(options: GenerateRandomMapFileOptions): Promise<GeneratedMapBytes | null> {
  if (!isTauri()) return null
  const catalog = useCatalogStore.getState().catalog
  if (!catalog) throw new Error('Load Game Data first (More → Game Data) so map objects can be resolved.')

  const loaded = await readTemplateAndCatalog()
  if (!loaded) return null
  // Retry until the layout is fair (issue #254): the built-in layout is
  // already near-symmetric, but guard/content rolls and road geometry still
  // leave the odd lopsided map. A re-roll continues the same RNG stream, so a
  // seeded generation stays reproducible. An imported game template is
  // authoritative about its own (possibly asymmetric) layout — never re-rolled.
  // Progress: the first attempt fills 0-60%; each re-roll then gets its own
  // 10% slice (60-90%) with a "Rebalancing" label that names the attempt and
  // the score it is trying to beat, so a longer run reads as deliberate work
  // rather than a stalled bar.
  const timer = createStageTimer()
  // The stage is timed under its plain label; the re-roll prefix would split one stage into one row per attempt.
  const report = (label: string, pct: number): void => {
    timer.mark(label)
    options.onProgress?.(label, pct)
  }
  const reportWindow = (lo: number, hi: number, prefix: string) => (label: string, pct: number): void => {
    timer.mark(label)
    options.onProgress?.(`${prefix}${label}`, Math.round(lo + (pct / 100) * (hi - lo)))
  }
  // One fairness score everywhere (issue #255): the same `computePlayerBalance`
  // the Stats panel shows, measured on the finished map, decides the re-roll.
  const fairnessOf = (result: { container: MapContainer }): number =>
    computePlayerBalance(extractMapContext(containerToRawBlocks(result.container)), catalog)?.score ?? 100
  const quality = QUALITY_PRESETS[options.quality ?? 'normal']
  const generation: GenerateRandomMapOptions = { ...options, powerAwareInteractables: options.quality !== 'fast' }
  let best = await generateRandomMap(loaded.template, catalog, { ...generation, onProgress: reportWindow(0, 60, '') })
  timer.mark(i18n.t('rmg.progress.fairnessCheck'))
  let bestScore = fairnessOf(best)
  options.onProgress?.(i18n.t('rmg.progress.checkingFairness', { score: bestScore }), 60)
  await yieldToUI()
  const minAcceptable = minAcceptableFairness(options.sizeX, options.sizeZ, options.playerCount)
  const attemptsAllowed = (): number => (bestScore < minAcceptable ? quality.attemptsBelowMin : quality.attempts)
  // The re-rolls share the 60-90% stretch, so each slice shrinks to fit the longest run.
  const slice = 30 / Math.max(1, Math.max(quality.attemptsBelowMin, quality.attempts) - 1)
  for (let attempt = 2; attempt <= attemptsAllowed() && !options.gameTemplateJson && !options.terrainOnly && bestScore < quality.targetScore; attempt++) {
    const lo = Math.round(60 + (attempt - 2) * slice)
    const prefix = i18n.t('rmg.progress.rebalancePrefix', { attempt, max: attemptsAllowed(), score: bestScore })
    options.onProgress?.(`${prefix}${i18n.t('rmg.progress.startingOver')}`, lo)
    await yieldToUI()
    const next = await generateRandomMap(loaded.template, catalog, { ...generation, onProgress: reportWindow(lo, Math.round(lo + slice), prefix) })
    timer.mark(i18n.t('rmg.progress.fairnessCheck'))
    const nextScore = fairnessOf(next)
    if (nextScore > bestScore) { best = next; bestScore = nextScore }
  }
  report(i18n.t('rmg.progress.playerZonesBalanced'), 90)
  const { balanceReport } = best
  let container = best.container
  // A mirrored map must stay a mirror image and a game template decides where its own objects go, so neither gets one-sided moves.
  if (quality.passIterations > 0 && !options.mirrored && !options.gameTemplateJson && !options.terrainOnly) {
    report(i18n.t('rmg.progress.qualityPass'), 91)
    await yieldToUI()
    container = runQualityPass(container, catalog, { iterations: quality.passIterations, rng: options.rng ?? Math.random }).container
  }

  report(i18n.t('rmg.progress.autoFixing'), 92)
  await yieldToUI()
  // On a mirrored map the auto-fix may nudge an object on one side only; the two sides stay alike enough
  // (every footprint it reads honours the mirrored flag, see computeFootprintTiles).
  const autoFixed = runPlacementAutoFix(container, catalog, { guaranteeReachability: true })
  const autoFixWarnings = autoFixed.warnings
  // The auto-fix may have taken a wall or guard away: a mirrored map gets its guard-free routes between starts closed again.
  const unDressed = options.mirrored ? closeGuardFreeRoutesInContainer(autoFixed.fixed, catalog) : autoFixed.fixed
  const fixed = options.dress ? options.dress(unDressed, best.zoneIdByNode) : unDressed

  // Whole-map reachability validation (reachability-validation.ts) —
  // runPlacementAutoFix above already ran its own reachability auto-fix
  // round (portal-aware; deletes/relocates decorative or pickable blockers,
  // relocates the target itself as a last resort), so this final read-only
  // pass only ever reports what THAT couldn't safely resolve — a real,
  // disclosed gap in the generated map, not a pre-fix snapshot.
  report(i18n.t('rmg.progress.validatingReachability'), 96)
  await yieldToUI()
  const finalContext = extractMapContext(containerToRawBlocks(fixed))
  const unreachablePlacements = findUnreachablePlacements(finalContext, catalog)
  // Merged-reachability's own blind spot (see reachability-validation.ts's
  // header comment): two player starts can each have a fully populated,
  // internally-reachable zone yet be mutually disconnected from each other,
  // which findUnreachablePlacements alone would never flag. Not auto-
  // fixable (would need a real terrain/road/portal decision), so this is
  // reported alongside unreachablePlacements rather than folded into
  // runPlacementAutoFix.
  const isolatedPlayerStarts = findIsolatedPlayerStarts(finalContext, catalog)

  report(i18n.t('rmg.progress.writingMapFile'), 98)
  await yieldToUI()
  const gzipped = await gzipBytes(buildMapContainer(fixed))

  const timings = timer.finish()
  options.onProgress?.(i18n.t('rmg.progress.done'), 100)
  const playerBalance = computePlayerBalance(finalContext, catalog)
  const balanceWarnings = playerBalance && playerBalance.score < BALANCE_TARGET_SCORE && !options.gameTemplateJson
    ? [i18n.t(playerBalance.reasons.length > 0 ? 'rmg.fairnessWarningReasons' : 'rmg.fairnessWarning', { score: playerBalance.score, verdict: i18n.t(`validate.balance.verdicts.${playerBalance.verdict}`), reasons: playerBalance.reasons.join('; ') })]
    : []
  return { bytes: gzipped, warnings: [...balanceWarnings, ...autoFixWarnings], balanceReport, playerBalance, unreachablePlacements, isolatedPlayerStarts, timings }
}

/**
 * Build a brand-new random `.map` document in memory and load it into the
 * app exactly like Import Map/New Map would — with no file path yet.
 * Returns null only when not running in Tauri.
 */
export async function generateRandomMapFile(options: GenerateRandomMapFileOptions): Promise<(OpenMapResult & { balanceReport: BalanceReport; playerBalance: PlayerBalance | null; unreachablePlacements: UnreachablePlacement[]; isolatedPlayerStarts: IsolatedPlayerStart[]; timings: GenerationTimings }) | null> {
  const generated = await generateRandomMapBytes(options)
  if (!generated) return null
  const { bytes, warnings, ...reports } = generated
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const name = options.mapName.endsWith('.map') ? options.mapName : `${options.mapName}.map`
  const result = await loadParsedMapFile(name, null, buffer)
  // Same reasoning as createNewMap(): a generated map has nowhere on disk
  // yet, so the dirty-dot/exit-guard must reflect that immediately.
  useMapDocumentStore.setState({ mapIsDirty: true })
  return { ...result, warnings: [...warnings, ...result.warnings], ...reports }
}
