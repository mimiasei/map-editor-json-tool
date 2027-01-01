// ─── Generate on this map ─────────────────────────────────────────────────────
// Runs chosen layers of the random map generator on the map that is open (generate-on-map.ts). Existing content is never touched,
// and the whole result is one undo step.

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from '@/components/ui/icons'
import { languageLabel } from '@/lib/languages'
import { Dialog, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DraggableDialogContent, DraggableDialogDragHandle } from '@/components/common/DraggableDialogContent'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import CheckGroup from '@/components/common/CheckGroup'
import InteractableSelectorDialog from '@/components/common/InteractableSelectorDialog'
import { cn } from '@/lib/utils'
import { useCatalogStore } from '@/store/useCatalogStore'
import { containerToRawBlocks, useMapDocumentStore } from '@/store/useMapDocumentStore'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useRegionHintsStore } from '@/store/useRegionHintsStore'
import { useBackgroundImageStore } from '@/store/useBackgroundImageStore'
import { playerCities } from '@/lib/map-grid/auto-player-areas'
import { extractMapContext } from '@/lib/map-extract'
import { createSeededRng } from '@/lib/rmg/seeded-rng'
import { decorationSubcategoryName } from '@/lib/map-grid/decoration-subcategories'
import { BIOME_NAMES, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { readTemplateAndCatalog } from '@/lib/rmg/generate-map-file'
import { BALANCE_TARGET_SCORE } from '@/lib/rmg/generate-map-file'
import { ProgressStatus } from '@/components/common/ProgressStatus'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { DIFFICULTY_LEVELS, RICHNESS_LEVELS, WATER_LEVELS, type RmgDifficulty, type RmgRichness } from '@/lib/rmg/classic-presets'
import TimingsPanel from '@/components/common/TimingsPanel'
import { logInfo } from '@/lib/logger'
import { formatDuration } from '@/lib/rmg/stage-timer'
import MapPlanPanel, { type PlannedTemplate } from '@/components/common/MapPlanPanel'
import { usePendingPlanStore } from '@/store/usePendingPlanStore'
import { applyPlanToMap, planToOnMapSettings } from '@/lib/rmg/plan-on-map'
import { ALL_BIOMES, defaultOnMapSettings, type OnMapSettings } from '@/lib/rmg/on-map-settings'
import { registerPlanResult } from '@/lib/rmg/plan-story'
import { buildPlanReport, snapshotProject, type PlanReport } from '@/lib/rmg/plan-report'
import { mapReadyPreview } from '@/lib/recent-preview'
import { useScenarioStore } from '@/store/useScenarioStore'
import { DECORATION_TYPES, TREASURE_TYPES, generateOnMap, OnMapCancelled, type OnMapResult } from '@/lib/rmg/generate-on-map'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** The tiles of a valley are rare in hand-made maps and in the game's own generator, so only hills get a slider. */
const VALLEY_CHANCE = 0.03
/** Share of forest-marked tiles that get a tree (the rest stay open, so a forest has paths and clearings). */
const FOREST_DENSITY = 0.7

/** One row of the left rail and, when selected, the pane on the right. */
interface Feature {
  id: string
  group: 'layout' | 'objects'
  title: string
  on: boolean
  setOn: (on: boolean) => void
  summary: string
  body: ReactNode
}

function SliderRow({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-muted-foreground w-16 shrink-0">{label}</span>
      <Slider value={[value]} onValueChange={(v) => onChange(v[0])} min={min} max={max} step={step} className="flex-1" />
      <span className="text-xs tabular-nums w-10 text-right">{Number.isInteger(step) ? value : value.toFixed(2)}</span>
    </div>
  )
}

export default function GenerateOnMapDialog({ open, onOpenChange }: Props) {
  const { t } = useTranslation()
  const catalog = useCatalogStore((s) => s.catalog)
  // Every value of the dialog lives in one object, so a plan can set them all at once and Clear plan can put the user's own back.
  const [vals, setVals] = useState<OnMapSettings>(defaultOnMapSettings)
  const set = <K extends keyof OnMapSettings>(key: K) => (v: OnMapSettings[K]) => setVals((p) => ({ ...p, [key]: v }))
  const { richness, difficulty, terrainOn, terrainMode, terrainScope, terrainBiomes, bordersOn, waterOn, waterChance, elevationOn, hillChance, minesOn, roadsOn, spurChance, riversOn, riverCount, treasuresOn, treasureDensity, treasureTypes, decorationsOn, decorationTypes, decorationDensity, biomePurity, highContrast, interactablesOn, interactableDensity, disabledSids, encountersOn, encounterDensity, guardExisting } = vals
  const setRichness = set('richness')
  const setDifficulty = set('difficulty')
  const setTerrainOn = set('terrainOn')
  const setTerrainMode = set('terrainMode')
  const setTerrainScope = set('terrainScope')
  const setTerrainBiomes = set('terrainBiomes')
  const setBordersOn = set('bordersOn')
  const setWaterOn = set('waterOn')
  const setWaterChance = set('waterChance')
  const setElevationOn = set('elevationOn')
  const setHillChance = set('hillChance')
  const setMinesOn = set('minesOn')
  const setRoadsOn = set('roadsOn')
  const setSpurChance = set('spurChance')
  const setRiversOn = set('riversOn')
  const setRiverCount = set('riverCount')
  const setTreasuresOn = set('treasuresOn')
  const setTreasureDensity = set('treasureDensity')
  const setTreasureTypes = set('treasureTypes')
  const setDecorationsOn = set('decorationsOn')
  const setDecorationTypes = set('decorationTypes')
  const setDecorationDensity = set('decorationDensity')
  const setBiomePurity = set('biomePurity')
  const setHighContrast = set('highContrast')
  const setInteractablesOn = set('interactablesOn')
  const setInteractableDensity = set('interactableDensity')
  const setDisabledSids = set('disabledSids')
  const setEncountersOn = set('encountersOn')
  const setEncounterDensity = set('encounterDensity')
  const setGuardExisting = set('guardExisting')
  const [pickerOpen, setPickerOpen] = useState(false)
  const [selected, setSelected] = useState('treasures')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<OnMapResult['added'] | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [balance, setBalance] = useState<OnMapResult['balance']>(null)
  const [timings, setTimings] = useState<OnMapResult['timings'] | null>(null)
  /** Finish is the automatic run, Pick features the layer-by-layer one. */
  const [mode, setMode] = useState<'finish' | 'custom'>('finish')
  /** The run was started by AI Map Setup's Create: the dialog is a progress card and then a "Map ready" panel; the layer settings stay behind "Adjust layers". */
  const [guided, setGuided] = useState(false)
  /** What AI Map Setup added to the painting for the plan (cities), shown in the Map ready panel. */
  const [setupNotes, setSetupNotes] = useState<string[]>([])
  /** What the plan created (read from the project and the dressed map) and a picture of the finished map, for the Map ready panel. */
  const [report, setReport] = useState<PlanReport | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  // A map painted from a picture: Finish derives the zones, adds portals and heroes, and fills the Regions marks. On by itself while a picture is behind the map or marks exist; the user can overrule it.
  const regionHints = useRegionHintsStore((st) => st.hints)
  const markedTiles = useRegionHintsStore((st) => st.forestTiles + st.mountainTiles)
  const pictureBehind = useBackgroundImageStore((st) => st.url !== null)
  const cityCount = useMapContextStore((st) => (st.context ? playerCities(st.context).length : 0))
  const [paintedChoice, setPaintedChoice] = useState<boolean | null>(null)
  /** A plan from the description (and the picture): applied to the map after the run, see plan-on-map.ts. */
  const [planned, setPlanned] = useState<PlannedTemplate | null>(null)
  /** The user's own values from before the plan was set (Clear plan puts them back) and the values the plan set (what the "set by the plan" marks compare against). */
  const beforePlan = useRef<OnMapSettings | null>(null)
  const [planValues, setPlanValues] = useState<OnMapSettings | null>(null)
  /** Sets or clears the plan: a plan writes its values into the dialog; clearing restores the user's. Returns the values the plan set. */
  const choosePlan = (p: PlannedTemplate | null): OnMapSettings | undefined => {
    if (!p) {
      if (beforePlan.current) setVals(beforePlan.current)
      beforePlan.current = null
      setPlanValues(null)
      setPlanned(null)
      return undefined
    }
    if (!beforePlan.current) beforePlan.current = vals
    const next = planToOnMapSettings(p.plan, catalog, vals)
    setVals(next)
    setPlanValues(next)
    setPlanned(p)
    return next
  }
  const backgroundUrl = useBackgroundImageStore((st) => st.url)
  const [replaceAreas, setReplaceAreas] = useState(false)
  const painted = paintedChoice ?? (markedTiles > 0 || pictureBehind)
  const abortRef = useRef<AbortController | null>(null)
  // Closing the dialog cancels a run in progress: nothing is written to the map until it has finished.
  useEffect(() => { if (!open) abortRef.current?.abort() }, [open])
  const [progress, setProgress] = useState<{ pct: number; label: string } | null>(null)
  // A different map was opened or started: the last run's report belongs to the old one.
  const documentSerial = useMapDocumentStore((s) => s.documentSerial)
  useEffect(() => {
    abortRef.current?.abort()
    setResult(null); setWarnings([]); setBalance(null); setTimings(null); setError(null); setProgress(null); setGuided(false); setSetupNotes([]); setReport(null); setPreview(null); setPaintedChoice(null); setReplaceAreas(false); setPlanned(null)
    if (beforePlan.current) setVals(beforePlan.current)
    beforePlan.current = null
    setPlanValues(null)
  }, [documentSerial])
  // A plan made in the map-from-image window for this very map is set when the dialog opens.
  const pendingPlan = usePendingPlanStore((st) => st.planned)
  const pendingSerial = usePendingPlanStore((st) => st.serial)
  const pendingFinish = usePendingPlanStore((st) => st.autoFinish)
  useEffect(() => {
    if (!open || (!pendingPlan && !pendingFinish)) return
    const notes = usePendingPlanStore.getState().notes
    usePendingPlanStore.getState().clear()
    if (pendingSerial !== documentSerial) return
    const next = choosePlan(pendingPlan)
    if (pendingFinish && catalog) { setGuided(true); setSetupNotes(notes); handleGenerate(true, pendingPlan, next) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingPlan, pendingSerial, pendingFinish, documentSerial])

  // Borders need zones: the ones the terrain layer lays out in this run, or the map's own (a generated map keeps them as areas).
  const mapZoneCount = useMapContextStore((s) => s.context?.zoneAreas?.length ?? 0)
  // Lakes: the full generator's own few/some/many chances (its Islands need a whole-map layout, so they are left out).
  const waterLevels = WATER_LEVELS.filter((l) => l.id !== 'islands')
  const waterLevel = waterLevels.find((l) => Math.abs(l.waterChance - waterChance) < 0.001)
  const definedZones = terrainOn && terrainMode === 'defined'
  const definedAreaCount = useMapContextStore((s) => new Set((s.context?.customAreasPainting ?? []).filter((id) => id !== 0)).size)
  // Player areas the user already painted are what the terrain should follow, so they are the default; without any, that choice cannot stand.
  useEffect(() => { setVals((p) => ({ ...p, terrainMode: definedAreaCount > 0 ? 'defined' : p.terrainMode === 'defined' ? 'zones' : p.terrainMode })) }, [definedAreaCount, documentSerial])
  const zonesAvailable = definedZones ? definedAreaCount > 0 : (terrainOn && terrainMode === 'zones') || mapZoneCount > 1
  const bordersChosen = bordersOn && zonesAvailable

  const nothingChosen = (!terrainOn || definedZones || terrainBiomes.size === 0) && !bordersChosen && !waterOn && !elevationOn && !minesOn && !roadsOn && !riversOn && (!treasuresOn || treasureTypes.size === 0) && (!decorationsOn || decorationTypes.size === 0) && !interactablesOn && !encountersOn

  /** `finish`: every layer on with every kind, and the terrain laid out with zones when the map is still a blank one-biome map (otherwise the terrain stays). With a plan, Finish follows the plan's values instead (`settingsNow` when the plan was only just set). */
  const handleGenerate = (finish = false, plannedNow: PlannedTemplate | null = planned, settingsNow: OnMapSettings = vals) => {
    const v = settingsNow
    const everything = finish && !plannedNow
    const current = useMapDocumentStore.getState().container
    if (!current || !catalog) return
    setBusy(true)
    setError(null)
    const abort = new AbortController()
    abortRef.current = abort
    setResult(null)
    setReport(null)
    setWarnings([])
    setBalance(null)
    setTimings(null)
    // Let the busy state paint before the synchronous generation blocks the thread.
    window.setTimeout(async () => {
      try {
        const tilesMap = useMapContextStore.getState().context?.tilesMap ?? []
        const blank = tilesMap.length > 0 && tilesMap.every((b) => b === tilesMap[0])
        // Painted player areas on a map with terrain of its own: Finish builds the borders around them, the way the user drew the zones.
        const paintedAreas = finish && !blank && definedAreaCount > 1
        const paintedMap = finish && painted
        const terrainLayer = paintedMap ? undefined : finish ? (blank ? { mode: 'zones' as const, scope: 'unpainted' as const, biomes: plannedNow ? v.terrainBiomes : new Set<BiomeId>(ALL_BIOMES) } : undefined) : v.terrainOn && v.terrainMode !== 'defined' ? { mode: v.terrainMode, scope: v.terrainScope, biomes: v.terrainBiomes } : undefined
        const template = terrainLayer?.mode === 'zones' ? (await readTemplateAndCatalog())?.template : undefined
        if (terrainLayer?.mode === 'zones' && !template) throw new Error(t('mapGrid.generateOnMap.needsDesktop'))
        const layers = {
          settings: { richness: v.richness, difficulty: v.difficulty },
          terrain: terrainLayer ? { ...terrainLayer, template } : undefined,
          borders: paintedMap || (finish ? blank || paintedAreas || mapZoneCount > 1 : bordersChosen),
          definedZones: paintedMap || (finish ? paintedAreas : bordersChosen && definedZones),
          painted: paintedMap ? { replaceAreas, hints: markedTiles > 0 ? regionHints : undefined } : undefined,
          regions: paintedMap && markedTiles > 0 ? { hints: regionHints, forestDensity: FOREST_DENSITY } : undefined,
          water: everything || v.waterOn ? { chance: v.waterChance } : undefined,
          elevation: everything || v.elevationOn ? { hillChance: v.hillChance, valleyChance: VALLEY_CHANCE } : undefined,
          mines: everything || v.minesOn ? {} : undefined,
          roads: everything || v.roadsOn ? { spurChance: v.spurChance } : undefined,
          rivers: everything || v.riversOn ? { count: v.riverCount } : undefined,
          treasures: everything || v.treasuresOn ? { density: v.treasureDensity, types: everything ? new Set(TREASURE_TYPES) : v.treasureTypes } : undefined,
          decorations: everything || v.decorationsOn ? { types: everything ? new Set(DECORATION_TYPES) : v.decorationTypes, density: v.decorationDensity, biomePurity: v.biomePurity, allowHighContrastBiomes: v.highContrast } : undefined,
          interactables: everything || v.interactablesOn ? { density: v.interactableDensity, disabledSids: v.disabledSids } : undefined,
          encounters: everything || v.encountersOn ? { density: v.encounterDensity, guardExisting: v.guardExisting } : undefined,
        }
        const out = await generateOnMap(current, catalog, layers, createSeededRng(Math.floor(Math.random() * 2 ** 31)), (label, pct) => setProgress({ label, pct }), abort.signal)
        // The plan's names, danger, goal, heroes and items go onto the finished map before it is written (still one undo step).
        const applied = plannedNow ? applyPlanToMap({ container: out.container, before: current, plan: plannedNow.plan, catalog, mapName: plannedNow?.plan.title || useScenarioStore.getState().mapName || 'map', existingHeroSids: Object.keys(useScenarioStore.getState().customHeroes), existingArtifactIds: Object.keys(useScenarioStore.getState().customArtifacts), holdDays: plannedNow.holdDays }) : null
        if (applied) {
          for (const note of applied.notes) out.warnings.push(note)
          logInfo(`Plan on the map: ${applied.guardsScaled} guards scaled, ${applied.dressed.named} towns named, goal ${applied.dressed.goal ? `${applied.dressed.goal.kind} ${applied.dressed.goal.name}` : 'none'}${applied.notes.length > 0 ? `; ${applied.notes.join(' ')}` : ''}`)
        }
        // One store write = one undo step (applyEdit does the same per edit).
        useMapDocumentStore.setState({ container: applied?.container ?? out.container, mapIsDirty: true })
        useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(applied?.container ?? out.container)))
        // The map is the open one now: the names' texts, heroes, items and the story go into its project.
        if (applied && plannedNow) {
          const projectBefore = snapshotProject()
          const registered = await registerPlanResult({ dressed: applied.dressed, plan: plannedNow.plan, description: plannedNow.description, withStory: plannedNow.withStory, textLang: plannedNow.textLang, mapName: plannedNow?.plan.title || useScenarioStore.getState().mapName || 'map', seed: Math.floor(Math.random() * 1e9) })
          for (const line of registered.logs) logInfo(line)
          if (registered.storyError) out.warnings.push(registered.storyError)
          setReport(buildPlanReport({ plan: plannedNow.plan, dressed: applied.dressed, guardsScaled: applied.guardsScaled, before: projectBefore, story: registered.story, storyError: registered.storyError }))
          // The plan is on the map now: Adjust layers and a second Generate must not apply it again (a second intro, renamed towns, heroes twice).
          setPlanned(null)
        }
        if (finish) setPreview(mapReadyPreview(extractMapContext(containerToRawBlocks(applied?.container ?? out.container))))
        // A finished map keeps neither the picture it was made from nor the forest and mountain marks it was filled from.
        if (finish) { useBackgroundImageStore.getState().clear(); useRegionHintsStore.getState().clear() }
        setResult(out.added)
        setWarnings(out.warnings)
        setBalance(out.balance)
        setTimings(out.timings)
        logInfo(`Generate on map time: ${formatDuration(out.timings.totalMs)} — ${out.timings.stages.map((s) => `${s.label} ${formatDuration(s.ms)}`).join(', ')}`)
      } catch (e) {
        setError(e instanceof OnMapCancelled ? t('mapGrid.generateOnMap.cancelled') : e instanceof Error ? e.message : String(e))
      } finally {
        setBusy(false)
        setProgress(null)
        abortRef.current = null
      }
    }, 30)
  }

  const levelLabel = (group: 'richness' | 'difficulty' | 'water', id: string) => t(`common.generateRandomMapDialog.levels.${group}.${id}` as never)
  const g = (key: string, opts?: Record<string, unknown>) => t(`mapGrid.generateOnMap.${key}` as never, opts as never) as unknown as string
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2))

  const setLayout = (on: boolean) => { setTerrainOn(on); setBordersOn(on); setWaterOn(on); setElevationOn(on); setRoadsOn(on); setRiversOn(on) }
  const setObjects = (on: boolean) => { setMinesOn(on); setTreasuresOn(on); setDecorationsOn(on); setInteractablesOn(on); setEncountersOn(on) }
  // Pressed while every switch is on (the raw switches: Borders can be on but held back when the map has no zones); pressing it again clears them all.
  const layoutAll = terrainOn && bordersOn && waterOn && elevationOn && roadsOn && riversOn
  const layoutNone = !terrainOn && !bordersOn && !waterOn && !elevationOn && !roadsOn && !riversOn
  const objectsAll = minesOn && treasuresOn && decorationsOn && interactablesOn && encountersOn
  const objectsNone = !minesOn && !treasuresOn && !decorationsOn && !interactablesOn && !encountersOn
  const everythingOn = layoutAll && objectsAll
  const layoutOnly = layoutAll && objectsNone
  const objectsOnly = layoutNone && objectsAll
  // One fixed width so the three buttons line up, wide enough for the longest label in any language (Только объекты).
  const presetCls = (pressed: boolean) => cn('inline-flex w-32 items-center justify-center rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50', pressed ? 'border-primary/50 bg-accent text-accent-foreground' : 'border-border bg-card hover:bg-accent/50')
  const resetAll = () => setVals({ ...defaultOnMapSettings(), terrainMode: definedAreaCount > 0 ? 'defined' : 'zones' })

  const features: Feature[] = [
    {
      id: 'terrain', group: 'layout', title: g('terrain'), on: terrainOn, setOn: setTerrainOn, summary: `${terrainBiomes.size}/${ALL_BIOMES.length}`,
      body: (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Select value={terrainMode} onValueChange={(v) => setTerrainMode(v as 'zones' | 'patches' | 'defined')}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="zones">{g('terrainZones')}</SelectItem>
                <SelectItem value="patches">{g('terrainPatches')}</SelectItem>
                <SelectItem value="defined" disabled={definedAreaCount === 0}>{g('terrainDefined')}</SelectItem>
              </SelectContent>
            </Select>
            <Select value={terrainScope} disabled={definedZones} onValueChange={(v) => setTerrainScope(v as 'unpainted' | 'all')}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unpainted">{g('scopeUnpainted')}</SelectItem>
                <SelectItem value="all">{g('scopeAll')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className={definedZones ? 'opacity-50 pointer-events-none' : undefined}>
            <CheckGroup options={ALL_BIOMES.map((id) => ({ id, label: BIOME_NAMES[id] }))} selected={terrainBiomes} onChange={setTerrainBiomes} />
          </div>
        </>
      ),
    },
    { id: 'borders', group: 'layout', title: g('borders'), on: bordersChosen, setOn: setBordersOn, summary: '', body: <p className="text-xs text-muted-foreground">{zonesAvailable ? g('bordersHint') : g('bordersNeedZones')}</p> },
    {
      id: 'water', group: 'layout', title: g('water'), on: waterOn, setOn: setWaterOn, summary: fmt(waterChance),
      body: (
        <>
          <div className="space-y-1">
            <Label className="text-xs">{t('common.generateRandomMapDialog.water')}</Label>
            <Select value={waterLevel?.id ?? ''} onValueChange={(v) => setWaterChance(waterLevels.find((l) => l.id === v)?.waterChance ?? waterChance)}>
              <SelectTrigger className="h-7 text-xs"><SelectValue placeholder={g('densityCustom')} /></SelectTrigger>
              <SelectContent>{waterLevels.map((l) => (<SelectItem key={l.id} value={l.id}>{levelLabel('water', l.id)}</SelectItem>))}</SelectContent>
            </Select>
          </div>
          <SliderRow label={g('amount')} value={waterChance} min={0.05} max={0.8} step={0.05} onChange={setWaterChance} />
        </>
      ),
    },
    { id: 'elevation', group: 'layout', title: g('elevation'), on: elevationOn, setOn: setElevationOn, summary: fmt(hillChance), body: <SliderRow label={g('amount')} value={hillChance} min={0.1} max={1} step={0.05} onChange={setHillChance} /> },
    { id: 'roads', group: 'layout', title: g('roads'), on: roadsOn, setOn: setRoadsOn, summary: fmt(spurChance), body: <SliderRow label={g('roadSpurs')} value={spurChance} min={0} max={1} step={0.05} onChange={setSpurChance} /> },
    { id: 'rivers', group: 'layout', title: g('rivers'), on: riversOn, setOn: setRiversOn, summary: fmt(riverCount), body: <SliderRow label={g('riverCount')} value={riverCount} min={1} max={5} step={1} onChange={setRiverCount} /> },
    { id: 'mines', group: 'objects', title: g('mines'), on: minesOn, setOn: setMinesOn, summary: '', body: <p className="text-xs text-muted-foreground">{g('minesHint')}</p> },
    {
      id: 'treasures', group: 'objects', title: g('treasures'), on: treasuresOn, setOn: setTreasuresOn, summary: `${treasureTypes.size}/${TREASURE_TYPES.length} · ${fmt(treasureDensity)}`,
      body: (
        <>
          <CheckGroup options={TREASURE_TYPES.map((type) => ({ id: type, label: g(`treasureType.${type}`) }))} selected={treasureTypes} onChange={setTreasureTypes} />
          <SliderRow label={g('amount')} value={treasureDensity} min={0.2} max={3} step={0.1} onChange={setTreasureDensity} />
        </>
      ),
    },
    {
      id: 'decorations', group: 'objects', title: g('decorations'), on: decorationsOn, setOn: setDecorationsOn, summary: `${decorationTypes.size}/${DECORATION_TYPES.length} · ${fmt(decorationDensity)}`,
      body: (
        <>
          <CheckGroup options={DECORATION_TYPES.map((type) => ({ id: type, label: decorationSubcategoryName(type) }))} selected={decorationTypes} onChange={setDecorationTypes} />
          <SliderRow label={g('density')} value={decorationDensity} min={0.05} max={1} step={0.05} onChange={setDecorationDensity} />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground" title={t('mapGrid.toolBrushSettingsPopover.biomeMixTooltip.obstacles')}>{t('mapGrid.toolBrushSettingsPopover.biomeMix')}</span>
              <span className="text-xs text-muted-foreground">
                {biomePurity >= 1 ? t('mapGrid.toolBrushSettingsPopover.thisBiomeOnly') : biomePurity <= 0 ? t('mapGrid.toolBrushSettingsPopover.allBiomes') : `${Math.round(biomePurity * 100)}% pure`}
              </span>
            </div>
            <Slider value={[biomePurity]} onValueChange={(v) => setBiomePurity(v[0])} min={0} max={1} step={0.01} />
            <label className="flex items-center gap-2 text-xs" title={t('mapGrid.toolBrushSettingsPopover.whenOffACrossBiome')}>
              <Checkbox checked={highContrast} onCheckedChange={(v) => setHighContrast(v === true)} />
              {t('mapGrid.toolBrushSettingsPopover.allowHighContrastBiomes')}
            </label>
          </div>
        </>
      ),
    },
    {
      id: 'interactables', group: 'objects', title: g('interactables'), on: interactablesOn, setOn: setInteractablesOn, summary: fmt(interactableDensity),
      body: (
        <>
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => setPickerOpen(true)}>{g('chooseInteractables', { count: disabledSids.size })}</Button>
          <SliderRow label={g('density')} value={interactableDensity} min={0.05} max={0.4} step={0.01} onChange={setInteractableDensity} />
        </>
      ),
    },
    {
      id: 'encounters', group: 'objects', title: g('encounters'), on: encountersOn, setOn: setEncountersOn, summary: fmt(encounterDensity),
      body: (
        <>
          <SliderRow label={g('density')} value={encounterDensity} min={0.05} max={1} step={0.05} onChange={setEncounterDensity} />
          <label className="flex items-center gap-2 text-xs">
            <Checkbox checked={guardExisting} onCheckedChange={(v) => setGuardExisting(v === true)} />
            {g('guardExisting')}
          </label>
        </>
      ),
    },
  ]
  const current = features.find((f) => f.id === selected) ?? features[0]
  // A feature is "set by the plan" while its values are still the plan's and differ from the dialog's defaults.
  const planKeys: Record<string, (keyof OnMapSettings)[]> = {
    terrain: ['terrainBiomes'], water: ['waterOn', 'waterChance'], elevation: ['elevationOn', 'hillChance'], roads: ['roadsOn', 'spurChance'], rivers: ['riversOn', 'riverCount'], mines: ['minesOn'],
    treasures: ['treasuresOn', 'treasureDensity'], decorations: ['decorationsOn', 'decorationTypes', 'decorationDensity'], interactables: ['interactablesOn', 'interactableDensity', 'disabledSids'], encounters: ['encountersOn', 'encounterDensity'],
  }
  // Any value of a feature that differs from the dialog's default (its switch included) gets a dot in the rail.
  const dotKeys: Record<string, (keyof OnMapSettings)[]> = { ...planKeys, terrain: ['terrainOn', 'terrainMode', 'terrainScope', 'terrainBiomes'], borders: ['bordersOn'] }
  const sameValue = (a: unknown, b: unknown) => (a instanceof Set && b instanceof Set ? a.size === b.size && [...a].every((x) => b.has(x)) : a === b)
  const changed = (id: string): boolean => {
    const defaults = defaultOnMapSettings()
    return (dotKeys[id] ?? []).some((k) => !sameValue(vals[k], defaults[k]))
  }
  const fromPlan = (id: string): boolean => {
    const keys = planKeys[id]
    if (!planValues || !keys) return false
    const defaults = defaultOnMapSettings()
    return keys.every((k) => sameValue(vals[k], planValues[k])) && keys.some((k) => !sameValue(planValues[k], defaults[k]))
  }
  const groups = [{ id: 'layout' as const, title: g('groupLayout') }, { id: 'objects' as const, title: g('groupObjects') }]

  /** Arrow keys walk the rail and Space flips the selected feature (only when the rail itself has focus, not a switch inside it). */
  const onRailKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const i = features.findIndex((f) => f.id === current.id)
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelected(features[Math.min(features.length - 1, i + 1)].id) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected(features[Math.max(0, i - 1)].id) }
    else if (e.key === ' ') { e.preventDefault(); current.setOn(!current.on) }
    else if (e.key === 'Enter' && !busy && !nothingChosen && catalog) { e.preventDefault(); handleGenerate() }
  }

  const status = (error || result) && (
    <div className="space-y-1">
      {error && <p className="text-xs text-destructive">{error}</p>}
      {result && (
        <>
          <p className="text-xs text-emerald-600">{t('mapGrid.generateOnMap.done', result)}</p>
          {balance && <p className="text-xs">{t(balance.score < BALANCE_TARGET_SCORE && balance.reasons.length > 0 ? 'rmg.fairnessWarningReasons' : 'rmg.fairnessWarning', { score: balance.score, verdict: t(`validate.balance.verdicts.${balance.verdict}` as never), reasons: balance.reasons.join('; ') })}</p>}
          {warnings.slice(0, 6).map((w) => <p key={w} className="text-xs text-muted-foreground">{w}</p>)}
          {timings && <TimingsPanel timings={timings} />}
        </>
      )}
    </div>
  )

  const startCls = (on: boolean) => cn('cursor-pointer rounded-[10px] border px-4 py-3.5 outline-none focus-visible:ring-1 focus-visible:ring-ring', on ? 'border-2 border-primary bg-accent' : 'border-border bg-card hover:bg-accent/40')
  const radioCls = (on: boolean) => cn('mt-0.5 size-4 shrink-0 rounded-full bg-card', on ? 'border-[5px] border-primary' : 'border-[1.5px] border-border')
  const levelRow = (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-44 space-y-1">
        <Label className="text-xs">{t('common.generateRandomMapDialog.richness')}</Label>
        <Select value={richness} onValueChange={(v) => setRichness(v as RmgRichness)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>{RICHNESS_LEVELS.map((l) => (<SelectItem key={l.id} value={l.id}>{levelLabel('richness', l.id)}</SelectItem>))}</SelectContent>
        </Select>
      </div>
      <div className="w-44 space-y-1">
        <Label className="text-xs">{t('common.generateRandomMapDialog.difficulty')}</Label>
        <Select value={difficulty} onValueChange={(v) => setDifficulty(v as RmgDifficulty)}>
          <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>{DIFFICULTY_LEVELS.map((l) => (<SelectItem key={l.id} value={l.id}>{levelLabel('difficulty', l.id)}</SelectItem>))}</SelectContent>
        </Select>
      </div>
    </div>
  )

  if (guided) {
    const planTitle = planned?.plan.title || useScenarioStore.getState().mapName || ''
    const list = (names: string[]) => names.join(', ')
    const rows: { label: string; value: ReactNode }[] = []
    if (setupNotes.length > 0) rows.push({ label: g('aiCities'), value: setupNotes.join(' ') })
    if (report) {
      if (report.zones.length > 0) rows.push({ label: g('aiRowZones'), value: g('aiZonesValue', { n: report.zones.length, names: list(report.zones.map((z) => z.name)) }) })
      if (report.heroes.length > 0) rows.push({ label: g('aiRowHeroes'), value: list(report.heroes) })
      if (report.items.length > 0) rows.push({ label: g('aiRowItems'), value: list(report.items) })
      if (report.quests.length > 0) rows.push({ label: g('aiRowQuests'), value: list(report.quests) })
      if (report.dialogs.length > 0) {
        rows.push({
          label: g('aiRowDialogs'),
          value: (
            <details>
              <summary className="cursor-pointer">{g('aiDialogsValue', { n: report.dialogs.length })}</summary>
              <div className="mt-2 space-y-2">
                {report.dialogs.map((d) => (
                  <div key={d.id} className="rounded-md bg-muted/50 px-3 py-2">
                    <p className="font-mono text-[11px] text-muted-foreground">{d.id}</p>
                    {d.texts.map((tx, i) => <p key={i} className="mt-1 text-xs">{tx}</p>)}
                  </div>
                ))}
              </div>
            </details>
          ),
        })
      }
      if (report.textCount > 0) {
        rows.push({ label: g('aiRowTexts'), value: g('aiTextsValue', { n: report.textCount, source: g(report.textSource === 'service' ? 'aiSourceService' : 'aiSourceBuiltIn'), also: report.extraLang ? g('aiAlsoIn', { lang: languageLabel(report.extraLang) }) : '' }) })
      }
      if (report.guardsScaled > 0) rows.push({ label: g('aiRowGuards'), value: g('aiGuardsValue', { n: report.guardsScaled }) })
      if (report.weeklyMonsters) rows.push({ label: g('aiRowWeekly'), value: g('aiWeeklyValue', { squads: report.weeklyMonsters.squads, weeks: report.weeklyMonsters.weeks }) })
      if (report.goal) rows.push({ label: g('aiRowGoal'), value: g(`aiGoal_${report.goal.kind}`, { name: report.goal.name }) + (report.goal.holdDays ? g('aiGoalHold', { days: report.goal.holdDays }) : '') })
      if (report.notIncluded.length > 0) rows.push({ label: g('aiRowNotIncluded'), value: <ul className="list-disc pl-4 space-y-0.5">{report.notIncluded.slice(0, 8).map((n) => <li key={n}>{n}</li>)}</ul> })
    }
    if (result) rows.push({ label: g('aiGenerated'), value: t('mapGrid.generateOnMap.done', result) })
    const notes = [...(balance ? [t(balance.score < BALANCE_TARGET_SCORE && balance.reasons.length > 0 ? 'rmg.fairnessWarningReasons' : 'rmg.fairnessWarning', { score: balance.score, verdict: t(`validate.balance.verdicts.${balance.verdict}` as never), reasons: balance.reasons.join('; ') })] : []), ...(report?.storyError ? [report.storyError] : []), ...warnings.filter((w) => w !== report?.storyError)]
    if (notes.length > 0) rows.push({ label: g('aiNotes'), value: <ul className="space-y-0.5">{notes.slice(0, 8).map((n) => <li key={n}>{n}</li>)}</ul> })
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DraggableDialogContent className="p-0 gap-0 overflow-hidden" defaultWidth={760} defaultHeight={780} minWidth={520} minHeight={360} storageKey="generate-on-map-ready-v2">
          {busy || error ? (
            <DraggableDialogDragHandle className="px-6 pt-6 pb-3 pr-10 border-b border-border shrink-0">
              <DialogTitle>{busy ? planTitle : g('aiFailedTitle')}</DialogTitle>
              <DialogDescription className="text-xs">{busy ? g('aiBuildingEyebrow') : error}</DialogDescription>
            </DraggableDialogDragHandle>
          ) : (
            <DraggableDialogDragHandle className="h-5 shrink-0"><DialogTitle className="sr-only">{g('aiReadyTitle', { name: planTitle })}</DialogTitle></DraggableDialogDragHandle>
          )}
          <div className="flex-1 min-h-0 overflow-auto px-8 pb-4 pt-2 space-y-4">
            {busy && (
              <>
                <ProgressStatus value={progress?.pct ?? 0} label={progress?.label ?? ''} />
                <p className="text-xs text-muted-foreground">{g('aiBuildingNote')}</p>
              </>
            )}
            {!busy && !error && (
              <>
                {preview && <img src={preview} alt="" className="w-full max-h-52 rounded-lg object-cover" style={{ imageRendering: 'pixelated' }} />}
                <div className="flex items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"><Check className="h-4 w-4" /></span>
                  <h2 className="text-2xl font-bold tracking-tight">{g('aiReadyTitle', { name: planTitle })}</h2>
                </div>
                <p className="text-sm text-muted-foreground">{g('aiReadyIntro')}</p>
                {rows.length > 0 && (
                  <div className="overflow-hidden rounded-lg border border-border">
                    {rows.map((r) => (
                      <div key={r.label} className="grid grid-cols-[130px_1fr] gap-4 px-4 py-2.5 text-sm odd:bg-muted/30">
                        <span className="text-xs font-semibold text-muted-foreground pt-0.5">{r.label}</span>
                        <div className="min-w-0 break-words">{r.value}</div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="rounded-md bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">{g('aiUntested')}</p>
              </>
            )}
          </div>
          <div className="px-8 py-4 border-t border-border flex items-center justify-end gap-2 shrink-0">
            {busy ? (
              <Button size="sm" variant="destructive" onClick={() => abortRef.current?.abort()}>{t('mapGrid.generateOnMap.cancel')}</Button>
            ) : (
              <>
                <Button size="sm" variant="outline" onClick={() => setGuided(false)}>{g('aiAdjust')}</Button>
                {!error && <Button size="sm" onClick={() => { onOpenChange(false); useViewBridgeStore.getState().openMapGrid() }}>{g('aiOpenMapGrid')}</Button>}
                {error && <Button size="sm" onClick={() => onOpenChange(false)}>{t('ui.close')}</Button>}
              </>
            )}
          </div>
        </DraggableDialogContent>
      </Dialog>
    )
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DraggableDialogContent className="p-0 gap-0 overflow-hidden" defaultWidth={900} defaultHeight={800} minWidth={640} minHeight={420} storageKey="generate-on-map-v3">
          <DraggableDialogDragHandle className="px-6 pt-6 pb-3 pr-10 border-b border-border shrink-0">
            <DialogTitle>{t('mapGrid.generateOnMap.title')}</DialogTitle>
            <DialogDescription className="text-xs">{t('mapGrid.generateOnMap.description')}</DialogDescription>
          </DraggableDialogDragHandle>
          <div className="shrink-0 border-b border-border px-6 py-3">
            <div className="grid grid-cols-2 gap-3" role="tablist">
              {([['finish', g('finish'), g('modeFinishSub')], ['custom', g('modePick'), g('modePickSub')]] as const).map(([id, title, sub]) => (
                <button key={id} type="button" role="tab" aria-selected={mode === id} disabled={busy} onClick={() => setMode(id)} className={cn('rounded-[10px] border px-4 py-3 text-left transition-colors disabled:opacity-60', mode === id ? 'border-2 border-primary bg-accent' : 'border-border bg-card hover:bg-accent/40')}>
                  <span className={cn('block text-[15px] font-semibold', mode === id && 'text-primary')}>{title}</span>
                  <span className="block text-xs text-muted-foreground">{sub}</span>
                </button>
              ))}
            </div>
          </div>
          {mode === 'finish' ? (
            <div className="flex-1 min-h-0 overflow-auto px-6 py-4 space-y-4">
              <div className="space-y-2">
                <p className="text-[13px] font-semibold">1&nbsp; {g('stepStart')}</p>
                <div role="radio" aria-checked={!painted} tabIndex={0} onClick={() => setPaintedChoice(false)} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setPaintedChoice(false) } }} className={startCls(!painted)}>
                  <div className="flex items-start gap-2.5">
                    <span className={radioCls(!painted)} />
                    <div className="space-y-0.5">
                      <p className={cn('text-sm font-semibold', !painted && 'text-primary')}>{g('startKeep')}</p>
                      <p className="text-xs text-muted-foreground">{g('startKeepHint')}</p>
                    </div>
                  </div>
                </div>
                <div role="radio" aria-checked={painted} tabIndex={0} onClick={() => setPaintedChoice(true)} onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setPaintedChoice(true) } }} className={startCls(painted)}>
                  <div className="flex items-start gap-2.5">
                    <span className={radioCls(painted)} />
                    <div className="space-y-0.5">
                      <p className={cn('text-sm font-semibold', painted && 'text-primary')}>{t('mapGrid.generateOnMap.painted.label')}</p>
                      <p className="text-xs text-muted-foreground">{g('startSetupHint')}</p>
                    </div>
                  </div>
                  {painted && (
                    <div className="mt-2.5 space-y-2.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-semibold text-muted-foreground">{g('found')}</span>
                        <span className="rounded-full bg-card px-2 py-0.5 text-primary">{g('foundCities', { count: cityCount })}</span>
                        {pictureBehind && <span className="rounded-full bg-card px-2 py-0.5 text-primary">{g('chipPicture')}</span>}
                        {markedTiles > 0 && <span className="rounded-full bg-card px-2 py-0.5 text-primary">{g('foundMarked', { count: markedTiles })}</span>}
                      </div>
                      <div className="space-y-2 rounded-lg border border-border bg-card px-3 py-2.5">
                        {(['Zones', 'Heroes', 'Portals', 'Regions'] as const).map((k) => (
                          <div key={k} className="flex items-start gap-2.5">
                            <span className="mt-0.5 flex size-[18px] shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white"><Check className="size-3" /></span>
                            <div>
                              <p className="text-[13px] font-semibold">{g(`does${k}`)}</p>
                              <p className="text-xs text-muted-foreground">{g(`does${k}Hint`)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                      {definedAreaCount > 0 && (
                        <label className="flex items-center gap-2 text-xs">
                          <Checkbox checked={replaceAreas} onCheckedChange={(v) => setReplaceAreas(v === true)} />
                          {t('mapGrid.generateOnMap.painted.replaceAreas')}
                        </label>
                      )}
                      <p className="rounded-md bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-700 dark:text-amber-300">{g('stopsNote')}</p>
                    </div>
                  )}
                </div>
              </div>
              <div className={cn('space-y-2 rounded-lg border-2 bg-card px-3.5 py-3', planned ? 'border-primary' : 'border-border')}>
                <div className="flex items-center gap-2">
                  <Checkbox checked={planned !== null} disabled={!planned || busy} onCheckedChange={(v) => { if (v !== true) choosePlan(null) }} />
                  <span className="flex-1 text-sm font-semibold">{g('aiTitle')}</span>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{g('optional')}</span>
                </div>
                <p className="text-xs text-muted-foreground">{g('aiHint')}</p>
                <MapPlanPanel disabled={busy} onMap={{ pictureUrl: backgroundUrl }} onUse={choosePlan} />
                {planned && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-muted-foreground">{t('mapGrid.generateOnMap.planSet', { title: planned.name })}</span>
                      <Button type="button" size="sm" variant="ghost" className="h-6" onClick={() => choosePlan(null)}>{t('mapGrid.generateOnMap.planClear')}</Button>
                    </div>
                    <p className="text-[11px] text-muted-foreground">{g('planHint')}</p>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <p className="text-[13px] font-semibold">2&nbsp; {g('stepLevel')}</p>
                {levelRow}
              </div>
              <div className="space-y-1 rounded-lg bg-secondary/60 px-3.5 py-3">
                <p className="text-xs font-semibold">{g('summaryTitle')}</p>
                <p className="text-xs text-muted-foreground">{painted ? g('summarySetup') : ''}{g('summaryBody')}</p>
              </div>
              {status}
            </div>
          ) : (
            <>
              <div className="flex shrink-0 flex-wrap items-end gap-3 border-b border-border bg-muted/30 px-6 py-2.5">
                {levelRow}
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">{g('presets')}</span>
                  <button type="button" aria-pressed={layoutOnly} className={presetCls(layoutOnly)} onClick={() => { setLayout(true); setObjects(false) }}>{g('presetLayout')}</button>
                  <button type="button" aria-pressed={objectsOnly} className={presetCls(objectsOnly)} onClick={() => { setLayout(false); setObjects(true) }}>{g('presetObjects')}</button>
                  <button type="button" aria-pressed={everythingOn} className={presetCls(everythingOn)} onClick={() => { setLayout(!everythingOn); setObjects(!everythingOn) }}>{g(everythingOn ? 'presetNone' : 'presetAll')}</button>
                </div>
              </div>
              <div className="flex flex-1 min-h-0">
                <div tabIndex={0} onKeyDown={onRailKeyDown} className="w-[270px] shrink-0 overflow-auto border-r border-border bg-muted/20 py-1 outline-none focus-visible:ring-1 focus-visible:ring-ring">
                  {groups.map((grp) => {
                    const list = features.filter((f) => f.group === grp.id)
                    return (
                      <div key={grp.id}>
                        <div className="flex items-center justify-between px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                          <span>{grp.title}</span>
                          <span className="font-medium normal-case tracking-normal">{g('groupCount', { on: list.filter((f) => f.on).length, total: list.length })}</span>
                        </div>
                        {list.map((f) => (
                          <div key={f.id} onClick={() => setSelected(f.id)} className={cn('flex cursor-pointer items-center gap-2.5 border-l-[3px] px-4 py-1.5', f.id === current.id ? 'border-primary bg-secondary' : 'border-transparent hover:bg-secondary/50')}>
                            <span onClick={(e) => e.stopPropagation()} className="flex"><Switch checked={f.on} onCheckedChange={f.setOn} /></span>
                            <span className={cn('flex-1 truncate text-sm', f.on ? 'font-medium' : 'text-muted-foreground')}>{f.title}</span>
                            {!fromPlan(f.id) && changed(f.id) && <span className="size-1.5 rounded-full bg-primary" title={g('changedFromDefault')} />}
                            {fromPlan(f.id) && <span className="rounded bg-primary/15 px-1 text-[10px] font-semibold text-primary" title={g('planSetBy')}>{g('planBadge')}</span>}
                            <span className={cn('text-xs tabular-nums', f.on ? 'text-primary' : 'text-muted-foreground')}>{f.summary}</span>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                  <p className="px-4 py-2 text-[11px] text-muted-foreground">{g('keysHint')}</p>
                </div>
                <div className="flex-1 min-w-0 overflow-auto px-7 py-5 space-y-4">
                  {status}
                  {!current.on && (
                    <div className="flex items-center justify-between gap-3 rounded-md bg-primary/10 px-3 py-2 text-xs">
                      <span>{g('offBar', { name: current.title })}</span>
                      <Button type="button" size="sm" className="h-6" onClick={() => current.setOn(true)}>{g('turnOn')}</Button>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold">{current.title}</h3>
                      {fromPlan(current.id) && <p className="text-[11px] text-primary">{g('planSetBy')}</p>}
                    </div>
                    <Switch checked={current.on} onCheckedChange={current.setOn} />
                  </div>
                  <div className={cn('space-y-3', !current.on && 'opacity-60')} onPointerDownCapture={() => { if (!current.on) current.setOn(true) }}>{current.body}</div>
                </div>
              </div>
            </>
          )}
          <div className="px-6 py-3 border-t border-border flex items-center gap-3 shrink-0">
            <div className="flex-1 min-w-0 space-y-1">
              {progress ? <ProgressStatus value={progress.pct} label={progress.label} /> : mode === 'custom' && (
                <>
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="mr-1 text-xs font-semibold text-muted-foreground">{g('willAdd')}</span>
                    {features.filter((f) => f.on).map((f) => <span key={f.id} className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[11px] text-primary">{f.title}</span>)}
                  </div>
                  <p className="text-[11px] text-muted-foreground">{g('keepsExisting')}</p>
                </>
              )}
            </div>
            {mode === 'custom' && <Button size="sm" variant="ghost" disabled={busy} onClick={resetAll}>{g('resetDefaults')}</Button>}
            {busy && <Button size="sm" variant="destructive" onClick={() => abortRef.current?.abort()}>{t('mapGrid.generateOnMap.cancel')}</Button>}
            <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>{t('ui.close')}</Button>
            {mode === 'finish' ? (
              <Button size="sm" disabled={busy || !catalog} onClick={() => handleGenerate(true)}>{busy ? t('mapGrid.generateOnMap.generating') : t('mapGrid.generateOnMap.finish')}</Button>
            ) : (
              <Button size="sm" disabled={busy || nothingChosen || !catalog} onClick={() => handleGenerate()}>
                {busy ? t('mapGrid.generateOnMap.generating') : `${t('mapGrid.generateOnMap.generate')} (${features.filter((f) => f.on).length})`}
              </Button>
            )}
          </div>
        </DraggableDialogContent>
      </Dialog>
      <InteractableSelectorDialog open={pickerOpen} onOpenChange={setPickerOpen} disabledSids={disabledSids} onChange={setDisabledSids} />
    </>
  )
}
