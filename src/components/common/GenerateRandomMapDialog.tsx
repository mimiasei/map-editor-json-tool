// ─── Generate Random Map (issue #210, Milestone 3) ──────────────────────────
// Tauri-only, same reasoning as NewMapDialog: needs real filesystem read
// access to the bundled template.map resource (plus a loaded GameCatalog —
// see generate-map-file.ts). Terrain is zone-driven (each zone gets its own
// biome, see zone-population.ts) so there's no single map-wide biome to
// pick. Advanced mode has three pages (Map setup, Terrain & biomes, World & routes) picked in a left nav (issue #232). The settings map straight
// onto template.ts's own RandomMapTemplate format, with Save/Load Template
// buttons (footer) reusing native-fs.ts's generic JSON open/save (works in
// both builds, even though generation itself is Tauri-only) — deliberately
// scoped down from VCMI's own per-zone template authoring (no zone-graph
// topology editor exists yet; see issue #210's Milestone 4/5 notes).
//
// Two real user-requested additions (issue #210): "Terrain only" (Generate produces just the tile arrays: no spawners, no roads, no objects, for a
// map maker who wants the random fractal terrain shape but places everything else themselves), and a live preview. The preview (Advanced mode, on
// every page) draws the terrain for the current seed and settings and redraws when they change; it is the same implementation as the real terrain
// step (generate-terrain.ts), so the same seed gives the same terrain. Nothing is locked while it runs.

import { biomeName } from '@/lib/map-grid/terrain-names'
import { randomMapName } from '@/lib/random-map-name'
import { BIOME_FACTION } from '@/lib/map-grid/squad-pool'
import { factionDisplayName, factionLabel } from '@/lib/factions'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isBiomeId } from '@/lib/map-grid/terrain-colors'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowRight02, Check, ChevronDown, ChevronRight, Dices, FilterReset, FolderOpen, LayoutGrid, Map as MapIcon, Save } from '@/components/ui/icons'
import FieldInfo from '@/components/common/FieldInfo'
import { loadRmgDialogSettings, saveRmgDialogSettings } from '@/lib/rmg/dialog-persist'
import { neutralZoneRange, availableArchetypes, type LayoutArchetype } from '@/lib/rmg/zone-archetypes'
import { MAX_CITIES_PER_ZONE } from '@/lib/rmg/rmg-tuning'
import MapSizeSelects from '@/components/common/MapSizeSelects'
import MapPlanPanel, { type PlannedTemplate } from '@/components/common/MapPlanPanel'
import { dressPlannedMap, type PlanDressResult } from '@/lib/rmg/plan-dress'
import { registerPlanResult } from '@/lib/rmg/plan-story'
import { planGuardScale } from '@/lib/rmg/zone-plan'
import { settingsToOverrides } from '@/lib/rmg/plan-settings'
import { useScenarioStore } from '@/store/useScenarioStore'
import { closestMapSize, DEFAULT_MAP_SIZE, MAP_SIZE_PRESETS, normalizeSizeKey, parseSizeKey, presetKey } from '@/lib/map-size'
import { generateRandomMapFile, previewTerrain } from '@/lib/rmg/generate-map-file'
import { paintTerrainCanvas } from '@/lib/map-grid/terrain-canvas'
import { buildElevationTintMap } from '@/lib/map-grid/elevation-shading'
import { summarizeGameTemplate } from '@/lib/rmg/template-summary'
import { ALL_TEMPLATE_BIOMES, DEFAULT_TEMPLATE_OVERRIDES, RMG_TEMPLATE_VERSION, parseRandomMapTemplate, stringifyRandomMapTemplate, type RandomMapTemplate } from '@/lib/rmg/template'
import { RmgCard, RmgLinkRow, RmgSliderField, RmgSwitchRow } from '@/components/common/rmg-ui'
import { cn } from '@/lib/utils'
import WinConditionsPanel from '@/components/common/WinConditionsPanel'
import { BIOME_BASE_COLORS, type BiomeId } from '@/lib/map-grid/terrain-colors'
import SelectGameTemplateDialog from '@/components/common/SelectGameTemplateDialog'
import InteractableSelectorDialog from '@/components/common/InteractableSelectorDialog'
import SpellBanDialog from '@/components/common/SpellBanDialog'
import ArtifactBanDialog from '@/components/common/ArtifactBanDialog'
import { ProgressStatus } from '@/components/common/ProgressStatus'
import { createSeededRng } from '@/lib/rmg/seeded-rng'
import { loadClassicTuning } from '@/lib/rmg/load-tuning'
import { useCatalogStore } from '@/store/useCatalogStore'
import PlayerBalancePanel from '@/components/common/PlayerBalancePanel'
import TimingsPanel from '@/components/common/TimingsPanel'
import { formatDuration, type GenerationTimings } from '@/lib/rmg/stage-timer'
import type { PlayerBalance } from '@/lib/map-grid/player-balance'
import {
    COMPLEXITY_LEVELS,
    DEFAULT_CLASSIC_SETTINGS,
    DEFAULT_MAX_HEROES,
    DIFFICULTY_LEVELS,
    RICHNESS_LEVELS,
    QUALITY_LEVELS,
    WATER_LEVELS,
    buildClassicOptions,
    type ClassicSettings
} from '@/lib/rmg/classic-presets'
import { openFile, saveFile } from '@/lib/native-fs'
import { logError, logInfo, logWarn } from '@/lib/logger'
import { describeUnreachablePlacement, describeIsolatedPlayerStart } from '@/lib/map-grid/reachability-validation'
import { useTranslation } from 'react-i18next'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerated: (result: { name: string; warnings: string[] }) => void
}

const DEFAULT_SIZE_KEY = presetKey(DEFAULT_MAP_SIZE)
const PLAYER_COUNT_OPTIONS = [2, 3, 4, 5, 6, 7, 8]
const PREVIEW_DEBOUNCE_MS = 250
// One water colour for the whole preview, picked by the user
const PREVIEW_WATER_COLOR = '#2d90dd'
const RANDOM_LAYOUT = 'random'
/** The three pages of Advanced mode. */
type Category = 'core' | 'terrain' | 'world'
const CATEGORIES: Category[] = ['core', 'terrain', 'world']

function randomSeedValue(): number {
  return Math.floor(Math.random() * 1_000_000_000)
}

function pctLabel(value: number): string {
  return `${Math.round(value * 100)}%`
}

/** Consolidated 0-100 "Water" slider (issue #232) — spans `waterContent`'s
 *  three modes and `waterChance`'s amount within whichever mode is active
 *  in one control: 0 = 'none', 1-50 = 'normal' with waterChance 0-1, 51-100
 *  = 'islands' with waterChance 0-1. Kept as pure mapping functions (no new
 *  state) so Save/Load Template and the real generator options keep using
 *  waterContent/waterChance completely unchanged underneath. */
function waterSliderValue(waterContent: 'none' | 'normal' | 'islands', waterChance: number): number {
  if (waterContent === 'none') return 0
  if (waterContent === 'normal') return Math.round(waterChance * 50)
  return Math.round(50 + waterChance * 50)
}
function waterSliderLabel(v: number): string {
  if (v <= 0) return 'None'
  if (v <= 50) return `Water ${Math.round((v / 50) * 100)}%`
  return `Islands ${Math.round(((v - 50) / 50) * 100)}%`
}

/** Consolidated "Elevation variation" slider — drives `hillChance` and
 *  `valleyChance` equally (same pure-mapping approach as the water slider
 *  above). Displays the average of the two so loading an old template with
 *  different hill/valley values still shows something sensible. */
function elevationSliderValue(hillChance: number, valleyChance: number): number {
  return Math.round(((hillChance + valleyChance) / 2) * 100)
}

/** A small icon-only reroll button for the seed. */
function RerollButton({ onClick, disabled, title }: { onClick: () => void; disabled?: boolean; title: string }) {
  return (
    <Button type="button" variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={onClick} disabled={disabled} title={title}>
      <Dices className="h-3.5 w-3.5" />
    </Button>
  )
}

export default function GenerateRandomMapDialog({ open, onOpenChange, onGenerated }: Props) {
  // Classic (3 word selectors) vs Advanced (the category nav + sliders) —
  // either-or, never mixed (issue #250).
  // Last used settings (localStorage), restored on open and saved again below.
  const { t } = useTranslation()
  const [saved] = useState(loadRmgDialogSettings)
  const [mode, setMode] = useState<'classic' | 'advanced'>(saved.mode ?? 'classic')
  const [classic, setClassic] = useState<ClassicSettings>(saved.classic ?? DEFAULT_CLASSIC_SETTINGS)
  const [mapName, setMapName] = useState(saved.mapName ?? randomMapName())
  const [sizeKey, setSizeKey] = useState(normalizeSizeKey(saved.sizeKey ?? DEFAULT_SIZE_KEY))
  const [playerCount, setPlayerCount] = useState(saved.playerCount ?? 2)
  // Total neutral cities: off = the default (tuning file or 1), on = `cityTotal`.
  const [limitCities, setLimitCities] = useState(saved.limitCities ?? false)
  // Max heroes per player (Block 2 settings.heroCountMax), shared by Classic and Advanced.
  const [maxHeroes, setMaxHeroes] = useState(saved.maxHeroes ?? DEFAULT_MAX_HEROES)
  const [cityTotal, setCityTotal] = useState(saved.cityTotal ?? 1)
  const neutralZones = neutralZoneRange(playerCount)
  const maxCities = MAX_CITIES_PER_ZONE * neutralZones.max
  const cityTotalShown = Math.min(cityTotal, maxCities)
  const [waterContent, setWaterContent] = useState<'none' | 'normal' | 'islands'>(saved.waterContent ?? DEFAULT_TEMPLATE_OVERRIDES.waterContent)
  const [waterChance, setWaterChance] = useState(saved.waterChance ?? DEFAULT_TEMPLATE_OVERRIDES.waterChance)
  // No longer a user-editable toggle (issue #232 — a player's own start
  // being an island is now always on whenever water content is 'islands';
  // previously an off-by-default switch most people never turned on).
  // Still a real field in RandomMapTemplate/GenerateRandomMapOptions, so
  // every read below just derives it from waterContent instead of storing
  // separate state that could drift out of sync.
  const islandsIncludePlayerZones = waterContent === 'islands'
  const [islandLandRatio, setIslandLandRatio] = useState(saved.islandLandRatio ?? DEFAULT_TEMPLATE_OVERRIDES.islandLandRatio)
  const [hillChance, setHillChance] = useState(saved.hillChance ?? DEFAULT_TEMPLATE_OVERRIDES.hillChance)
  const [valleyChance, setValleyChance] = useState(saved.valleyChance ?? DEFAULT_TEMPLATE_OVERRIDES.valleyChance)
  const [obstacleDensity, setObstacleDensity] = useState(saved.obstacleDensity ?? DEFAULT_TEMPLATE_OVERRIDES.obstacleDensity)
  const [interactableDensity, setInteractableDensity] = useState(saved.interactableDensity ?? DEFAULT_TEMPLATE_OVERRIDES.interactableDensity)
  const [mountainDensity, setMountainDensity] = useState(saved.mountainDensity ?? DEFAULT_TEMPLATE_OVERRIDES.mountainDensity)
  const [treasureDensity, setTreasureDensity] = useState(saved.treasureDensity ?? DEFAULT_TEMPLATE_OVERRIDES.treasureDensity)
  const [objectVariety, setObjectVariety] = useState(saved.objectVariety ?? DEFAULT_TEMPLATE_OVERRIDES.objectVariety)
  const [usePortals, setUsePortals] = useState(saved.usePortals ?? DEFAULT_TEMPLATE_OVERRIDES.usePortals)
  const [zoneJaggedness, setZoneJaggedness] = useState(saved.zoneJaggedness ?? DEFAULT_TEMPLATE_OVERRIDES.zoneJaggedness)
  const [zoneSpread, setZoneSpread] = useState(saved.zoneSpread ?? DEFAULT_TEMPLATE_OVERRIDES.zoneSpread)
  const [boundaryGuardStrength, setBoundaryGuardStrength] = useState(saved.boundaryGuardStrength ?? DEFAULT_TEMPLATE_OVERRIDES.boundaryGuardStrength)
  const [squadDensity, setSquadDensity] = useState(saved.squadDensity ?? DEFAULT_TEMPLATE_OVERRIDES.squadDensity)
  const [roadWindingAmplitude, setRoadWindingAmplitude] = useState(saved.roadWindingAmplitude ?? DEFAULT_TEMPLATE_OVERRIDES.roadWindingAmplitude)
  const [roadWindingWavelength, setRoadWindingWavelength] = useState(saved.roadWindingWavelength ?? DEFAULT_TEMPLATE_OVERRIDES.roadWindingWavelength)
  const [organicTerrainBlending, setOrganicTerrainBlending] = useState(saved.organicTerrainBlending ?? DEFAULT_TEMPLATE_OVERRIDES.organicTerrainBlending)
  const [decorationRoadDecayStrength, setDecorationRoadDecayStrength] = useState(saved.decorationRoadDecayStrength ?? DEFAULT_TEMPLATE_OVERRIDES.decorationRoadDecayStrength)
  const [decorationCoOccurrenceStrength, setDecorationCoOccurrenceStrength] = useState(saved.decorationCoOccurrenceStrength ?? DEFAULT_TEMPLATE_OVERRIDES.decorationCoOccurrenceStrength)
  const [decorationElevationDecayStrength, setDecorationElevationDecayStrength] = useState(saved.decorationElevationDecayStrength ?? DEFAULT_TEMPLATE_OVERRIDES.decorationElevationDecayStrength)
  const [mineGoldBiomeBiasStrength, setMineGoldBiomeBiasStrength] = useState(saved.mineGoldBiomeBiasStrength ?? DEFAULT_TEMPLATE_OVERRIDES.mineGoldBiomeBiasStrength)
  // Real interactable sids excluded from the RMG's own picks (issue #238) —
  // a Set locally (cheap membership checks for the picker dialog), always
  // converted to/from DEFAULT_TEMPLATE_OVERRIDES.disabledInteractableSids'
  // own string[] shape at the template/generation boundary.
  const [disabledInteractableSids, setDisabledInteractableSids] = useState<Set<string>>(() => new Set(saved.disabledInteractableSids ?? DEFAULT_TEMPLATE_OVERRIDES.disabledInteractableSids))
  const [interactablePickerOpen, setInteractablePickerOpen] = useState(false)
  // Spell sids banned on the generated map (added to the tuning file's spells.banned).
  const [bannedSpellSids, setBannedSpellSids] = useState<Set<string>>(() => new Set(saved.bannedSpellSids))
  const [spellPickerOpen, setSpellPickerOpen] = useState(false)
  // Artifact sids banned on the generated map (banInfoData.bannedItems).
  const [bannedArtifactSids, setBannedArtifactSids] = useState<Set<string>>(() => new Set(saved.bannedArtifactSids))
  const [artifactPickerOpen, setArtifactPickerOpen] = useState(false)
  // Faction sids that get no start town and no neutral town (the terrain still follows the biome toggles).
  const factionCatalog = useCatalogStore((s) => s.catalog)
  const [bannedFactions, setBannedFactions] = useState<Set<string>>(() => new Set(saved.bannedFactions))
  // Which of the 7 real biomes generation may use at all — a real user
  // request ("how many terrain types the RMG will use"). All on by
  // default; at least one must always stay checked (see the checkbox's
  // own onCheckedChange below).
  const [enabledBiomes, setEnabledBiomes] = useState<Record<BiomeId, boolean>>(
    () => Object.fromEntries(ALL_TEMPLATE_BIOMES.map((b) => [b, saved.enabledBiomes?.[b] ?? true])) as Record<BiomeId, boolean>,
  )
  // Real game RMG template (issue #210, Stage 1) — when set, its own zone/
  // connection topology (and playerCount, derived from its own Spawn zones)
  // replaces this dialog's own Size-independent player-count selector and
  // this generator's fixed ring entirely. Deliberately session-only, not
  // part of RandomMapTemplate/Save-Load (a separate, orthogonal choice from this generator's own
  // slider-driven template format).
  const [gameTemplate, setGameTemplate] = useState<{ fileName: string; name: string; json: string } | null>(null)
  /** The zone plan behind an "ai-plan.rmg.json" template: its names and goal go onto the map after generation. */
  const [planned, setPlanned] = useState<PlannedTemplate | null>(null)
  // What the picked template decides, shown in the controls it overrides (greyed out): see template-summary.ts.
  const templateSummary = useMemo(() => (gameTemplate ? summarizeGameTemplate(gameTemplate.json) : null), [gameTemplate])
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const [seedText, setSeedText] = useState('')
  const [activeCategory, setActiveCategory] = useState<Category>('core')
  const [generating, setGenerating] = useState(false)
  // Result step (issue #255): the dialog stays open after generating so the
  // balance report can be read and the map re-rolled before committing.
  const [generated, setGenerated] = useState<{ name: string; warnings: string[]; balance: PlayerBalance | null; timings: GenerationTimings } | null>(null)
  const [genProgress, setGenProgress] = useState<{ pct: number; label: string } | null>(null)

  const [terrainOnly, setTerrainOnly] = useState(false)
  const [previewActive, setPreviewActive] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  // The drawn tiles, kept so the hover tooltip can name the biome under the pointer without redrawing.
  const previewTilesRef = useRef<{ tiles: number[]; water: number[] } | null>(null)
  const [hoverTile, setHoverTile] = useState<{ label: string; left: number; top: number } | null>(null)

  const enabledBiomesList = ALL_TEMPLATE_BIOMES.filter((b) => enabledBiomes[b])

  // Persist the last used settings whenever any of them changes.
  useEffect(() => {
    saveRmgDialogSettings({
      mode, classic, mapName, sizeKey, limitCities, usePortals, waterContent, boundaryGuardStrength, playerCount, cityTotal, maxHeroes, waterChance, islandLandRatio, hillChance, valleyChance, obstacleDensity, interactableDensity, mountainDensity, treasureDensity, objectVariety, zoneJaggedness, zoneSpread, squadDensity, roadWindingAmplitude, roadWindingWavelength, organicTerrainBlending, decorationRoadDecayStrength, decorationCoOccurrenceStrength, decorationElevationDecayStrength, mineGoldBiomeBiasStrength,
      enabledBiomes,
      disabledInteractableSids: [...disabledInteractableSids], bannedSpellSids: [...bannedSpellSids], bannedArtifactSids: [...bannedArtifactSids], bannedFactions: [...bannedFactions],
    })
  }, [mode, classic, mapName, sizeKey, limitCities, usePortals, waterContent, boundaryGuardStrength, playerCount, cityTotal, maxHeroes, waterChance, islandLandRatio, hillChance, valleyChance, obstacleDensity, interactableDensity, mountainDensity, treasureDensity, objectVariety, zoneJaggedness, zoneSpread, squadDensity, roadWindingAmplitude, roadWindingWavelength, organicTerrainBlending, decorationRoadDecayStrength, decorationCoOccurrenceStrength, decorationElevationDecayStrength, mineGoldBiomeBiasStrength, enabledBiomes, disabledInteractableSids, bannedSpellSids, bannedArtifactSids, bannedFactions])
  const selectedSize = parseSizeKey(sizeKey) ?? DEFAULT_MAP_SIZE
const availableLayouts = availableArchetypes(selectedSize.sizeX, selectedSize.sizeZ, playerCount)
  const classicMode = mode === 'classic'
  // A mirrored map needs an even player count and map width, and the built-in zone layout (no game template).
  const mirrorPossible = classicMode && !gameTemplate && playerCount % 2 === 0 && selectedSize.sizeX % 2 === 0
  const mirroredMap = mirrorPossible && !!classic.mirrored

  const handlePreviewHover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const data = previewTilesRef.current
    const rect = e.currentTarget.getBoundingClientRect()
    const { sizeX, sizeZ } = selectedSize
    const px = Math.floor(((e.clientX - rect.left) / rect.width) * sizeX)
    const py = Math.floor(((e.clientY - rect.top) / rect.height) * sizeZ)
    if (!data || px < 0 || py < 0 || px >= sizeX || py >= sizeZ) { setHoverTile(null); return }
    // The canvas is drawn with the map's z axis flipped (row 0 is the top).
    const node = (sizeZ - 1 - py) * sizeX + px
    const tileId = data.tiles[node]
    // The preview paints every water type in one colour, so it is named just Water here.
    const label = data.water[node] ? t('shared.water') : tileId !== undefined && isBiomeId(tileId) ? biomeName(tileId) : t('mapGrid.tileInfo.unknown')
    setHoverTile({ label, left: e.clientX - rect.left, top: e.clientY - rect.top })
  }

  const drawTerrainCanvas = (tilesMap: number[], waterMap: number[], levelsMap?: number[]) => {
    previewTilesRef.current = { tiles: tilesMap, water: waterMap }
    const canvas = canvasRef.current
    if (!canvas) return
    const sizeX = selectedSize.sizeX
    const sizeZ = selectedSize.sizeZ
    canvas.width = sizeX
    canvas.height = sizeZ
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    // Full-strength biome colors (blendAmount 1) — the shared default
    // (DEFAULT_TERRAIN_BLEND, 0.16) is tuned for Map Grid's own overview
    // canvas, where a pale backdrop keeps icons/overlays legible on top;
    // this preview has nothing else drawn over it, so a pale fill just
    // reads as washed-out/transparent-looking rather than helping anything.
    paintTerrainCanvas(ctx, sizeX, sizeZ, tilesMap, waterMap, 1)
    // One colour for every water type: a water type follows the biome of the land around it (green, teal, violet), so the sea would change colour with the islands.
    ctx.fillStyle = PREVIEW_WATER_COLOR
    for (let node = 0; node < waterMap.length; node++) {
      if (waterMap[node]) ctx.fillRect(node % sizeX, sizeZ - 1 - Math.floor(node / sizeX), 1, 1)
    }
    // Elevation tint (same darker/lighter overlay Map Grid itself uses,
    // elevation-shading.ts) — a real user request: hills/valleys previously
    // had no visual representation at all in this canvas.
    if (levelsMap) {
      for (const [node, tint] of buildElevationTintMap(levelsMap)) {
        // Water keeps its exact colour: its level sits below the land, so the tint would darken the whole sea.
        if (waterMap[node]) continue
        const x = node % sizeX
        const z = Math.floor(node / sizeX)
        ctx.fillStyle = tint === 'lighter' ? 'rgba(255, 255, 255, 0.35)' : 'rgba(0, 0, 0, 0.3)'
        ctx.fillRect(x, sizeZ - 1 - z, 1, 1)
      }
    }
  }

  // Live preview of the terrain, debounced on every field that shapes it. 
  useEffect(() => {
    if (!previewActive) return
    const timer = setTimeout(() => {
      void (async () => {
        setPreviewBusy(true)
        setPreviewError(null)
        try {
          const seed = seedText.trim() && Number.isFinite(Number(seedText)) ? Number(seedText) : undefined
          if (seed === undefined) return // handleTogglePreview always fills a seed in before switching the preview on
          const result = await previewTerrain({
            sizeX: selectedSize.sizeX, sizeZ: selectedSize.sizeZ, playerCount,
            waterContent, waterChance, islandsIncludePlayerZones, islandLandRatio, hillChance, valleyChance, zoneJaggedness, zoneSpread,
            mirrored: mirroredMap, layoutArchetype: !gameTemplate && classic.layout && availableLayouts.includes(classic.layout) ? classic.layout : undefined,
            enabledBiomes: enabledBiomesList, gameTemplateJson: gameTemplate?.json, organicTerrainBlending,
            rng: createSeededRng(seed), includeSpawners: true, playerSpawnerSid: 'city-spawner', computeWater: true, computeElevation: true,
          })
          if (!result) return // not Tauri
          const b2 = JSON.parse(new TextDecoder().decode(result.container.chunks[1])) as { tilesMap: number[]; waterMap: number[]; levelsMap?: number[] }
          drawTerrainCanvas(b2.tilesMap, b2.waterMap, b2.levelsMap)
        } catch (e) {
          setPreviewError(e instanceof Error ? e.message : String(e))
        } finally {
          setPreviewBusy(false)
        }
      })()
    }, PREVIEW_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewActive, sizeKey, playerCount, waterContent, waterChance, islandsIncludePlayerZones, islandLandRatio, hillChance, valleyChance, zoneJaggedness, zoneSpread, mirroredMap, classic.layout, enabledBiomesList.join(','), gameTemplate?.json, seedText, organicTerrainBlending])

  const handleTogglePreview = (checked: boolean) => {
    if (checked) {
      // A live preview only reproduces exactly what it showed if the final Generate call reuses the SAME seed: auto-fill one now (visibly, still editable).
      if (!seedText.trim()) setSeedText(String(randomSeedValue()))
      setPreviewError(null)
      setPreviewActive(true)
    } else {
      setPreviewActive(false)
    }
  }

  const handleGenerate = async (freshSeed = false) => {
    setGenerating(true)
    setGenProgress({ pct: 0, label: t('common.generateRandomMapDialog.starting') })
    try {
      // Regenerate (issue #255) always rolls a new random map, even if a seed
      // was typed — re-running the same seed would just give the same map.
      const seed = freshSeed ? undefined : seedText.trim() ? Number(seedText) : undefined
      const rng = seed !== undefined && Number.isFinite(seed) ? createSeededRng(seed) : Math.random
      // Classic mode reads the RMG tuning file on every generation (rmg-tuning.ts).
      const opts = classicMode
        ? buildClassicOptions(classic, rng, await loadClassicTuning(useCatalogStore.getState().catalog))
        : { waterContent, waterChance, islandsIncludePlayerZones, islandLandRatio, hillChance, valleyChance, obstacleDensity, interactableDensity, mountainDensity, treasureDensity, objectVariety, usePortals, zoneJaggedness, zoneSpread, boundaryGuardStrength, squadDensity, roadWindingAmplitude, roadWindingWavelength, organicTerrainBlending, decorationRoadDecayStrength, decorationCoOccurrenceStrength, decorationElevationDecayStrength, mineGoldBiomeBiasStrength, disabledInteractableSids: [...disabledInteractableSids], enabledBiomes: enabledBiomesList, randomCityCount: DEFAULT_TEMPLATE_OVERRIDES.randomCityCount, richness: undefined, difficulty: undefined, tuning: undefined }
      const thePlan = planned && gameTemplate?.fileName === 'ai-plan.rmg.json' ? planned : null
      let dressInfo: PlanDressResult | null = null
      // What the description asked of the generator (few trees, no creature banks, ...) replaces the dialog's own values for those settings only.
      const planOver = thePlan ? settingsToOverrides(thePlan.plan.settings, useCatalogStore.getState().catalog, opts.disabledInteractableSids ?? []) : {}
      const result = await generateRandomMapFile({
        mapName,
        dress: thePlan
          ? (container, zoneIdByNode) => {
              const dressed = dressPlannedMap(container, thePlan.plan, zoneIdByNode, { mapName, catalog: useCatalogStore.getState().catalog, existingHeroSids: Object.keys(useScenarioStore.getState().customHeroes), existingArtifactIds: Object.keys(useScenarioStore.getState().customArtifacts), holdDays: thePlan.holdDays })
              dressInfo = dressed
              logInfo(`Planned map: ${dressed.named} towns named after their zones, ${dressed.customHeroes.length} heroes renamed, goal: ${dressed.goal?.kind ?? 'none'}`)
              for (const n of dressed.notes) logWarn(n)
              return dressed.container
            }
          : undefined,
        onProgress: (label, pct) => setGenProgress({ label, pct }),
        sizeX: selectedSize.sizeX,
        sizeZ: selectedSize.sizeZ,
        playerCount,
        playerSpawnerSid: 'city-spawner',
        waterContent: opts.waterContent,
        waterChance: opts.waterChance,
        islandsIncludePlayerZones: opts.islandsIncludePlayerZones,
        islandLandRatio: opts.islandLandRatio,
        hillChance: opts.hillChance,
        valleyChance: opts.valleyChance,
        obstacleDensity: opts.obstacleDensity,
        obstacleScale: planOver.obstacleScale,
        sceneryKeep: planOver.sceneryKeep,
        guardScale: thePlan ? planGuardScale(thePlan.plan) : undefined,
        interactableDensity: planOver.interactableDensity ?? opts.interactableDensity,
        mountainDensity: opts.mountainDensity,
        treasureDensity: planOver.treasureDensity ?? opts.treasureDensity,
        objectVariety: opts.objectVariety,
        usePortals: opts.usePortals,
        zoneJaggedness: opts.zoneJaggedness,
        zoneSpread: opts.zoneSpread,
        layoutArchetype: !gameTemplate && classic.layout && availableLayouts.includes(classic.layout) ? classic.layout : undefined,
        winConditions: classicMode && !gameTemplate ? classic.winConditions : undefined,
        winOptions: classicMode && !gameTemplate ? classic.winOptions : undefined,
        randomPlayerFaction: classicMode ? classic.randomPlayerFaction : undefined,
        mirrored: mirroredMap,
        quality: classic.quality,
        boundaryGuardStrength: opts.boundaryGuardStrength,
        squadDensity: planOver.squadDensity ?? opts.squadDensity,
        roadWindingAmplitude: opts.roadWindingAmplitude,
        roadWindingWavelength: opts.roadWindingWavelength,
        organicTerrainBlending: opts.organicTerrainBlending,
        decorationRoadDecayStrength: opts.decorationRoadDecayStrength,
        decorationCoOccurrenceStrength: opts.decorationCoOccurrenceStrength,
        decorationElevationDecayStrength: opts.decorationElevationDecayStrength,
        mineGoldBiomeBiasStrength: opts.mineGoldBiomeBiasStrength,
        disabledInteractableSids: planOver.disabledInteractableSids ?? opts.disabledInteractableSids,
        includePandoraBox: classic.includePandoraBox,
        randomCityCount: limitCities ? cityTotalShown : opts.randomCityCount,
        maxHeroes,
        richness: opts.richness,
        difficulty: opts.difficulty,
        tuning: opts.tuning,
        bannedMagics: [...new Set([...(opts.tuning?.spells?.banned ?? []), ...bannedSpellSids])],
        bannedItems: [...bannedArtifactSids],
        bannedFactions: [...bannedFactions],
        terrainOnly,
        enabledBiomes: opts.enabledBiomes,
        gameTemplateJson: gameTemplate?.json,
        rng,
      })
      if (!result) return // not Tauri — no filesystem access to read the template
      logInfo(`Generated random map: ${result.name}`)
      // Balance score (issue #210, Stage 0) — advisory only, logged rather
      // than a new dialog control for now (see balance-analyzer.ts's own
      // header comment on what this measures/doesn't).
      const { score, findings } = result.balanceReport
      if (score !== null) {
        logInfo(`Balance score: ${score}/100 — ${findings.map((f) => f.message).join(' ')}`)
      }
      // Reachability validation (reachability-validation.ts) — generateRandomMapFile
      // already ran its own portal-aware reachability auto-fix round as part of
      // runPlacementAutoFix, so anything reported here is what that couldn't
      // safely resolve (logged, not blocking — same as the balance score).
      if (result.unreachablePlacements.length > 0) {
        logWarn(`Reachability check: ${result.unreachablePlacements.length} placement(s) still unreachable from any player start after auto-fix`)
        for (const issue of result.unreachablePlacements) logWarn(`  ${describeUnreachablePlacement(issue)}`)
      }
      // Isolated-player-start check — a real, separate gap findUnreachablePlacements
      // above can't catch (see reachability-validation.ts's header comment):
      // two players' zones can each be internally fine yet mutually
      // disconnected. Never auto-fixable, so always just reported.
      if (result.isolatedPlayerStarts.length > 0) {
        logWarn(`Reachability check: ${result.isolatedPlayerStarts.length} player start(s) isolated from every other player`)
        for (const issue of result.isolatedPlayerStarts) logWarn(`  ${describeIsolatedPlayerStart(issue)}`)
      }
      const storyWarnings: string[] = []
      // The map is loaded now, so its project is the open one: the names' texts and the renamed heroes go into it.
      const dressed = dressInfo as PlanDressResult | null
      if (thePlan) {
        const registered = await registerPlanResult({ dressed, plan: thePlan.plan, description: thePlan.description, withStory: thePlan.withStory, textLang: thePlan.textLang, mapName, seed: Math.floor(rng() * 1e9) })
        for (const line of registered.logs) logInfo(line)
        if (registered.storyError) storyWarnings.push(t('common.generateRandomMapDialog.plan.storyFailed', { reason: registered.storyError }))
      }
      setGenerated({ name: result.name, warnings: [...result.warnings, ...storyWarnings], balance: result.playerBalance, timings: result.timings })
      logInfo(`Generation time: ${formatDuration(result.timings.totalMs)} — ${result.timings.stages.map((s) => `${s.label} ${formatDuration(s.ms)}`).join(', ')}`)
    } catch (e) {
      logError(`Failed to generate random map: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setGenerating(false)
      setGenProgress(null)
    }
  }

  const handleSaveTemplate = async () => {
    const template: RandomMapTemplate = {
      version: RMG_TEMPLATE_VERSION,
      sizeX: selectedSize.sizeX,
      sizeZ: selectedSize.sizeZ,
      playerCount,
      playerSpawnerSid: 'city-spawner',
      waterContent,
      waterChance,
      islandsIncludePlayerZones,
      islandLandRatio,
      hillChance,
      valleyChance,
      obstacleDensity,
      interactableDensity,
      mountainDensity,
      treasureDensity,
      objectVariety,
      usePortals,
      zoneJaggedness,
      zoneSpread,
      boundaryGuardStrength,
      squadDensity,
      roadWindingAmplitude,
      roadWindingWavelength,
      organicTerrainBlending,
      decorationRoadDecayStrength,
      decorationCoOccurrenceStrength,
      decorationElevationDecayStrength,
      mineGoldBiomeBiasStrength,
      disabledInteractableSids: [...disabledInteractableSids],
      enabledBiomes: enabledBiomesList,
      randomCityCount: limitCities ? cityTotalShown : DEFAULT_TEMPLATE_OVERRIDES.randomCityCount,
      maxHeroes,
      // No dedicated UI control yet for these (Phase 1's own "start small"
      // scope) — saved/loaded at their template defaults.
      contentCountLimits: DEFAULT_TEMPLATE_OVERRIDES.contentCountLimits,
      stoneRoadChance: DEFAULT_TEMPLATE_OVERRIDES.stoneRoadChance,
      roadPointOfInterestChance: DEFAULT_TEMPLATE_OVERRIDES.roadPointOfInterestChance,
      roadFullConnectivityChance: DEFAULT_TEMPLATE_OVERRIDES.roadFullConnectivityChance,
      seed: seedText.trim() && Number.isFinite(Number(seedText)) ? Number(seedText) : undefined,
    }
    await saveFile(stringifyRandomMapTemplate(template), 'rmg-template.json')
  }

  const handleLoadTemplate = async () => {
    const file = await openFile()
    if (!file) return
    try {
      const template = parseRandomMapTemplate(file.content)
      const matchedPreset = MAP_SIZE_PRESETS.find((p) => p.sizeX === template.sizeX && p.sizeZ === template.sizeZ)
      if (!matchedPreset) {
        logWarn(`RMG template size ${template.sizeX}×${template.sizeZ} isn't one of this dialog's presets — using the closest preset instead`)
      }
      const size = matchedPreset ?? closestMapSize(template.sizeX, template.sizeZ)
      setSizeKey(presetKey(size))
      setMode('advanced') // a loaded template's values live in the Advanced sliders
      setPlayerCount(template.playerCount)
      setLimitCities(template.randomCityCount !== DEFAULT_TEMPLATE_OVERRIDES.randomCityCount)
      setCityTotal(template.randomCityCount)
      setMaxHeroes(template.maxHeroes ?? DEFAULT_MAX_HEROES)
      setWaterContent(template.waterContent)
      setWaterChance(template.waterChance)
      setIslandLandRatio(template.islandLandRatio)
      setHillChance(template.hillChance)
      setValleyChance(template.valleyChance)
      setObstacleDensity(template.obstacleDensity)
      setTreasureDensity(template.treasureDensity)
      setObjectVariety(template.objectVariety)
      setUsePortals(template.usePortals)
      setZoneJaggedness(template.zoneJaggedness)
      setZoneSpread(template.zoneSpread)
      setBoundaryGuardStrength(template.boundaryGuardStrength)
      setSquadDensity(template.squadDensity)
      setRoadWindingAmplitude(template.roadWindingAmplitude)
      setRoadWindingWavelength(template.roadWindingWavelength)
      setOrganicTerrainBlending(template.organicTerrainBlending)
      setDecorationRoadDecayStrength(template.decorationRoadDecayStrength)
      setDecorationCoOccurrenceStrength(template.decorationCoOccurrenceStrength)
      setDecorationElevationDecayStrength(template.decorationElevationDecayStrength)
      setMineGoldBiomeBiasStrength(template.mineGoldBiomeBiasStrength)
      setDisabledInteractableSids(new Set(template.disabledInteractableSids))
      setEnabledBiomes(Object.fromEntries(ALL_TEMPLATE_BIOMES.map((b) => [b, template.enabledBiomes.includes(b)])) as Record<BiomeId, boolean>)
      setSeedText(template.seed !== undefined ? String(template.seed) : '')
      setActiveCategory('terrain')
      logInfo(`Loaded RMG template: ${file.name}`)
    } catch (e) {
      logError(`Failed to load RMG template: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  // Continue walks through the Advanced pages; the last page (or Terrain only, which has nothing after the terrain) generates.
  const nextCategory = CATEGORIES[CATEGORIES.indexOf(activeCategory) + 1]
  const goesOn = !classicMode && !terrainOnly && nextCategory !== undefined
  const footerLabel = generating ? t('common.generateRandomMapDialog.footerGenerating') : goesOn ? t('common.generateRandomMapDialog.footerContinue') : t('common.generateRandomMapDialog.footerGenerate')
  const footerAction = goesOn ? () => setActiveCategory(nextCategory) : () => void handleGenerate()

  const handleResetAll= () => {
      setLimitCities(false)
      setCityTotal(DEFAULT_TEMPLATE_OVERRIDES.randomCityCount)
      setMaxHeroes(DEFAULT_MAX_HEROES)
      setWaterContent(DEFAULT_TEMPLATE_OVERRIDES.waterContent)
      setWaterChance(DEFAULT_TEMPLATE_OVERRIDES.waterChance)
      setIslandLandRatio(DEFAULT_TEMPLATE_OVERRIDES.islandLandRatio)
      setHillChance(DEFAULT_TEMPLATE_OVERRIDES.hillChance)
      setValleyChance(DEFAULT_TEMPLATE_OVERRIDES.valleyChance)
      setObstacleDensity(DEFAULT_TEMPLATE_OVERRIDES.obstacleDensity)
      setInteractableDensity(DEFAULT_TEMPLATE_OVERRIDES.interactableDensity)
      setMountainDensity(DEFAULT_TEMPLATE_OVERRIDES.mountainDensity)
      setTreasureDensity(DEFAULT_TEMPLATE_OVERRIDES.treasureDensity)
      setObjectVariety(DEFAULT_TEMPLATE_OVERRIDES.objectVariety)
      setUsePortals(DEFAULT_TEMPLATE_OVERRIDES.usePortals)
      setZoneJaggedness(DEFAULT_TEMPLATE_OVERRIDES.zoneJaggedness)
      setZoneSpread(DEFAULT_TEMPLATE_OVERRIDES.zoneSpread)
      setBoundaryGuardStrength(DEFAULT_TEMPLATE_OVERRIDES.boundaryGuardStrength)
      setSquadDensity(DEFAULT_TEMPLATE_OVERRIDES.squadDensity)
      setRoadWindingAmplitude(DEFAULT_TEMPLATE_OVERRIDES.roadWindingAmplitude)
      setRoadWindingWavelength(DEFAULT_TEMPLATE_OVERRIDES.roadWindingWavelength)
      setOrganicTerrainBlending(DEFAULT_TEMPLATE_OVERRIDES.organicTerrainBlending)
      setDecorationRoadDecayStrength(DEFAULT_TEMPLATE_OVERRIDES.decorationRoadDecayStrength)
      setDecorationCoOccurrenceStrength(DEFAULT_TEMPLATE_OVERRIDES.decorationCoOccurrenceStrength)
      setDecorationElevationDecayStrength(DEFAULT_TEMPLATE_OVERRIDES.decorationElevationDecayStrength)
      setMineGoldBiomeBiasStrength(DEFAULT_TEMPLATE_OVERRIDES.mineGoldBiomeBiasStrength)
      setDisabledInteractableSids(new Set(DEFAULT_TEMPLATE_OVERRIDES.disabledInteractableSids))
  }

  if (!open) return null

  const T = 'common.generateRandomMapDialog' as const
  const sizeText = `${selectedSize.sizeX} × ${selectedSize.sizeZ}`
  const shownPlayers = templateSummary?.playerCount ?? playerCount
  const shownHeroes = templateSummary?.heroCountMax ?? maxHeroes
  const neutralRange = neutralZones.min === neutralZones.max ? String(neutralZones.min) : `${neutralZones.min}-${neutralZones.max}`

  // The map's setting pieces, placed by the Classic and the Advanced layout below.
  const nameField = (
    <div className="space-y-1.5">
      <Label htmlFor="rmg-map-name" className="text-xs">{t('shared.mapName')}</Label>
      <div className="relative">
        <Input id="rmg-map-name" value={mapName} onChange={(e) => setMapName(e.target.value)} className="h-9 pr-9 text-sm" />
        <button
          type="button" title={t('common.newMapDialog.newRandomName')} aria-label={t('common.newMapDialog.newRandomName')}
          className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          onClick={() => setMapName((current) => randomMapName(current))}
        >
          <Dices className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  )
  const sizeRow = (
    <div className="space-y-1.5" data-tour="rmg-size-players">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MapSizeSelects sizeKey={sizeKey} onChange={setSizeKey} className="contents" triggerClassName="h-9" />
        <div className="space-y-1.5">
          <Label className="text-xs">{t('shared.players')}</Label>
          <Select value={String(shownPlayers)} onValueChange={(v) => setPlayerCount(Number(v))} disabled={!!gameTemplate}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>{PLAYER_COUNT_OPTIONS.map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs">{t(`${T}.maxHeroes`)}</Label>
          <Select value={String(shownHeroes)} onValueChange={(v) => setMaxHeroes(Number(v))} disabled={!!gameTemplate}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>{Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <SelectItem key={n} value={String(n)}>{n}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {gameTemplate && <p className="text-xs text-muted-foreground">{t(`${T}.templateControlsThese`)}</p>}
    </div>
  )
  const limitCitiesRows = (
    <>
      <RmgSwitchRow id="rmg-limit-cities" label={t(`${T}.setNumberOfRandomCities`)} info={t(`${T}.randomCitiesInfo`, { perZone: MAX_CITIES_PER_ZONE, players: playerCount, zones: neutralRange, maxCities })} checked={limitCities} onChange={setLimitCities} />
      {limitCities && (
        <div className="space-y-1.5 px-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{t(`${T}.neutralZones`, { zones: neutralRange, players: playerCount })}</span>
            <span className="text-xs font-medium tabular-nums">{cityTotalShown} {cityTotalShown === 1 ? 'city' : 'cities'}</span>
          </div>
          <Slider min={0} max={maxCities} step={1} value={[cityTotalShown]} onValueChange={([v]) => setCityTotal(v)} />
          <div className="flex justify-between text-[10px] text-muted-foreground tabular-nums"><span>0</span><span>{maxCities}</span></div>
        </div>
      )}
    </>
  )
  const pandoraRow = <RmgSwitchRow id="rmg-pandora" label={t(`${T}.includePandorasBox`)} info={t(`${T}.letsANeutralZoneHold`)} checked={!!classic.includePandoraBox} onChange={(v) => setClassic((prev) => ({ ...prev, includePandoraBox: v || undefined }))} />
  const banButton = (label: string, info: string, count: number, onClick: () => void) => (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label className="text-xs">{label}</Label>
        <FieldInfo text={info} />
      </div>
      <Button type="button" variant="outline" className="h-9 w-full justify-between bg-background/60 text-sm font-normal" onClick={onClick}>
        {count > 0 ? `${count} banned` : t(`${T}.noneBanned`)}
        <ChevronDown className="h-4 w-4 text-muted-foreground" />
      </Button>
    </div>
  )
  const factionBan = (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label className="text-xs">{t(`${T}.bannedFactions`)}</Label>
        <FieldInfo text={t(`${T}.factionsInfo`)} />
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" className="h-9 w-full justify-between bg-background/60 text-sm font-normal">
            {bannedFactions.size > 0 ? t(`${T}.factionsBanned`, { count: bannedFactions.size }) : t(`${T}.noneBanned`)}
            <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="z-[1100] w-56 space-y-1 p-2">
          {Object.values(BIOME_FACTION).map((sid) => {
            const banned = bannedFactions.has(sid)
            return (
              <button
                key={sid}
                type="button"
                aria-pressed={banned}
                onClick={() => setBannedFactions((prev) => {
                  const next = new Set(prev)
                  if (next.has(sid)) next.delete(sid)
                  else if (next.size < Object.values(BIOME_FACTION).length - 1) next.add(sid)
                  return next
                })}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/40"
              >
                <span className="min-w-0 flex-1 truncate">{factionLabel(factionDisplayName(sid, factionCatalog?.factions), factionCatalog)}</span>
                {banned && <Check className="h-4 w-4 shrink-0 text-destructive" />}
              </button>
            )
          })}
          <p className="px-2 pt-1 text-[11px] text-muted-foreground">{t(`${T}.factionsKeepOne`)}</p>
        </PopoverContent>
      </Popover>
    </div>
  )
  const bansRow = (
    <div className="grid gap-3 sm:grid-cols-3">
      {banButton(t('shared.bannedSpells'), t(`${T}.spellsNobodyCanLearnOr`), bannedSpellSids.size, () => setSpellPickerOpen(true))}
      {banButton(t('shared.bannedArtifacts'), t(`${T}.artifactsThatWillNotAppear`), bannedArtifactSids.size, () => setArtifactPickerOpen(true))}
      {factionBan}
    </div>
  )
  const seedRow = (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label className="text-xs">{t(`${T}.seed`)}</Label>
        <FieldInfo text={t(`${T}.sameSeedSameMapThe`)} />
      </div>
      {classicMode ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 py-1 pl-3 pr-1">
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{seedText || t(`${T}.random`)}</span>
          <RerollButton onClick={() => setSeedText(String(randomSeedValue()))} title={t(`${T}.rerollSeed`)} />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Input value={seedText} onChange={(e) => setSeedText(e.target.value.replace(/[^0-9]/g, ''))} placeholder={t(`${T}.random`)} className="h-9 text-sm" />
          <RerollButton onClick={() => setSeedText(String(randomSeedValue()))} title={t(`${T}.rerollSeed`)} />
        </div>
      )}
    </div>
  )
  const terrainOnlyRow = <RmgSwitchRow id="rmg-terrain-only" label={t(`${T}.terrainOnly`)} info={t(`${T}.producesJustTheTileArrays`)} checked={terrainOnly} onChange={setTerrainOnly} />
  const planRow = <MapPlanPanel onUse={(p) => { setMapName(p.plan.title); setPlanned(p); setGameTemplate({ fileName: 'ai-plan.rmg.json', name: p.name, json: p.json }); setSizeKey(p.sizeKey) }} />
  const templateRow = gameTemplate ? (
    <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2">
      <FolderOpen className="h-4 w-4 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold" title={gameTemplate.name}>{gameTemplate.name}</span>
      <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => setGameTemplate(null)}>{t('shared.clear')}</Button>
    </div>
  ) : (
    <RmgLinkRow icon={<FolderOpen />} title={t(`${T}.useAGameTemplateTitle`)} text={t(`${T}.useAGameTemplateText`)} onClick={() => setTemplatePickerOpen(true)} />
  )

  const modeSwitch = (
    <div>
      <p className="mb-1 text-xs text-muted-foreground">{t(`${T}.settingsMode`)}</p>
      <div className="inline-flex gap-1 rounded-xl border border-border bg-muted/50 p-1">
        {(['classic', 'advanced'] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} disabled={previewActive} onClick={() => setMode(m)} className={cn('rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors disabled:opacity-50', mode === m ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
            {m === 'classic' ? t(`${T}.classic`) : t(`${T}.advanced`)}
          </button>
        ))}
      </div>
    </div>
  )

  // ── Classic ──
  const levelLabel = (key: string, id: string | undefined) => (id ? t(`${T}.levels.${key}.${id}` as never) : '')
  const layoutFieldFor = (tallLabel: boolean) => gameTemplate ? null : (
    <div className="space-y-1.5">
      {/* Advanced: as tall as the line a plain label takes in a block (24px), so the dropdown lines up with the name field. Classic: same row as the other selects. */}
      <div className={cn('flex items-center gap-1.5', tallLabel && 'h-6')}>
        <Label className="text-xs">{t('shared.layout')}</Label>
        <FieldInfo text={t(`${T}.howTheZonesAreArranged`)} />
        {classic.layout && availableLayouts.includes(classic.layout) && (
          <FieldInfo icon={LayoutGrid} text={`${t(`${T}.layouts.${classic.layout}.label`)}: ${t(`${T}.layouts.${classic.layout}.details`)}`} />
        )}
      </div>
      <Select
        value={classic.layout && availableLayouts.includes(classic.layout) ? classic.layout : RANDOM_LAYOUT}
        onValueChange={(v) => setClassic((prev) => ({ ...prev, layout: v === RANDOM_LAYOUT ? undefined : (v as LayoutArchetype) }))}
       
      >
        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={RANDOM_LAYOUT}>{t(`${T}.random`)}</SelectItem>
          {availableLayouts.map((name) => (
            <SelectItem key={name} value={name} title={t(`${T}.layouts.${name}.description`)}>{t(`${T}.layouts.${name}.label`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
  const worldSelects = (
    <div className="grid gap-3 sm:grid-cols-2">
      {([
        [t(`${T}.richness`), t(`${T}.richnessInfo`), classic.richness, 'richness', RICHNESS_LEVELS],
        [t(`${T}.complexity`), t(`${T}.complexityInfo`), classic.complexity, 'complexity', COMPLEXITY_LEVELS],
        [t(`${T}.difficulty`), t(`${T}.difficultyInfo`), classic.difficulty, 'difficulty', DIFFICULTY_LEVELS],
        [t(`${T}.water`), t(`${T}.waterInfo`), classic.water, 'water', WATER_LEVELS],
        [t(`${T}.quality`), t(`${T}.qualityInfo`), classic.quality ?? 'normal', 'quality', QUALITY_LEVELS],
      ] as const).map(([label, info, value, key, options]) => {
        // The template sets richness, objects and water itself (the game has no override): shown greyed out. Richness has no
        // honest one-step equivalent, so it only says so. Difficulty is the player's own setting in the game and stays free.
        const fromTemplate = !!gameTemplate && key !== 'difficulty' && key !== 'quality'
        const templateLevel = key === 'complexity' ? templateSummary?.complexity?.level : key === 'water' ? templateSummary?.water?.level : undefined
        const templateNumber = key === 'complexity' ? templateSummary?.complexity?.obstaclesFill : key === 'water' ? templateSummary?.water?.lakesFill : undefined
        const shown = fromTemplate ? templateLevel ?? '' : value
        return (
          <div key={key} className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Label className="text-xs">{label}</Label>
              <FieldInfo text={fromTemplate && templateNumber !== undefined ? t(`${T}.closestToTemplate`, { value: templateNumber.toFixed(2) }) : info} />
            </div>
            <Select value={shown} onValueChange={(v) => setClassic((prev) => ({ ...prev, [key]: v }))} disabled={fromTemplate}>
              <SelectTrigger className="h-9 text-sm"><SelectValue placeholder={t(`${T}.setByTemplate`)} /></SelectTrigger>
              <SelectContent>
                {/* A mirrored map has no islands (they are joined by portals that are not mirrored). */}
                {(options as readonly { id: string; label: string }[]).filter((o) => !(mirroredMap && o.id === 'islands')).map((o) => <SelectItem key={o.id} value={o.id}>{t(`${T}.levels.${key}.${o.id}` as never)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )
      })}
      {layoutFieldFor(false)}
    </div>
  )
  const layoutField = layoutFieldFor(true)
  const winIds = classic.winConditions ?? ['classic']
  const layoutShown = classic.layout && availableLayouts.includes(classic.layout) ? t(`${T}.layouts.${classic.layout}.label`) : t(`${T}.random`)
  const waterShown = gameTemplate ? templateSummary?.water?.level : classic.water
  const classicBody = (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <div className="space-y-6">
        <RmgCard title={t(`${T}.cardBasics`)} hint={t(`${T}.cardBasicsHint`)}>{nameField}{sizeRow}</RmgCard>
        <RmgCard title={t(`${T}.cardRules`)} hint={t(`${T}.cardRulesHint`)}>
          <div className="space-y-2">
            <RmgSwitchRow id="rmg-random-faction" label={t(`${T}.randomStartingTowns`)} info={t(`${T}.everyPlayerStartsWithA`)} checked={!!classic.randomPlayerFaction} onChange={(v) => setClassic((prev) => ({ ...prev, randomPlayerFaction: v || undefined }))} />
            {limitCitiesRows}
            {pandoraRow}
            <RmgSwitchRow id="rmg-mirrored" label={t(`${T}.mirroredMap`)} info={t(`${T}.theRightHalfOfThe`)} checked={mirroredMap} onChange={(v) => setClassic((prev) => ({ ...prev, mirrored: v || undefined, water: v && prev.water === 'islands' ? 'some' : prev.water }))} disabled={!mirrorPossible} />
          </div>
        </RmgCard>
        <RmgCard title={t(`${T}.cardHelpers`)} hint={t(`${T}.cardHelpersHint`)}><div className="space-y-2">{planRow}{templateRow}</div></RmgCard>
      </div>
      <div className="space-y-6">
        <RmgCard title={t(`${T}.cardWorld`)} hint={t(`${T}.cardWorldHint`)}>{worldSelects}</RmgCard>
        <RmgCard title={t(`${T}.cardRestrict`)} hint={t(`${T}.cardRestrictClassicHint`)}>{bansRow}{seedRow}{terrainOnlyRow}</RmgCard>
      </div>
      <div className="space-y-6">
        {!gameTemplate && (
          <RmgCard title={t('common.winConditionsPanel.winConditions')} hint={t(`${T}.cardWinHint`)}>
            <WinConditionsPanel settings={classic} onChange={setClassic} card />
          </RmgCard>
        )}
        <section className="rounded-2xl border border-border bg-accent/40 p-5">
          <h2 data-skin-display className="text-xl font-bold tracking-tight text-foreground">{t(`${T}.cardSummary`)}</h2>
          <p className="mt-3 text-4xl font-bold tracking-tight text-foreground">{sizeText}</p>
          <p className="mt-3 text-sm font-semibold text-foreground">{`${t('shared.players')} ${shownPlayers} · ${t(`${T}.maxHeroes`)} ${shownHeroes}`}</p>
          <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
            {!gameTemplate && <p>{winIds.map((id) => t(`common.winConditionsPanel.conditions.${id}.label`)).join(', ')}</p>}
            <p>{[layoutShown, levelLabel('water', waterShown)].filter(Boolean).join(' · ')}</p>
            <p>{`${t(`${T}.seed`)} ${seedText || t(`${T}.random`)} · ${levelLabel('quality', classic.quality ?? 'normal')}`}</p>
          </div>
        </section>
      </div>
    </div>
  )

  // ── Advanced ──
  const biomeCount = enabledBiomesList.length
  const waterV = waterSliderValue(waterContent, waterChance)
  const tipKey = activeCategory === 'core' ? 'start' : activeCategory
  const nav = (
    <div className="space-y-4">
      <nav className="space-y-1 rounded-2xl border border-border bg-card p-3">
        <p className="px-2 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">{t(`${T}.navTitle`)}</p>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={activeCategory === c} onClick={() => setActiveCategory(c)} className="w-full rounded-lg border border-transparent px-3 py-2.5 text-left transition-colors hover:bg-accent/40">
            <span className="block text-sm font-semibold">{t(`${T}.categories.${c}`)}</span>
            <span className="block text-xs font-normal text-muted-foreground">{t(`${T}.navHint.${c}`)}</span>
          </button>
        ))}
      </nav>
      <div className="rounded-2xl border border-border bg-accent/40 p-4">
        <p className="text-sm font-semibold text-primary">{t(`${T}.tip.${tipKey}.title`)}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t(`${T}.tip.${tipKey}.text`)}</p>
      </div>
    </div>
  )
  const coreOptions = (
    <div className="space-y-6">
      <RmgCard title={t(`${T}.categories.core`)} hint={t(`${T}.cardSetupHint`)}>
        {/* Same four columns as the size row below, so the layout lines up with Max heroes. */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className={cn('col-span-2', layoutField ? 'sm:col-span-3' : 'sm:col-span-4')}>{nameField}</div>
          {layoutField}
        </div>
        {sizeRow}
      </RmgCard>
      <RmgCard title={t(`${T}.cardRules`)}>
        <div className="space-y-2">{limitCitiesRows}{pandoraRow}</div>
      </RmgCard>
      <RmgCard title={t(`${T}.cardRestrict`)} hint={t(`${T}.cardRestrictHint`)}>
        {bansRow}
        <div className="grid items-start gap-3 sm:grid-cols-2">{seedRow}<div className="space-y-1.5"><Label className="text-xs">{t(`${T}.outputLabel`)}</Label>{terrainOnlyRow}</div></div>
      </RmgCard>
      <RmgCard title={t(`${T}.cardHelpers`)}><div className="grid gap-2 sm:grid-cols-2">{planRow}{templateRow}</div></RmgCard>
    </div>
  )
  const terrainPage = (
    <div className="space-y-6">
      <RmgCard title={t(`${T}.cardTerrain`)} hint={t(`${T}.cardTerrainHint`)}>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <RmgSliderField label={t('shared.water')} info={t(`${T}.0NoWaterAtAll`)} chip={waterSliderLabel(waterV)}>
            <Slider min={0} max={100} step={1} value={[waterV]} onValueChange={([v]) => {
              if (v <= 0) { setWaterContent('none'); setWaterChance(0) }
              else if (v <= 50) { setWaterContent('normal'); setWaterChance(v / 50) }
              else { setWaterContent('islands'); setWaterChance((v - 50) / 50) }
            }} />
          </RmgSliderField>
          {waterContent === 'islands' ? (
            <RmgSliderField label={t(`${T}.landWaterRatio`)} info={t(`${T}.independentFromTheWaterSlider`)} chip={t(`${T}.landPercent`, { percent: Math.round(islandLandRatio * 100) })}>
              <Slider min={0} max={1} step={0.01} value={[islandLandRatio]} onValueChange={([v]) => setIslandLandRatio(v)} />
            </RmgSliderField>
          ) : <div />}
          <RmgSliderField label={t(`${T}.elevationVariation`)} info={t(`${T}.howMuchOfEachZones`)} chip={pctLabel(elevationSliderValue(hillChance, valleyChance) / 100)}>
            <Slider min={0} max={100} step={1} value={[elevationSliderValue(hillChance, valleyChance)]} onValueChange={([v]) => { setHillChance(v / 100); setValleyChance(v / 100) }} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.zoneJaggedness`)} info={t(`${T}.controlsThePenroseTilingZone`)} chip={pctLabel(zoneJaggedness)}>
            <Slider min={0} max={1} step={0.01} value={[zoneJaggedness]} onValueChange={([v]) => setZoneJaggedness(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.zoneSpread`)} info={t(`${T}.howTightlyZonesPackTogether`)} chip={`${zoneSpread.toFixed(2)}×`}>
            <Slider min={0.5} max={1.8} step={0.01} value={[zoneSpread]} onValueChange={([v]) => setZoneSpread(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.organicTerrainBlending`)} info={t(`${T}.blendsTerrainBiomesOrganicallyAcross`)} chip={pctLabel(organicTerrainBlending)}>
            <Slider min={0} max={1} step={0.05} value={[organicTerrainBlending]} onValueChange={([v]) => setOrganicTerrainBlending(v)} />
          </RmgSliderField>
        </div>
      </RmgCard>
      <RmgCard title={t(`${T}.cardBiomes`)} hint={t(`${T}.terrainTypes`, { enabled: biomeCount, total: ALL_TEMPLATE_BIOMES.length })}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ALL_TEMPLATE_BIOMES.map((biomeId) => (
            <button
              key={biomeId}
              type="button"
              aria-pressed={enabledBiomes[biomeId]}
             
              onClick={() => setEnabledBiomes((prev) => {
                // At least one biome must always stay enabled: generation needs one usable biome.
                if (prev[biomeId] && Object.values(prev).filter(Boolean).length <= 1) return prev
                return { ...prev, [biomeId]: !prev[biomeId] }
              })}
              className="flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2 text-left text-sm transition-colors hover:bg-accent/40 disabled:opacity-50"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: BIOME_BASE_COLORS[biomeId] }} />
              <span className="min-w-0 flex-1 truncate">{biomeName(biomeId)}</span>
              {enabledBiomes[biomeId] && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          ))}
        </div>
      </RmgCard>
    </div>
  )
  const worldPage = (
    <div className="space-y-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <RmgCard title={t(`${T}.cardScenery`)} hint={t(`${T}.cardSceneryHint`)}>
          <RmgSliderField label={t(`${T}.obstacleDensity`)} chip={pctLabel(obstacleDensity)}>
            <Slider min={0} max={1} step={0.02} value={[obstacleDensity]} onValueChange={([v]) => setObstacleDensity(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.interactableDensity`)} chip={pctLabel(interactableDensity)}>
            <Slider min={0} max={0.4} step={0.007} value={[interactableDensity]} onValueChange={([v]) => setInteractableDensity(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.mountainDensityInZoneBoundaries`)} chip={pctLabel(mountainDensity)}>
            <Slider min={0} max={0.8} step={0.02} value={[mountainDensity]} onValueChange={([v]) => setMountainDensity(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.authenticRealMapPatterns`)} info={t(`${T}.howStronglyRealHandCrafted`)} chip={pctLabel(decorationRoadDecayStrength)}>
            <Slider min={0} max={1} step={0.05} value={[decorationRoadDecayStrength]} onValueChange={([v]) => {
              setDecorationRoadDecayStrength(v)
              setDecorationCoOccurrenceStrength(v)
              setDecorationElevationDecayStrength(v)
              setMineGoldBiomeBiasStrength(v)
            }} />
          </RmgSliderField>
        </RmgCard>
        <RmgCard title={t(`${T}.cardEconomy`)} hint={t(`${T}.cardEconomyHint`)}>
          <RmgSliderField label={t(`${T}.treasureDensity`)} info={t(`${T}.multiplierOnNeutralZoneTreasure`)} chip={`${treasureDensity.toFixed(1)}×`}>
            <Slider min={0} max={3} step={0.1} value={[treasureDensity]} onValueChange={([v]) => setTreasureDensity(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.objectVariety`)} info={t(`${T}.chanceATreasureGuardSlot`)} chip={pctLabel(objectVariety)}>
            <Slider min={0} max={1} step={0.01} value={[objectVariety]} onValueChange={([v]) => setObjectVariety(v)} />
          </RmgSliderField>
          <RmgSliderField label={t(`${T}.squadDensity`)} info={t(`${T}.chanceARealMineDwelling`)} chip={pctLabel(squadDensity)}>
            <Slider min={0} max={1} step={0.01} value={[squadDensity]} onValueChange={([v]) => setSquadDensity(v)} />
          </RmgSliderField>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label className="text-xs">{t(`${T}.interactables`)}</Label>
                <FieldInfo text={t(`${T}.whichRealInteractableBuildingsSites`)} />
              </div>
              <Button type="button" variant="outline" className="h-9 w-full justify-between bg-background/60 text-sm font-normal" onClick={() => setInteractablePickerOpen(true)}>
                {disabledInteractableSids.size > 0 ? `${disabledInteractableSids.size} disabled` : t(`${T}.allEnabled`)}
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </Button>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <Label className="text-xs">{t(`${T}.boundaryGuards`)}</Label>
                <FieldInfo text={t(`${T}.wallsEveryZoneToZone`)} />
              </div>
              <Select value={boundaryGuardStrength} onValueChange={(v) => setBoundaryGuardStrength(v as 'none' | 'normal' | 'strong' | 'very strong')}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t(`${T}.none`)}</SelectItem>
                  <SelectItem value="normal">{t(`${T}.normal`)}</SelectItem>
                  <SelectItem value="strong">{t(`${T}.strong`)}</SelectItem>
                  <SelectItem value="very strong">{t(`${T}.veryStrong`)}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </RmgCard>
      </div>
      <RmgCard title={t(`${T}.cardPortals`)} hint={t(`${T}.cardPortalsHint`)}>
        <RmgSwitchRow id="rmg-use-portals" label={t(`${T}.usePortals`)} info={t(`${T}.addsOneBonusPortalPair`)} checked={usePortals} onChange={setUsePortals} />
      </RmgCard>
    </div>
  )
  const previewColumn = (
    <div className="space-y-4 lg:sticky lg:top-0">
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 data-skin-display className="text-xl font-bold tracking-tight text-foreground">{t(`${T}.mapPreview`)}</h2>
          <div className="flex items-center gap-2">
            <Label htmlFor="rmg-live-preview" className="text-xs text-muted-foreground">{t(`${T}.livePreview`)}</Label>
            <Switch id="rmg-live-preview" checked={previewActive} onCheckedChange={handleTogglePreview} />
          </div>
        </div>
        {previewActive ? (
          <div className="mt-4 space-y-3">
            <div className="relative overflow-hidden rounded-lg border border-border bg-muted/30">
              <canvas
                ref={canvasRef}
                className="aspect-square w-full [image-rendering:pixelated]"
                onPointerMove={handlePreviewHover}
                onPointerLeave={() => setHoverTile(null)}
              />
              {hoverTile && (
                <div
                  className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs font-medium text-popover-foreground shadow-md"
                  style={{ left: hoverTile.left, top: hoverTile.top < 40 ? hoverTile.top + 18 : hoverTile.top - 34 }}
                >
                  {hoverTile.label}
                </div>
              )}
            </div>
            {previewError && <p className="text-xs text-destructive">{previewError}</p>}
            <div className="flex items-center justify-between gap-2">
              <span className="inline-block rounded-md bg-accent px-2 py-0.5 text-xs font-semibold text-primary">{previewBusy ? t(`${T}.renderingPreview`) : t(`${T}.badgeTerrain`)}</span>
              {/* The Map setup page has the seed field with its own dice; the other pages get it here. */}
              {activeCategory !== 'core' && <RerollButton onClick={() => setSeedText(String(randomSeedValue()))} title={t(`${T}.rerollSeed`)} />}
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-1 rounded-xl border border-border bg-background/60 p-4">
            <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary"><MapIcon className="h-5 w-5" /></span>
            <p className="text-sm font-semibold text-foreground">{t(`${T}.previewOffTitle`)}</p>
            <p className="text-sm text-muted-foreground">{t(`${T}.turnOnLivePreviewStart`)}</p>
          </div>
        )}
      </section>
      <section className="rounded-2xl border border-border bg-accent/40 p-5">
        <h2 data-skin-display className="text-xl font-bold tracking-tight text-foreground">{t(`${T}.configTitle`)}</h2>
        <p className="mt-2 text-sm font-semibold text-foreground">{`${sizeText} · ${t('shared.players')} ${shownPlayers} · ${t(`${T}.maxHeroes`)} ${shownHeroes}`}</p>
        <div className="mt-1 space-y-0.5 text-sm text-muted-foreground">
          <p>{[waterSliderLabel(waterV), waterContent === 'islands' ? t(`${T}.landPercent`, { percent: Math.round(islandLandRatio * 100) }) : ''].filter(Boolean).join(' · ')}</p>
          <p>{t(`${T}.terrainTypes`, { enabled: biomeCount, total: ALL_TEMPLATE_BIOMES.length })}</p>
          <p>{`${mapName} · ${t(`${T}.seed`)} ${seedText || t(`${T}.random`)}`}</p>
        </div>
      </section>
    </div>
  )
  const advancedBody = (
    <div className="grid items-start gap-6 lg:grid-cols-[15rem_minmax(0,1fr)_22rem]">
      {nav}
      <div className="min-w-0">{activeCategory === 'core' ? coreOptions : activeCategory === 'terrain' ? terrainPage : worldPage}</div>
      {previewColumn}
    </div>
  )

  return (
    <>
    {/* Inline view (issue #232), not a modal Dialog: replaces the main editor's layout slot in AppShell instead of layering on top. AppShell only
        mounts this component while `open` is true, so the `open`-gated state/effects throughout this file still behave correctly. */}
    <div data-skin-font="montserrat" className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center gap-3 border-b border-border bg-card px-6 py-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><MapIcon className="h-5 w-5" /></span>
        <span className="font-semibold">{t('common.mapFromImageDialog.crumbRoot')}</span>
        <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground/60" />
        <span className="text-muted-foreground">{t(`${T}.crumbTitle`)}</span>
        <span className="ml-auto truncate text-sm font-semibold">{mapName}</span>
      </div>

      {generated ? (
        <div className="flex-1 overflow-y-auto bg-background p-6">
          <div className="mx-auto max-w-2xl space-y-5">
            <div>
              <h2 className="text-base font-semibold">{t(`${T}.mapGenerated`)}</h2>
              <p className="text-xs text-muted-foreground">{t(`${T}.isLoadedOpenItOr`, { name: generated.name })}</p>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('shared.playerBalance')}</h3>
              <PlayerBalancePanel balance={generated.balance} />
            </div>
            <TimingsPanel timings={generated.timings} />
            {generated.warnings.length > 0 && (
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(`${T}.notes`)}</h3>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">
                  {generated.warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              </div>
            )}
            <p className="text-xs text-muted-foreground">{t(`${T}.theFullReportStaysAvailable`)}</p>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
          <div className="mx-auto max-w-[1480px] space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">{t(`${T}.eyebrow`)}</p>
                <div className="flex items-center gap-2">
                  <h1 data-skin-display className="text-4xl font-bold tracking-tight text-foreground">{t(`${T}.generateRandomMap`)}</h1>
                  <FieldInfo text={t(`${T}.oneZonePerPlayerPlus`)} />
                </div>
                <p className="text-muted-foreground">{t(classicMode ? `${T}.subtitleClassic` : `${T}.subtitleAdvanced`)}</p>
              </div>
              {modeSwitch}
            </div>
            {classicMode ? classicBody : advancedBody}
          </div>
        </div>
      )}

      {genProgress && (
        <div className="shrink-0 border-t border-border bg-card px-8 py-2.5">
          <ProgressStatus value={genProgress.pct} label={genProgress.label} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-border bg-card px-8 py-4">
        {generated ? (
          <>
            <Button variant="outline" className="h-10 bg-card" onClick={() => setGenerated(null)} disabled={generating}>
              {t(`${T}.backToSettings`)}
            </Button>
            <div className="flex-1" />
            <Button variant="outline" className="h-10 bg-card" onClick={() => void handleGenerate(true)} disabled={generating}>
              {generating ? t(`${T}.generating`) : t(`${T}.regenerate`)}
            </Button>
            <Button
              className="h-10 gap-2 px-5"
              data-tour="rmg-open"
              disabled={generating}
              onClick={() => {
                onGenerated({ name: generated.name, warnings: generated.warnings })
                setGenerated(null)
                onOpenChange(false)
              }}
            >
              {t(`${T}.openMap`)}
              <ArrowRight02 className="h-4 w-4" />
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline" className="h-10 gap-2 bg-card" onClick={handleSaveTemplate}><Save className="h-4 w-4" />{t(`${T}.saveTemplate`)}</Button>
            <Button variant="outline" className="h-10 gap-2 bg-card" onClick={handleLoadTemplate}><FolderOpen className="h-4 w-4" />{t(`${T}.loadTemplate`)}</Button>
            <Button variant="ghost" className="h-10 gap-2" onClick={() => handleResetAll()} disabled={generating}><FilterReset className="h-4 w-4" />{t(`${T}.resetAllToDefaults`)}</Button>
            <div className="flex-1" />
            <Button variant="outline" data-skin-large className="h-10 bg-card px-5" onClick={() => onOpenChange(false)} disabled={generating}>{t('shared.cancel')}</Button>
            <Button data-skin-large className="h-10 gap-2 px-5" data-tour="rmg-generate" onClick={footerAction} disabled={generating || previewBusy || !mapName.trim()}>
              {footerLabel}
              {!generating && <ArrowRight02 className="h-4 w-4" />}
            </Button>
          </>
        )}
      </div>
    </div>

      <SelectGameTemplateDialog
        open={templatePickerOpen}
        onOpenChange={setTemplatePickerOpen}
        onSelect={setGameTemplate}
      />
      <InteractableSelectorDialog
        open={interactablePickerOpen}
        onOpenChange={setInteractablePickerOpen}
        disabledSids={disabledInteractableSids}
        onChange={setDisabledInteractableSids}
      />
      <SpellBanDialog
        open={spellPickerOpen}
        onOpenChange={setSpellPickerOpen}
        bannedSids={bannedSpellSids}
        onChange={setBannedSpellSids}
      />
      <ArtifactBanDialog
        open={artifactPickerOpen}
        onOpenChange={setArtifactPickerOpen}
        bannedSids={bannedArtifactSids}
        onChange={setBannedArtifactSids}
      />
    </>
  )
}
