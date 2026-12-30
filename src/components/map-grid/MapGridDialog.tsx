// ─── Map Grid dialog — full-map 2D grid viewer (issue #122, Phase 1) ────────
// View-only MVP: every map tile as a cell, category filters, pan/zoom, hover
// info, click-to-pin. No editing yet — see the plan doc for Phase 2.
//
// Rendering is two-layer, not two-"mode": a canvas swatch layer (cheap
// regardless of map size — real maps go up to 256×256 = 65,536 tiles, too
// many to mount as DOM nodes unconditionally) always sits underneath, and a
// windowed DOM layer (real icons/letters, hover, click) draws on top only for
// whatever's currently in the viewport, so the mounted-node count stays
// bounded by viewport size, not total map size. Both layers share one
// pan/zoom transform and the same pixel-per-cell coordinate space, so they
// never drift out of alignment.

import { biomeName, waterTypeName, roadTypeName } from '@/lib/map-grid/terrain-names'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBackgroundImageStore } from '@/store/useBackgroundImageStore'
import { findMapObject } from '@/lib/catalog/map-object-lookup'
import { localName } from '@/lib/catalog/local-name'
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react'
import { Group, Panel, Separator } from 'react-resizable-panels'
import type { PanelImperativeHandle } from 'react-resizable-panels'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useStackOrderStore } from '@/store/useStackOrderStore'
import { layerPxPerTile, resolveDrawQuality } from '@/lib/map-grid/draw-quality'
import { FX_IMAGE_STYLE, FX_SPARKLE_SIZE, FX_SPARKLE_STYLE } from '@/lib/map-grid/fx-style'
import { GROUP_COLORS } from '@/lib/map-grid/group-colors'
import { FpsCounter } from '@/components/map-grid/FpsCounter'
import { MapGridActiveContext } from '@/components/map-grid/MapGridActive'
import { FireflyParticles } from '@/components/map-grid/FireflyParticles'
import { FogParticles } from '@/components/map-grid/FogParticles'
import { isFogSid, isSmokeSid } from '@/lib/map-grid/fog-particles'
import { isFireSid, type FireTile } from '@/lib/map-grid/fire-particles'
import { fireflyGlow, type FireflyTile } from '@/lib/map-grid/firefly-particles'
import { isDefaultDepthOrder, isFxSid, layerOrder, orderStack } from '@/lib/map-grid/stack-order'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import { useMapGridStore } from '@/store/useMapGridStore'
import { combineMask, edgeBand, filterNodes, invertMask, maskCount, maskFromNodes, maskOutlinePath, placementAllowed } from '@/lib/map-grid/selection-mask'
import { CatalogIcon } from '@/lib/catalog/thumbnails'
import {
  buildTileIndex,
  groupOf,
  type PrimaryPick,
  getVisibleRange,
  resolveFootprintCells,
  GRID_GROUP_ORDER,
  type GridGroup,
} from '@/lib/map-grid/tile-index'
import { renderSidFor, resolveGridCellVisual } from '@/lib/map-grid/cell-visual'
import { hasObjectRender } from '@/lib/object-render/render-index'
import { RenderedObject } from '@/components/map-grid/RenderedObject'
import { useObjectRenderStore } from '@/store/useObjectRenderStore'
import { isGroundCoverSid } from '@/lib/map-grid/decoration-subcategories'
import {
  SPAWNER_SUBCATEGORY_ORDER,
  spawnerSubcategoryName,
  isSpawnerSubcategory,
  type SpawnerSubcategory,
} from '@/lib/map-grid/spawner-subcategories'
import {
  INTERACTABLE_SUBCATEGORY_ORDER,
  interactableSubcategoryName,
  resolveInteractableSubcategory,
  type InteractableSubcategory,
} from '@/lib/map-grid/interactable-subcategories'
import {
  DECORATION_SUBCATEGORY_ORDER,
  decorationSubcategoryName,
  resolveDecorationSubcategory,
  type DecorationSubcategory,
} from '@/lib/map-grid/decoration-subcategories'
import type { PlacedObject, MapEntity, ObjectActions } from '@/types/map-context'
import { terrainLabel, waterOverlayColor, BIOME_BASE_COLORS, ROAD_BASE_COLORS, RIVER_BASE_COLOR, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { paintTerrainCanvas } from '@/lib/map-grid/terrain-canvas'
import { enclosedBlockedTiles } from '@/lib/map-grid/zone-fill'
import { waterExtensionAfterLevelPaint } from '@/lib/map-grid/water-extend'
import { fadeWaterShore, useWaterSurface, waterSurfacePattern, WATER_SURFACE_ALPHA } from '@/lib/map-grid/water-surface'
import { useLineTextures, type LineTextureKey } from '@/lib/map-grid/line-textures'
import { buildCliffPieces, buildRampSlopes, CAMERA_COS, CLIFF_TOP_SHIFT, RAMP_HEIGHT, RAMP_PROFILE } from '@/lib/map-grid/cliff-autotile'
import { useCliffSprites } from '@/lib/map-grid/cliff-sprites'
import { RENDER_PX_PER_TILE } from '@/lib/object-render/render-index'
import { buildTexturePatterns, drawBiomeEdgeFade, textureKeyFor, textureScale, useBiomeTextures, useTextureLoadProgress, type TextureKey } from '@/lib/map-grid/terrain-textures'
import { computeShapeChanges } from '@/lib/map-grid/river-shape'
import { riverSid, useRiverSprites } from '@/lib/map-grid/river-tiles'
import { lineTiles } from '@/lib/map-grid/line-tiles'
import { planBridges } from '@/lib/map-grid/road-bridges'
import { buildFusedRoadTiles, buildLoneRoadTiles, buildRoadSegments, drawRoads, useRoadStrokes } from '@/lib/map-grid/road-strokes'
import { connectedDirections } from '@/lib/map-grid/tile-connectivity'
import { floodFillRegion } from '@/lib/map-grid/flood-fill'
import { colorForZone } from '@/lib/map-grid/zone-colors'
import { computeRectangleBounds, nodesInRectangle, type RectangleBounds } from '@/lib/map-grid/rectangle'
import { copyObjects, flipHorizontal, isCopyable, planPaste, rotateClockwise, rotateObjectsClockwise } from '@/lib/map-grid/clipboard'
import { combineSelection, keysInRectangle, keysOnNodes } from '@/lib/map-grid/selection'
import { applyPaste, type PasteResult } from '@/lib/map-grid/paste-apply'
import { collectAreaTiles, copiesTiles, DEFAULT_COPY_LAYERS, planTileEdits, type CopyLayers, type TileMaps } from '@/lib/map-grid/copy-layers'
import { buildFuzzyObstaclePools, buildTreePools, buildWalkablePools, computeFuzzyDistances, computeStrokeBoundingSize, mergeStrokeDecisions, rebalanceGrass, sampleFuzzyObstacles } from '@/lib/map-grid/fuzzy-obstacle'
import { buildInteractablePools, sampleInteractable } from '@/lib/map-grid/interactable-pool'
import { pickSquadRange, randomInRange, randomSquadDifficultyLabel, sampleFraction, squadValueFromUnits } from '@/lib/map-grid/squad-pool'
import { tilesInRadius } from '@/lib/map-grid/brush'
import { objectFocusPoint } from '@/lib/map-grid/focus'
import {buildBlockedTileSet, buildEntranceTileSet, objectBlockedCells} from '@/lib/map-grid/passability'
import { buildElevationTintMap } from '@/lib/map-grid/elevation-shading'
import { buildRampDirectionMap, type RampDirection } from '@/lib/map-grid/ramp-direction'
import { footprintIconBounds, isFootprintInBounds, computeFootprintTiles, mirrorSpan, type FootprintCell } from '@/lib/map-grid/footprint'
import MapGridCellContent from '@/components/map-grid/MapGridCellContent'
import ObjectBrowserPanel from '@/components/map-grid/ObjectBrowserPanel'
import SpawnerSelectorPanel from '@/components/map-grid/SpawnerSelectorPanel'
import MapGameSettingsDialog from '@/components/map-grid/MapGameSettingsDialog'
import ToolBrushSettings from '@/components/map-grid/ToolBrushSettings'
import ToolButton from '@/components/map-grid/ToolButton'
import EncounterScalerDialog from '@/components/map-grid/EncounterScalerDialog'
import PrefabLibraryPopover from '@/components/map-grid/PrefabLibraryPopover'
import SelectionToolRow, { type RepeatAction } from '@/components/map-grid/SelectionToolRow'
import PaintToaster from '@/components/map-grid/PaintToaster'
import { Switch } from '@/components/ui/switch'
import MapGridMinimap from '@/components/map-grid/MapGridMinimap'
import { PLAYER_START_SIDS } from '@/lib/map-grid/reachability-validation'
import WaterSwatch from '@/components/map-grid/WaterSwatch'
import { nodesInPolygon, type LassoPoint } from '@/lib/map-grid/lasso'
import ModeToggleButton from '@/components/map-grid/ModeToggleButton'
import RenameEntitySidDialog from '@/components/tree/RenameEntitySidDialog'
import SetDisplayNameDialog from '@/components/tree/SetDisplayNameDialog'
import HeroEditorDialog from '@/components/tree/HeroEditorDialog'
import { buildEntityUsageMap, describeEntityUsage } from '@/lib/entity-usage'
import { captureWindowPng, isTauri, openImageFile, saveScreenshotPng } from '@/lib/native-fs'
import { useMapDocumentStore, containerToRawBlocks } from '@/store/useMapDocumentStore'
import { useHotkeys } from '@/hooks/useHotkeys'
import { useViewBridgeStore } from '@/store/useViewBridgeStore'
import { useOnboardingStore } from '@/store/useOnboardingStore'
import type { SubjectKey } from '@/lib/trigger-subjects'
import type { MapSaveEdit } from '@/lib/map-save'
import { stepRotation } from '@/lib/map-write'
import { randomDecorRotation } from '@/lib/h3-import/scenery-clusters'
import { matchesSearch, parseSearchQuery } from '@/lib/map-grid/search-query'
import { logError, logInfo } from '@/lib/logger'
import { applyAutoPlayerAreas, playerCities } from '@/lib/map-grid/auto-player-areas'
import { HERO_SHOT_HEIGHT, HERO_SHOT_WIDTH, type HeroShotsRequest } from '@/components/common/DevMenuDialog'
import { fillArea } from '@/lib/rmg/fill-area'
import { beautifyArea } from '@/lib/rmg/beautify-area'
import { createSeededRng } from '@/lib/rmg/seeded-rng'
import { extractMapContext } from '@/lib/map-extract'
import UndockButton from '@/components/panels/UndockButton'
import { BookBookmark, Footprints, SELECT_CURSOR, SELECT_CURSOR_ADD, SELECT_CURSOR_SUBTRACT } from '@/components/ui/icons'
import { useReachStore } from '@/store/useReachStore'
import { useHeroReach } from '@/hooks/useHeroReach'
import ReachOverlay from '@/components/map-grid/ReachOverlay'
import ReachToaster from '@/components/map-grid/ReachToaster'
import FavoritesToaster from '@/components/map-grid/FavoritesToaster'
import { runHistory } from '@/lib/history-actions'
import { favoriteCategoryPool, pickFromCategory } from '@/lib/favorites/favorite-categories'
import { FAVORITE_MENU_EVENT } from '@/components/common/AppContextMenu'
import ReachMarkers from '@/components/map-grid/ReachMarkers'
import PortalLinks from '@/components/map-grid/PortalLinks'
import { buildPortalLines } from '@/lib/map-grid/portal-lines'
import MapGridSettingsDialog, {
  loadMapGridSettings,
  TERRAIN_TEXTURE_STRENGTH,
  saveMapGridSettings,
} from '@/components/map-grid/MapGridSettingsDialog'
import {
    ZoomIn,
    ZoomOut,
    Maximize2,
    Percent,
    X,
    SquareArrowOutUpRight,
    Search,
    ChevronDown,
    Ban,
    ArrowUp,
    ArrowDown,
    ArrowLeft,
    ArrowRight,
    Paintbrush,
    Layers,
    Droplets,
    SquareDashed,
    Mountain,
    Eraser,
    Clean,
    Milestone,
    Waves,
    Trees,
    Flower2,
    Loader2,
    TrendingUpDown,
    Landmark,
    Swords,
    Users,
    Gem,
    LandPlot,
    MapsSearch,
    Box,
  Castle,
  Crown,
  UserRound,
  Sparkles,
  FilterReset,
  Cancel,
  RectSelect,
  Stars,
  Cloud,
  CloudFog,
  Swarm,
  Flame,
  Lightbulb,
  SunMedium,
} from '@/components/ui/icons'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { FIREFLY_COLORS, VFX_KINDS, vfxSid, type VfxKind } from '@/lib/map-grid/vfx-brush'
import { sampleResource } from '@/lib/map-grid/resource-pool'
import { cn } from '@/lib/utils'
import { useTranslation, Trans } from 'react-i18next'

// ─── Layout constants ────────────────────────────────────────────────────────

// Height of the Paint tools row and the Browse pills row, so switching mode doesn't move the grid. min-h, because the pills wrap.
const TOOLBAR_ROW_H = 'min-h-9'

const BASE_CELL_PX = 32

/** The effects drawn as particles (fog, smoke, fire, fireflies). */
const isParticleFxSid = (sid: string): boolean => isFogSid(sid) || isSmokeSid(sid) || isFireSid(sid) || fireflyGlow(sid) !== undefined
const SELECT_SHAPE_KEY = 'oe-map-grid-select-shape'
const SMOOTH_GROUND_KEY = 'oe-map-grid-beautify-smooth-ground'
const COPY_LAYERS_KEY = 'oe-map-grid-copy-layers'
const MIN_SCALE = 0.05
const MAX_SCALE = 4

// Custom cursor for the rotate-drag handle ring — the RotateCw glyph of the
// icon set the app used before Hugeicons (path data copied below) on a translucent white badge so it reads on both light
// and dark canvas backgrounds. Built as a raw data-URI (not the React
// component) since a CSS cursor needs a URL, not a rendered element.
const ROTATE_CURSOR_CSS = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none">' +
    '<circle cx="12" cy="12" r="11" fill="white" fill-opacity="0.85"/>' +
    '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M21 3v5h-5" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>'
)}") 11 11, auto`
/** Same order as ObjectBrowserPanel.tsx's own BIOME_ORDER — each file keeps
 *  its own copy rather than sharing, matching that file's existing convention. */
const PAINT_BIOME_ORDER: BiomeId[] = [1, 2, 3, 4, 5, 6, 7]
/** Real ids from Core/DB/map/waters/waters.json, for the Water tool's swatch. */
const WATER_TYPE_ORDER = [1, 2, 3, 4, 5, 6, 7]
/** Shared styling for both row and column tile-number gutters — everything
 *  except color, which depends on whether this label's row/column is hovered. */
const TILE_NUMBER_CLASS = 'text-[10px] bg-background/80'
/** Stable empty default for context?.riverNodes — a plain `new Map()` inline
 *  would recreate on every render, same identity-churn issue arrays like
 *  waterMap already accept, but a Map is used directly in Set conversions
 *  below so a stable reference avoids needless recomputation. */
const EMPTY_MAP = new Map<number, { s: number; isWaterfall: boolean }>()

// Ramp/slope "up" direction → which Lucide arrow to render (ramp-direction.ts).
const RAMP_DIRECTION_ICONS: Record<RampDirection, typeof ArrowUp> = {
  up: ArrowUp,
  down: ArrowDown,
  left: ArrowLeft,
  right: ArrowRight,
}

// ─── Filter state (persisted) ────────────────────────────────────────────────

type GridFilterState = Record<GridGroup, boolean>

const GRID_FILTER_STORAGE_KEY = 'oe-map-grid-filter'

function loadGridFilter(): GridFilterState {
  const fallback = Object.fromEntries(GRID_GROUP_ORDER.map((g) => [g, true])) as GridFilterState
  try {
    const raw = localStorage.getItem(GRID_FILTER_STORAGE_KEY)
    if (raw) return { ...fallback, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return fallback
}

function saveGridFilter(f: GridFilterState): void {
  try { localStorage.setItem(GRID_FILTER_STORAGE_KEY, JSON.stringify(f)) } catch { /* ignore */ }
}

// issue #130: a cross-cutting filter (not a category), so it's separate from
// GridFilterState rather than another GridGroup entry.
const ENTITY_SIDS_ONLY_STORAGE_KEY = 'oe-map-grid-entity-sids-only'

function loadEntitySidsOnly(): boolean {
  try { return localStorage.getItem(ENTITY_SIDS_ONLY_STORAGE_KEY) === '1' } catch { return false }
}

function saveEntitySidsOnly(v: boolean): void {
  try { localStorage.setItem(ENTITY_SIDS_ONLY_STORAGE_KEY, v ? '1' : '0') } catch { /* ignore */ }
}

// issue #130: Interactables has no natural single toggle — a persisted
// sub-category selection, checked only when the item's group is
// 'interactables' (the main Interactables toggle above still gates the
// whole group first).
type InteractableSubFilterState = Record<InteractableSubcategory, boolean>

const INTERACTABLE_SUBFILTER_STORAGE_KEY = 'oe-map-grid-interactable-subfilter'

function loadInteractableSubFilter(): InteractableSubFilterState {
  const fallback = Object.fromEntries(
    INTERACTABLE_SUBCATEGORY_ORDER.map((c) => [c, true]),
  ) as InteractableSubFilterState
  try {
    const raw = localStorage.getItem(INTERACTABLE_SUBFILTER_STORAGE_KEY)
    if (raw) return { ...fallback, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return fallback
}

function saveInteractableSubFilter(f: InteractableSubFilterState): void {
  try { localStorage.setItem(INTERACTABLE_SUBFILTER_STORAGE_KEY, JSON.stringify(f)) } catch { /* ignore */ }
}

// Same "no natural single toggle" reasoning as Interactables above, mirrored
// for the Decorations group (environments/animals/fxs).
type DecorationSubFilterState = Record<DecorationSubcategory, boolean>

const DECORATION_SUBFILTER_STORAGE_KEY = 'oe-map-grid-decoration-subfilter'

function loadDecorationSubFilter(): DecorationSubFilterState {
  const fallback = Object.fromEntries(
    DECORATION_SUBCATEGORY_ORDER.map((c) => [c, true]),
  ) as DecorationSubFilterState
  try {
    const raw = localStorage.getItem(DECORATION_SUBFILTER_STORAGE_KEY)
    if (raw) return { ...fallback, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return fallback
}

function saveDecorationSubFilter(f: DecorationSubFilterState): void {
  try { localStorage.setItem(DECORATION_SUBFILTER_STORAGE_KEY, JSON.stringify(f)) } catch { /* ignore */ }
}

// Same idea for the Spawners group: one entry per spawner type (city-spawner, random-hire, ...).
type SpawnerSubFilterState = Record<SpawnerSubcategory, boolean>

const SPAWNER_SUBFILTER_STORAGE_KEY = 'oe-map-grid-spawner-subfilter'

function loadSpawnerSubFilter(): SpawnerSubFilterState {
  const fallback = Object.fromEntries(
    SPAWNER_SUBCATEGORY_ORDER.map((c) => [c, true]),
  ) as SpawnerSubFilterState
  try {
    const raw = localStorage.getItem(SPAWNER_SUBFILTER_STORAGE_KEY)
    if (raw) return { ...fallback, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return fallback
}

function saveSpawnerSubFilter(f: SpawnerSubFilterState): void {
  try { localStorage.setItem(SPAWNER_SUBFILTER_STORAGE_KEY, JSON.stringify(f)) } catch { /* ignore */ }
}

// ─── Transform ────────────────────────────────────────────────────────────────

interface Transform { x: number; y: number; scale: number }

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Pop the cell-info column into its own Tauri window (issue #125). No-op/absent on web. */
  onUndock?: () => void
  /** True while the cell-info column is already undocked — shows a placeholder instead. */
  undocked?: boolean
}

/** The player number drawn over a spawner or a random hero on the map. */
const mapBadgeOwner = (o: PlacedObject): number | undefined =>
  o.spawnerInfo?.owner ?? (o.sid === 'random-hero' && o.owner !== undefined && o.owner > 0 ? o.owner : undefined)

/** Objects placed one at a time by a click (no brush, rectangle or bucket): the
 *  player-start spawners and the random hero. */
const isSingleTileSid = (sid: string | null): boolean =>
  sid === 'city-spawner' || sid === 'hero-spawner' || sid === 'random-hero'


export default function MapGridDialog({ open, onOpenChange, onUndock, undocked }: Props) {
  const { t } = useTranslation()
  const context = useMapContextStore((s) => s.context)
  const catalog = useCatalogStore((s) => s.catalog)
  const scenario = useScenarioStore((s) => s.scenario)
  const localization = useScenarioStore((s) => s.localization)
  const dialogs = useScenarioStore((s) => s.dialogs)
  const addQuest = useScenarioStore((s) => s.addQuest)
  const updateQuest = useScenarioStore((s) => s.updateQuest)
  const addSubQuest = useScenarioStore((s) => s.addSubQuest)
  const addTrigger = useScenarioStore((s) => s.addTrigger)
  const setScenarioSelection = useScenarioStore((s) => s.setSelection)
  const requestSubjectFirst = useViewBridgeStore((s) => s.requestSubjectFirst)
  const pendingPick = useViewBridgeStore((s) => s.pendingPick)
  const resolvePick = useViewBridgeStore((s) => s.resolvePick)
  const cancelPick = useViewBridgeStore((s) => s.cancelPick)
  const [pickHint, setPickHint] = useState<string | null>(null)
  useEffect(() => { setPickHint(null) }, [pendingPick])
  // 'node' picks confirm before applying — unlike mapEntity/hero picks
  // (unambiguous single click), a node click could easily be a stray
  // misclick on the wrong tile, and there's no visual "undo" once the
  // sentence text has already changed on the card.
  const [nodeConfirm, setNodeConfirm] = useState<number | null>(null)
  useEffect(() => { setNodeConfirm(null) }, [pendingPick])
  const entities = context?.entities ?? []

  const sizeX = context?.sizeX ?? 0
  const sizeZ = context?.sizeZ ?? 0
  const placedObjects = context?.placedObjects ?? []
  const tilesMap = context?.tilesMap ?? []
  const waterMap = context?.waterMap ?? []
  const levelsMap = context?.levelsMap ?? []
  const climbsMap = context?.climbsMap ?? []
  const roadsMap = context?.roadsMap ?? []
  const customAreasPainting = context?.customAreasPainting ?? []
  const riverNodes = context?.riverNodes ?? EMPTY_MAP

  // issue #195 follow-up: every edit applies directly to the in-memory
  // document (useMapDocumentStore) and commits immediately — no staging
  // buffer, no separate Save step, matching Tiled/Photoshop/GIMP's "the
  // canvas always shows the true live result" model. This one wrapper
  // replaces every tool's old stage*/save* pair: same try/catch + logError
  // convention every individual handler already used, just called
  // synchronously at the moment of the edit instead of on a later Save
  // click. Returns the id an 'addObject'/'addMarker' edit allocated, or
  // undefined (both for every other kind, and if the edit failed).
  const applyEdit = useCallback((edit: MapSaveEdit, failureLabel: string): number | undefined => {
    try {
      // With a selection area, paint edits keep only what lies inside it (the same filter every tool's preview already uses).
      const limited = restrictEditToArea(edit)
      if (!limited) return undefined
      return useMapDocumentStore.getState().applyEdit(limited)
    } catch (e) {
      logError(`Failed to ${failureLabel}: ${e instanceof Error ? e.message : String(e)}`)
      return undefined
    }
  }, [])

  // Browse/Paint mode toggle (issue #193 Phase 1) — swaps the second header
  // row between the filter-pill row (Browse, always available) and the
  // relocated Paint Terrain/Objects tools (Paint, edit-capable maps only).
  // Deliberately local/ephemeral state, not persisted — resets to Browse on
  // reopen, same as every other in-progress tool state in this dialog
  // (paintBiome, placingSid, etc.).
  // Paint is the working mode; without write access (web build) there is nothing to paint with, so Browse stays the start.
  const [gridMode, setGridMode] = useState<'browse' | 'paint'>(isTauri() ? 'paint' : 'browse')

  const [filter, setFilter] = useState<GridFilterState>(loadGridFilter)
  const toggleGroup = (g: GridGroup) => {
    setFilter((prev) => {
      const next = { ...prev, [g]: !prev[g] }
      saveGridFilter(next)
      return next
    })
  }

  const [entitySidsOnly, setEntitySidsOnly] = useState<boolean>(loadEntitySidsOnly)
  const toggleEntitySidsOnly = () => {
    setEntitySidsOnly((prev) => {
      const next = !prev
      saveEntitySidsOnly(next)
      return next
    })
  }

  const [interactableSubFilter, setInteractableSubFilter] = useState<InteractableSubFilterState>(
    loadInteractableSubFilter,
  )
  const toggleInteractableSubcategory = (c: InteractableSubcategory) => {
    setInteractableSubFilter((prev) => {
      const next = { ...prev, [c]: !prev[c] }
      saveInteractableSubFilter(next)
      return next
    })
  }
  const setAllInteractableSubcategories = (value: boolean) => {
    const next = Object.fromEntries(
      INTERACTABLE_SUBCATEGORY_ORDER.map((c) => [c, value]),
    ) as InteractableSubFilterState
    setInteractableSubFilter(next)
    saveInteractableSubFilter(next)
  }

  const [spawnerSubFilter, setSpawnerSubFilter] = useState<SpawnerSubFilterState>(loadSpawnerSubFilter)
  const toggleSpawnerSubcategory = (c: SpawnerSubcategory) => {
    setSpawnerSubFilter((prev) => {
      const next = { ...prev, [c]: !prev[c] }
      saveSpawnerSubFilter(next)
      return next
    })
  }
  const setAllSpawnerSubcategories = (value: boolean) => {
    const next = Object.fromEntries(
      SPAWNER_SUBCATEGORY_ORDER.map((c) => [c, value]),
    ) as SpawnerSubFilterState
    setSpawnerSubFilter(next)
    saveSpawnerSubFilter(next)
  }

  const [decorationSubFilter, setDecorationSubFilter] = useState<DecorationSubFilterState>(
    loadDecorationSubFilter,
  )
  const toggleDecorationSubcategory = (c: DecorationSubcategory) => {
    setDecorationSubFilter((prev) => {
      const next = { ...prev, [c]: !prev[c] }
      saveDecorationSubFilter(next)
      return next
    })
  }
  const setAllDecorationSubcategories = (value: boolean) => {
    const next = Object.fromEntries(
      DECORATION_SUBCATEGORY_ORDER.map((c) => [c, value]),
    ) as DecorationSubFilterState
    setDecorationSubFilter(next)
    saveDecorationSubFilter(next)
  }

  // Every header pill back on, all three sub-category dropdowns fully ticked, "Entity SIDs only" off.
  const resetAllFilters = () => {
    const allOn = Object.fromEntries(GRID_GROUP_ORDER.map((g) => [g, true])) as GridFilterState
    setFilter(allOn)
    saveGridFilter(allOn)
    setAllInteractableSubcategories(true)
    setAllSpawnerSubcategories(true)
    setAllDecorationSubcategories(true)
    setEntitySidsOnly(false)
    saveEntitySidsOnly(false)
  }

  // ── Search (issue #130) — matches sid/entitySid/displayName, highlights
  // every matching tile. Deliberately separate from `highlightedNode` (the
  // single pulsing portal-connection marker): one is exactly one node with
  // a "look here" pulse, the other can be many nodes and needs to stay
  // legible as a set, not pulse in unison.
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchMatchedItems = useMemo(() => {
    const terms = parseSearchQuery(searchQuery)
    if (terms.include.length === 0) return []
    return placedObjects.filter((item) => matchesSearch([item.sid, item.entitySid, item.displayName], terms))
  }, [placedObjects, searchQuery])
  const searchMatchedNodes = useMemo(() => new Set(searchMatchedItems.map((item) => item.node)), [searchMatchedItems])

  const [settings, setSettings] = useState(loadMapGridSettings)
  // How finely each layer is drawn (draw-quality.ts). Below iconFromPx on-screen pixels per tile icons aren't legible: canvas swatches only.
  const quality = useMemo(() => resolveDrawQuality(settings.drawQuality, settings.drawQualityCustom), [settings.drawQuality, settings.drawQualityCustom])
  // Always show objects: no zoom-out limit, so icons never give way to the swatches.
  const iconLodPx = settings.alwaysShowObjects ? 0 : quality.objects.iconFromPx
  // Subscribing makes the grid redraw as a render job adds images; hasObjectRender/objectRender read the same store.
  const renderIndex = useObjectRenderStore((s) => s.index)
  const updateSettings = (next: typeof settings) => {
    setSettings(next)
    saveMapGridSettings(next)
  }

  // Optional background reference image (session-only — see MapGridSettings.backgroundImageVisible's own doc comment for why the image bytes themselves are never
  // persisted, only the toggle/opacity). Lives in a store so "Map from image" can set it; it is dropped when another map is loaded.
  const backgroundImageUrl = useBackgroundImageStore((st) => st.url)
  const handleLoadBackgroundImage = async () => {
    const picked = await openImageFile()
    if (picked) useBackgroundImageStore.getState().setImage(picked.name, picked.buffer)
  }
  const handleRemoveBackgroundImage = () => useBackgroundImageStore.getState().clear()
  // A picture that just arrived (loaded here or by Map from image) is shown, even if the toggle was left off.
  useEffect(() => {
    if (backgroundImageUrl && !settings.backgroundImageVisible) updateSettings({ ...settings, backgroundImageVisible: true })
    // Only a new picture counts: switching the toggle off afterwards must stay off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backgroundImageUrl])

  // ── Tile index + per-tile primary pick (only for OCCUPIED tiles — a few
  // thousand at most, never the full sizeX*sizeZ space) ──────────────────────
  // issue #195 follow-up: every edit now applies straight to the in-memory
  // document and re-syncs `placedObjects` (via useMapContextStore)
  // immediately, so this reads the committed list directly — no staged/
  // pending merge layer needed anywhere anymore.
  const tileIndex = useMemo(
    () => buildTileIndex(placedObjects, catalog, sizeX, sizeZ),
    [placedObjects, catalog, sizeX, sizeZ],
  )

  // Real footprint cells per placed object (issue #167's multi-tile
  // rendering fix) — resolved once here and reused both for the multi-tile
  // icon bounding boxes below and (via resolveFootprintCells, the same
  // function buildTileIndex uses) so both agree on the exact same shape.
  const footprintCellsByKey = useMemo(() => {
    const map = new Map<string, FootprintCell[]>()
    for (const obj of placedObjects) {
      if (obj.type === 2) continue
      map.set(obj.key, resolveFootprintCells(obj, catalog))
    }
    return map
  }, [placedObjects, catalog])

  const portalLines = useMemo(() => (settings.showPortalLinks ? buildPortalLines(placedObjects, footprintCellsByKey) : []), [settings.showPortalLinks, placedObjects, footprintCellsByKey])

  // The user's own arrangement of a tile's stack (info column), see stack-order.ts.
  const manualStacks = useStackOrderStore((s) => s.byNode)
  const sessionFromId = useStackOrderStore((s) => s.sessionFromId)

  // Objects the eraser has swept over in the stroke still being held. They are hidden at once so the erasing is seen as it happens, and
  // deleted together on release (one undo step), see commitEraserStroke.
  const [erasedKeys, setErasedKeys] = useState<Set<string>>(new Set())
  // Road and river tiles under the eraser's stroke so far: hidden while the stroke runs, deleted when it ends (like the objects in erasedKeys).
  const [erasedLine, setErasedLine] = useState<Set<number>>(new Set())

  // Whether one object is drawn under the current filters. Each object on a stacked tile is judged on its own, so hiding the trees
  // shows the mine under one instead of an empty tile.
  const passesFilters = useCallback((item: PlacedObject): boolean => {
    const group = groupOf(item, catalog)
    if (!group || !filter[group]) return false
    if (group === 'interactables' && !interactableSubFilter[resolveInteractableSubcategory(item.sid)]) return false
    if (group === 'spawners' && isSpawnerSubcategory(item.sid) && !spawnerSubFilter[item.sid]) return false
    if (group === 'decorations') {
      const category = findMapObject(catalog, item.sid)?.category
      if (!decorationSubFilter[resolveDecorationSubcategory(item.sid, category)]) return false
    }
    return true
  }, [catalog, filter, interactableSubFilter, spawnerSubFilter, decorationSubFilter])
  const isShown = useCallback((item: PlacedObject) => !erasedKeys.has(item.key) && passesFilters(item), [passesFilters, erasedKeys])

  const { primaryByNode, underlayByNode, stackByNode, pickByKey } = useMemo(() => {
    const map = new Map<number, { primary: PlacedObject; group: GridGroup; count: number }>()
    /** Every drawn object of a tile, top of the stack first. */
    const stacks = new Map<number, PrimaryPick[]>()
    /** An object registered on several tiles (a mountain) keeps the pick of the first one met. */
    const byKey = new Map<string, PrimaryPick>()
    // What lies under an object drawn as a transparent bundled image: the best other item on the
    // same tile, so e.g. grass decorations stay visible behind a mine instead of only terrain.
    const underlay = new Map<number, { primary: PlacedObject; group: GridGroup; count: number }>()
    for (const [node, items] of tileIndex) {
      // issue #130: markers ("zones") are real, filterable items now — no
      // hard exclusion here anymore, just the per-group filter[] toggle.
      // "Entity SIDs only" is cross-cutting: untagged items are dropped
      // before picking a primary, so they neither render nor count.
      const candidates = entitySidsOnly ? items.filter((item) => item.entitySid?.trim()) : items
      const ordered = orderStack(candidates.filter(isShown), catalog, manualStacks[node])
      if (ordered.length === 0) continue
      const picks = ordered.map((item, i): PrimaryPick => ({ primary: item, group: groupOf(item, catalog)!, count: i === 0 ? candidates.length : 1 }))
      const top = picks[0]
      stacks.set(node, picks)
      for (const p of picks) if (!byKey.has(p.primary.key)) byKey.set(p.primary.key, p)
      map.set(node, top)
      if (settings.iconImagesEnabled && hasObjectRender(renderSidFor(top.primary))) {
        const below = picks.find((p) => p !== top && !hasObjectRender(renderSidFor(p.primary)))
        if (below) underlay.set(node, { ...below, count: 1 }) // the top object already shows the stack count
      }
    }
    return { primaryByNode: map, underlayByNode: underlay, stackByNode: stacks, pickByKey: byKey }
  }, [tileIndex, catalog, isShown, manualStacks, entitySidsOnly, settings.iconImagesEnabled, renderIndex])

  // Blocked-tile ("passability") overlay — object footprints + elevation walls + water (src/lib/map-grid/passability.ts).
  // The footprints and the green entrance tiles follow the filter pills (and "Entity SIDs only"), so hidden objects stop blocking in the overlay; elevation and
  // water always count. `blockedFiltered` tells the toolbar button to warn that the overlay is no longer the real passability.
  // Objects being erased are not excluded here, so a stroke does not rebuild the set.
  const { objectsForBlocked, blockedFiltered } = useMemo(() => {
    const kept = placedObjects.filter((o) => o.type !== 0 || (passesFilters(o) && (!entitySidsOnly || !!o.entitySid?.trim())))
    return { objectsForBlocked: kept, blockedFiltered: kept.length < placedObjects.length }
  }, [placedObjects, passesFilters, entitySidsOnly])
  // Hero reach overlay: what a level-1 hero can walk to from each start (off until the Reach button is pressed).
  const reachSettings = useReachStore((s) => s.settings)
  const updateReach = useReachStore((s) => s.update)
  const { data: reach, computing: reachComputing } = useHeroReach(reachSettings.enabled ? context : null)
  const blockedTileSet = useMemo(
    () => buildBlockedTileSet({ sizeX, sizeZ, placedObjects: objectsForBlocked, levelsMap, climbsMap, waterMap }, catalog),
    [sizeX, sizeZ, objectsForBlocked, levelsMap, climbsMap, waterMap, catalog],
  )

  const entranceTileSet = useMemo(
    () => buildEntranceTileSet({ sizeX, sizeZ, placedObjects: objectsForBlocked }, catalog),
    [sizeX, sizeZ, objectsForBlocked, catalog],
  )

  // Player Areas — every distinct zone id currently painted, for the zone
  // picker popover's swatch list (see ToolButton block below).
  const existingZoneIds = useMemo(() => {
    const ids = new Set<number>()
    for (const v of customAreasPainting) if (v !== 0) ids.add(v)
    return [...ids].sort((a, b) => a - b)
  }, [customAreasPainting])

  // Elevation tint (src/lib/map-grid/elevation-shading.ts) — a flat darker/
  // lighter fill over every level -1 / level 1 tile, independent of the
  // wall-vs-interior distinction the blocked-tile overlay uses.
  // elevationTintMap is declared further down, after paintLevelStaged exists
  // (issue #193 Phase 2 merges the in-progress Level stroke into it) — a
  // memo's dependency array can't forward-reference a binding declared
  // later in the component body.

  // Ramp/slope direction arrows (src/lib/map-grid/ramp-direction.ts) — folded
  // into the same "Elevation shading" toggle rather than a separate setting,
  // since it's the same underlying story (making levelsMap/climbsMap
  // visually legible) and this dialog already has a lot of toggles.
  // Declared here (rather than alongside the rest of the Ramp tool below)
  // so this memo — and the live-preview arrow rendering it drives, via the
  // EXISTING direction-arrow DOM layer, no new rendering code needed — can
  // reference it without a temporal-dead-zone error, same reasoning as
  // roadBrush's own early declaration above.
  const [paintRampStaged, setPaintRampStaged] = useState<Set<number>>(new Set())
  const rampDirectionMap = useMemo(() => {
    if (paintRampStaged.size === 0) return buildRampDirectionMap(sizeX, sizeZ, levelsMap, climbsMap)
    const merged = climbsMap.slice()
    for (const node of paintRampStaged) merged[node] = 1
    return buildRampDirectionMap(sizeX, sizeZ, levelsMap, merged)
  }, [sizeX, sizeZ, levelsMap, climbsMap, paintRampStaged])

  // ── Pan/zoom transform ──────────────────────────────────────────────────────
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, scale: 1 })
  // State-backed (not a plain ref): a parent that conditionally mounts this
  // view (AppShell) can defer this DOM node's mount arbitrarily, and a plain
  // useEffect here could fire before that resolves and never re-fire once it
  // does. A callback ref, by contrast, is invoked by React exactly when this
  // DOM node mounts, no matter how deeply that mount was deferred.
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null)
  const lastViewRef = useRef<ReactNode>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })

  // Panning is right-mouse-button only (button 2, as in GME) — left-button drag is
  // reserved for object move/paint below. Left-button-down still lands here
  // as the fallback when nothing else claims it (e.g. moveState active,
  // clicking a destination tile), so a plain click can still fall through;
  // it just never pans on button 0 (see the `button` check in
  // onPointerMove/onPointerUp).
  const dragRef = useRef<{ startX: number; startY: number; startTx: number; startTy: number; moved: boolean; button: number } | null>(null)
  // Drives the viewport's cursor while actively panning — dragRef alone
  // can't do this since it's a plain ref (mutating it doesn't re-render), and
  // the cursor should reflect "right button is held" immediately, not only
  // once the pan crosses the click/drag threshold.
  const [isPanning, setIsPanning] = useState(false)
  // Whether the last right-button gesture panned. The browser's contextmenu event comes after pointerup, when dragRef is already cleared,
  // so this is what keeps the end of a pan from also cancelling a placement (a plain right-click does that).
  const lastPanMovedRef = useRef(false)

  // Drag-to-move (issue #167 punch list "real drag-to-move v2") — a
  // pointerdown directly on an occupied tile's icon records the candidate
  // item here (not yet a move — same click-vs-drag threshold disambiguation
  // dragRef above uses for panning). Crossing CLICK_DRAG_THRESHOLD_PX in
  // onPointerMove is what actually calls startMove and begins live-updating
  // moveState.node under the cursor; releasing without crossing it lets the
  // pointerup's native click reach the icon's own onClick (plain select),
  // completely unchanged from before this feature existed.
  const moveDragRef = useRef<{ item: PlacedObject; startX: number; startY: number; moved: boolean } | null>(null)
  // Dragging the Select tool's selection: a press on a selected object grabs the whole selection, which moves as one object by the tile offset of the cursor
  // (dx, dz) and commits on release as one undo step. The state mirrors the ref so the preview redraws.
  const groupMoveRef = useRef<{ anchor: number; startX: number; startY: number; moved: boolean; dx: number; dz: number } | null>(null)
  const [groupDelta, setGroupDelta] = useState<{ dx: number; dz: number } | null>(null)

  // Drag-to-rotate — pointerdown just outside the selected object's
  // footprint (the ROTATE_HANDLE_MARGIN_PX ring, where the cursor already
  // switched to ROTATE_CURSOR_CSS) arms this instead of a move-drag or pan.
  // centerX/centerY are the footprint's screen-space center at drag start;
  // accumAngle tracks how far around that center the pointer has swept
  // since the last committed 90deg step (stepRotate is called immediately
  // per step, same "apply immediately" convention as click/arrow-key move).
  const rotateDragRef = useRef<{ item: PlacedObject; centerX: number; centerY: number; lastAngle: number; accumAngle: number; rotation: number } | null>(null)
  const [isRotateHover, setIsRotateHover] = useState(false)

  // Drag-to-paint-objects — mirrors moveDragRef's shape, kept separate so a
  // right-mouse pan mid-placingSid can't be misread as a paint stroke (see
  // onPointerDown's button dispatch). Below CLICK_DRAG_THRESHOLD_PX, releasing
  // still falls through to the single-placement click in onPointerUp.
  const paintObjectDragRef = useRef<{ startX: number; startY: number; moved: boolean } | null>(null)

  // In-progress object-paint drag stroke — purely transient (cleared the
  // instant the gesture ends and commits via applyEdit; never held across a
  // tool switch, unlike this session's earlier staging-buffer design).
  // Declared up here, ahead of both its own preview-canvas effect and the
  // "Place object" section below that populates it, since a dependency
  // array (unlike a plain closure reference inside a handler body) is
  // evaluated at this render's hook-call time, not deferred until later —
  // so it needs the binding to already exist by then.
  const [paintObjectStaged, setPaintObjectStaged] = useState<Map<number, string>>(new Map())

  // ── Paint terrain (issue #167 Phase D) ──────────────────────────────────
  // Repaints tilesMap's biome only — never touches objects[]/squads[]/
  // markers[]/any objectsProperties.* table (a different top-level array
  // entirely), so by construction this can't affect a placed object. One
  // tool active at a time: activating this stops Place/the object browser
  // (below), and picking a sid to place stops this (see stopPainting call
  // sites). A whole drag stroke accumulates into one in-memory batch,
  // applied to the document (issue #195 follow-up: useMapDocumentStore) the
  // instant the drag ends — one applyEdit call per stroke, not one per tile
  // dragged over, same batching Save always had, just no separate manual
  // Save click anymore. Declared this early (ahead of onPointerDown/Move/Up
  // and the paint-preview canvas effect below, which both reference it) to
  // avoid a temporal-dead-zone reference.
  const [paintBiome, setPaintBiome] = useState<BiomeId | null>(null)
  // Terrain bucket-fill (issue #193 Phase 3) — an alternate click-to-flood-
  // fill interaction for the same Terrain tool, reusing floodFillRegion the
  // same way Water does. Freehand (drag-stroke) stays the default, matching
  // today's existing behavior unchanged. issue #205: the same Bucket mode
  // (and its underlying flood-fill) is also offered for Level/Obstacles/
  // Trees, each with its own independent toggle — a user filling in a lake
  // basin's level, say, wants that without also being in Terrain's bucket
  // mode.
  const [terrainBucketMode, setTerrainBucketMode] = useState(false)
  const [levelBucketMode, setLevelBucketMode] = useState(false)
  const [obstacleBucketMode, setObstacleBucketMode] = useState(false)
  const [treeBucketMode, setTreeBucketMode] = useState(false)
  // Objects tool (Place object) gets the same Brush/Bucket/Rectangle/Size
  // parity as Terrain/Level/Obstacles/Trees — placing a fixed sid across an
  // area is otherwise identical to those, just always the one chosen sid
  // rather than a sampled/scattered pick. Bucket here means "stamp this sid
  // on every tile in the contiguous same-terrain region" (bucketFillRegion),
  // fed through the same commitObjectPaintStroke a freehand/Rectangle stroke
  // already uses.
  const [objectsBucketMode, setObjectsBucketMode] = useState(false)

  // ── Player Areas (color-coded per-player zone painting) — same
  // freehand/Bucket/Rectangle shape as Terrain above, targeting
  // customAreasPainting instead of tilesMap. `paintZone` is the active zone
  // id being painted (null = tool inactive), distinct from "Zones"
  // (placingZoneSid below) which is an unrelated marker/trigger-zone
  // feature.
  const [paintZone, setPaintZone] = useState<number | null>(null)
  // Painting Player Areas while "Player Areas fill" is off in the settings shows nothing, which looks like a broken tool: a banner says
  // so and offers to turn it on. "Don't show again" is remembered; the X only hides it until the next time the tool is started.
  const PLAYER_AREAS_BANNER_KEY = 'oe:hide-player-areas-banner'
  const [neverShowPlayerAreasBanner, setNeverShowPlayerAreasBanner] = useState(() => {
    try { return localStorage.getItem(PLAYER_AREAS_BANNER_KEY) === '1' } catch { return false }
  })
  const [playerAreasBannerClosed, setPlayerAreasBannerClosed] = useState(false)
  // Auto-paint (auto-player-areas.ts): the Player Areas tool has a button for it, a banner offers it when the map has 2+ player cities and no areas yet.
  // "Don't show again" is remembered; the X only hides the banner for this session.
  const AUTO_AREAS_BANNER_KEY = 'oe:hide-auto-areas-banner'
  const [neverShowAutoAreasBanner, setNeverShowAutoAreasBanner] = useState(() => {
    try { return localStorage.getItem(AUTO_AREAS_BANNER_KEY) === '1' } catch { return false }
  })
  const [autoAreasBannerClosed, setAutoAreasBannerClosed] = useState(false)
  const [autoAreasConfirmOpen, setAutoAreasConfirmOpen] = useState(false)
  const playerCityCount = useMemo(() => (context ? playerCities(context).length : 0), [context])
  const hasAnyAreas = useMemo(() => customAreasPainting.some((id) => id !== 0), [customAreasPainting])
  const runAutoAreas = (): void => {
    if (hasAnyAreas) { setAutoAreasConfirmOpen(true); return }
    applyAutoPlayerAreas()
  }
  useEffect(() => {
    if (paintZone === null) setPlayerAreasBannerClosed(false)
  }, [paintZone])
  const [zoneBucketMode, setZoneBucketMode] = useState(false)
  const [paintZoneStaged, setPaintZoneStaged] = useState<Map<number, number>>(new Map())
  const zonePaintingRef = useRef(false)

  // Shared brush-size radius (issue #193 punch-list item, scoped in the
  // original plan but never wired up in any earlier phase) — applies to
  // every freehand per-tile brush (Terrain, Level, Obstacles). Not
  // meaningful for Water (click-to-flood-fill, not per-tile) or Bucket/
  // Rectangle modes (already their own explicit region shapes). Circular
  // brush shape, computed by src/lib/map-grid/brush.ts's tilesInRadius().
  const [brushRadius, setBrushRadius] = useState(1)

  // Disperse (0-1 fraction, stepped by 0.1 in the UI) — thins tilesInRadius'
  // own circular area rather than painting it solid: 0 (default, unchanged
  // behavior) keeps every tile, approaching 1 leaves only a sparse scatter
  // spread across the brush's area. Shared by every one of the same brush-
  // radius tools Size applies to (see tilesInRadius' own doc comment for
  // the deterministic-per-tile reasoning) — same convention as brushRadius
  // itself: one shared control, one shared piece of geometry.
  const [brushDisperse, setBrushDisperse] = useState(0)

  // ── Rectangle interaction mode (issue #193 Phase 4) — a shared toggle
  // applying uniformly to Terrain/Level/Water: drag a rectangle (live
  // outline preview, Shift=square, Alt=center from src/lib/map-grid/
  // rectangle.ts, matching Tiled's Rectangle tool), and every enclosed node
  // applies with the currently-active brush's value on release — the exact
  // same node-set-computation swap flood-fill already established, so this
  // needs no new write-path code, only a new way to compute which nodes get
  // edited. Terrain's own Bucket toggle is ignored while this is active
  // (checked first in onPointerDown) since a rectangle and a flood-fill are
  // two different selection shapes for the same "batch of nodes" concept.
  const [interactionMode, setInteractionMode] = useState<'freehand' | 'rectangle'>('freehand')
  const rectangleDragRef = useRef<{ tool: 'terrain' | 'level' | 'obstacles' | 'trees' | 'interactable' | 'squad' | 'eraser' | 'resource' | 'zone' | 'objects' | 'select' | 'beautify'; startX: number; startZ: number } | null>(null)
  const [rectanglePreview, setRectanglePreview] = useState<RectangleBounds | null>(null)
  // Shift (square) and Alt (from the centre) change a rectangle while it is dragged; the chip beside the rectangle shows them lit, and
  // pressing one without moving the mouse still updates it (the last pointer tile is kept for that).
  const [rectMods, setRectMods] = useState({ shift: false, alt: false })
  const rectPointerRef = useRef<{ x: number; z: number } | null>(null)
  // Select's shape: a rectangle, or a freehand loop (lasso) in tile-space floats.
  const [selectShape, setSelectShapeState] = useState<'rectangle' | 'lasso'>(() => {
    try { return localStorage.getItem(SELECT_SHAPE_KEY) === 'lasso' ? 'lasso' : 'rectangle' } catch { return 'rectangle' }
  })
  const setSelectShape = (shape: 'rectangle' | 'lasso') => {
    setSelectShapeState(shape)
    try { localStorage.setItem(SELECT_SHAPE_KEY, shape) } catch { /* not remembered */ }
  }
  const lassoRef = useRef<LassoPoint[] | null>(null)
  const [lassoPath, setLassoPath] = useState<LassoPoint[] | null>(null)

  const [obstacleBrushActive, setObstacleBrushActive] = useState(false)
  const obstacleDragRef = useRef<Set<number> | null>(null)
  // Obstacle brush settings (gear icon, left of Mode: Freehand/Rectangle) —
  // see ToolBrushSettingsPopover. mountainChance/poolChance feed directly
  // into sampleFuzzyObstacles's own options of the same name.
  const [obstacleMountainChance, setObstacleMountainChance] = useState(0.5)
  const [obstaclePoolChance, setObstaclePoolChance] = useState(0)
  // 0 = fully mixed across all biomes, 1 = only the biome painted on — same
  // meaning/inversion as treeBiomePurity below.
  const [obstacleBiomePurity, setObstacleBiomePurity] = useState(0.9)
  const [obstacleAllowHighContrast, setObstacleAllowHighContrast] = useState(false)

  // ── Trees brush — a dedicated copy of the Obstacle brush restricted to
  // tree_/pinetree_ entries only (buildTreePools, fuzzy-obstacle.ts), same
  // drag/sampling machinery, own settings popover (biome-mix slider only —
  // no mountain/pool concept for trees).
  const [treesActive, setTreesActive] = useState(false)
  const treeDragRef = useRef<Set<number> | null>(null)
  // 0 = fully mixed across all biomes, 1 = only the biome painted on —
  // inverted before being passed as sampleFuzzyObstacles's crossBiomeChance
  // (0 there means "always own biome", the opposite direction).
  const [treeBiomePurity, setTreeBiomePurity] = useState(0.9)
  const [treeAllowHighContrast, setTreeAllowHighContrast] = useState(false)
  // The Walkables brush (flower icon) is the Trees brush fed ground cover instead of trees: it shares the active flag, drag, bucket and
  // preview code, and only the pool and these two settings differ.
  const [treeKind, setTreeKind] = useState<'trees' | 'flowers' | 'vfx'>('trees')
  // The VFX brush (sparkle icon) is the same tool again: every painted tile gets the chosen effect instead of a sampled decoration.
  const [vfxKind, setVfxKind] = useState<VfxKind>('fog')
  const [fireflyIndex, setFireflyIndex] = useState(0)
  const [flowerBiomePurity, setFlowerBiomePurity] = useState(0.9)
  const [flowerAllowHighContrast, setFlowerAllowHighContrast] = useState(false)
  // Walkables brush: chance a placed walkable is actual grass (isGrassSid) instead of flowers/mushrooms.
  const [flowerGrassChance, setFlowerGrassChance] = useState(0.5)

  const [paintStaged, setPaintStaged] = useState<Map<number, BiomeId>>(new Map())
  const paintingRef = useRef(false)

  // ── Paint level (issue #193 Phase 2) — same freehand drag-stroke
  // in-progress-batch convention as Paint Terrain above, just targeting
  // levelsMap (-1/0/1) instead of tilesMap. Deliberately does not touch
  // climbsMap (ramp markers) — see paintLevelTiles' doc comment in
  // map-write.ts.
  const [levelBrush, setLevelBrush] = useState<-1 | 0 | 1 | null>(null)
  const [paintLevelStaged, setPaintLevelStaged] = useState<Map<number, -1 | 0 | 1>>(new Map())
  const levelPaintingRef = useRef(false)

  // ── Paint water (issue #193 Phase 2) — click-to-flood-fill, not a
  // freehand stroke: one click computes and immediately applies the whole
  // contiguous level -1 region with the chosen water type. Restricted to
  // level -1 only (issue #195 follow-up — user-requested; earlier real-map
  // surveys found a rare-but-real minority of shipped water at level 0, but
  // this editor no longer lets new water be painted there) — raising a
  // watered tile to 0/1 via the Level tool clears its water instead (see
  // paintLevelTiles in map-write.ts). No in-progress buffer needed at all
  // (unlike Terrain/Level/Objects) since there's no drag to accumulate —
  // the whole batch is known synchronously.
  const [waterBrush, setWaterBrush] = useState<number | null>(null)

  // ── Paint road — same freehand drag-stroke in-progress-batch convention
  // as Paint Level above, targeting roadsMap (0=none, 1=Dirt, 2=Stone —
  // see terrain-colors.ts's ROAD_TYPE_NAMES for the caveat on which id is
  // which). State declared here (rather than alongside stageRoadNode/
  // commitRoadStroke below) so applyRectangleFill above can reference
  // roadBrush without a temporal-dead-zone error, matching where
  // levelBrush/waterBrush are declared relative to it.
  const [roadBrush, setRoadBrush] = useState<1 | 2 | null>(null)
  const [paintRoadStaged, setPaintRoadStaged] = useState<Map<number, number>>(new Map())
  const roadPaintingRef = useRef(false)
  /** The last tile of the road stroke, so a fast drag that skips tiles is filled in. */
  const lastRoadNodeRef = useRef<number | null>(null)

  // Elevation tint, merged with any in-progress (not yet committed) Level
  // drag stroke — same merge-before-render pattern issue #195 Phase 1
  // established, so the preview during an active stroke looks identical to
  // what applying it will produce. blockedTileSet/rampDirectionMap
  // (declared above) deliberately stay committed-only — see
  // paintLevelTiles' climbsMap note in map-write.ts.
  const elevationTintMap = useMemo(() => {
    if (paintLevelStaged.size === 0) return buildElevationTintMap(levelsMap)
    const merged = levelsMap.slice()
    for (const [node, level] of paintLevelStaged) merged[node] = level
    return buildElevationTintMap(merged)
  }, [levelsMap, paintLevelStaged])
  // Water on the tiles an in-progress Level stroke has raised off -1. Committing clears that water (paintLevelTiles), so the preview shows the
  // ground under it (the tile's biome) right away instead of waiting for the release; the cliff pieces still only appear on release.
  const waterClearedByStroke = useMemo(
    () => [...paintLevelStaged].flatMap(([node, level]) => (level !== -1 && waterMap[node] ? [node] : [])),
    [paintLevelStaged, waterMap],
  )
  const stagedWaterMap = useMemo(() => {
    if (waterClearedByStroke.length === 0) return waterMap
    const next = waterMap.slice()
    for (const node of waterClearedByStroke) next[node] = 0
    return next
  }, [waterMap, waterClearedByStroke])

  // ── Fuzzy obstacle brush (issue #193 Phase 5) — a freehand drag (or a
  // Rectangle-mode selection, reusing the same drag machinery declared
  // above) accumulates a raw node set; on release the whole set is sampled
  // ONCE via sampleFuzzyObstacles (distance-from-center only makes sense
  // for a complete stroke, not incrementally per tile the way Terrain
  // paints) and applied immediately — a sampled obstacle IS just an object
  // placement, so this reuses the exact same 'paintObjects' edit kind
  // Objects already uses, no new write path.
  const fuzzyObstaclePools = useMemo(
    () => (catalog ? buildFuzzyObstaclePools(catalog.mapObjects) : null),
    [catalog],
  )
  // Pure sampling, shared by the live-preview recompute (every pointer
  // move — user-requested: nothing showed until release before this) and
  // the final commit, so what's on screen right before release is exactly
  // what gets applied, never a fresh unrelated re-roll.
  const sampleObstacleAdditions = useCallback((nodes: number[], decided?: ReadonlyMap<number, string | null>): { node: number; sid: string }[] => {
    if (!fuzzyObstaclePools || nodes.length === 0) return []
    const distances = computeFuzzyDistances(nodes, sizeX)
    if (decided) for (const n of decided.keys()) distances.delete(n)
    // Pools (pool_small etc.) only look right at a minimum brush size —
    // measured from the stroke's own bounding box so this works the same
    // whether it came from a freehand drag or a Rectangle selection. The
    // required minimum shrinks from 4x4 to 3x3 as obstaclePoolChance
    // increases (user-requested: "the higher the chance the smaller the
    // brush size can be, with a minimum of 3x3") — at chance 0 the minimum
    // is moot anyway since pools are never picked regardless.
    const { width, height } = computeStrokeBoundingSize(nodes, sizeX)
    const minPoolBrushSize = obstaclePoolChance >= 0.5 ? 3 : 4
    const poolsEligible = width >= minPoolBrushSize && height >= minPoolBrushSize
    return sampleFuzzyObstacles(distances, (n) => {
      const v = tilesMap[n]
      return v >= 1 && v <= 7 ? (v as BiomeId) : undefined
    }, fuzzyObstaclePools, {
      mountainChance: obstacleMountainChance,
      poolChance: poolsEligible ? obstaclePoolChance : 0,
      crossBiomeChance: 1 - obstacleBiomePurity,
      allowHighContrastBiomes: obstacleAllowHighContrast,
      walkableOnly: onFuzzyEdge,
    }).filter((a) => placeableInArea(a.sid, a.node))
  }, [fuzzyObstaclePools, sizeX, tilesMap, obstacleMountainChance, obstaclePoolChance, obstacleBiomePurity, obstacleAllowHighContrast])
  // The scattered trees, rocks and mountains get the catalog's own random-rotation rule at commit time (the preview icons look the same turned).
  const randomRotationSids = useMemo(() => new Set((catalog?.mapObjects ?? []).filter((o) => o.randomRotation).map((o) => o.id)), [catalog])
  const withScatterRotation = useCallback((additions: { node: number; sid: string }[]) =>
    additions.map((a) => ({ ...a, rotation: randomRotationSids.has(a.sid) ? randomDecorRotation(Math.random) : undefined })), [randomRotationSids])
  const [obstacleStaged, setObstacleStaged] = useState<{ node: number; sid: string }[]>([])
  // Per-stroke memory of what each tile got, so a growing stroke never re-rolls the tiles it already painted.
  const obstacleDecidedRef = useRef(new Map<number, string | null>())
  const previewObstacleStroke = useCallback((nodes: number[]) => {
    const decided = obstacleDecidedRef.current
    setObstacleStaged(mergeStrokeDecisions(decided, nodes, sampleObstacleAdditions(nodes, decided)))
  }, [sampleObstacleAdditions])
  // Rectangle mode's whole region is known synchronously on release, so it
  // passes `nodes` to sample fresh and apply immediately — the freehand
  // drag-then-release path calls this with no args, applying whatever the
  // last preview already computed.
  const commitObstacleStroke = useCallback((nodes?: number[]) => {
    const additions = nodes ? sampleObstacleAdditions(nodes) : obstacleStaged
    if (additions.length === 0) return
    applyEdit({ kind: 'paintObjects', additions: withScatterRotation(additions), deletions: [] }, 'scatter obstacles')
    obstacleDecidedRef.current.clear()
    setObstacleStaged([])
  }, [obstacleStaged, sampleObstacleAdditions, applyEdit])
  const stopObstaclePainting = () => {
    setObstacleBrushActive(false)
    obstacleDragRef.current = null
    obstacleDecidedRef.current.clear()
    setObstacleStaged((prev) => (prev.length ? [] : prev))
  }

  // ── Trees brush — see treesActive's own doc comment above. Same
  // sample-on-every-move-for-preview/commit-last-preview approach as
  // Obstacles, just fed buildTreePools' tree-only candidate pool and the
  // biome-purity slider (inverted into crossBiomeChance) instead of
  // mountain/pool chances.
  const treePools = useMemo(
    () => (catalog ? buildTreePools(catalog.mapObjects) : null),
    [catalog],
  )
  const walkablePools = useMemo(
    () => (catalog ? buildWalkablePools(catalog) : null),
    [catalog],
  )
  const sampleTreeAdditions = useCallback((nodes: number[], decided?: ReadonlyMap<number, string | null>): { node: number; sid: string }[] => {
    if (treeKind === 'vfx') {
      const sid = vfxSid(vfxKind, fireflyIndex)
      // A tile that already has this effect is skipped, so painting twice does not stack copies.
      return nodes
        .filter((n) => !decided?.has(n) && !stackByNode.get(n)?.some((p) => p.primary.sid === sid))
        .map((node) => ({ node, sid }))
        .filter((a) => placeableInArea(a.sid, a.node))
    }
    const pools = treeKind === 'flowers' ? walkablePools : treePools
    if (!pools || nodes.length === 0) return []
    const distances = computeFuzzyDistances(nodes, sizeX)
    if (decided) for (const n of decided.keys()) distances.delete(n)
    const sampled = sampleFuzzyObstacles(distances, (n) => {
      const v = tilesMap[n]
      return v >= 1 && v <= 7 ? (v as BiomeId) : undefined
    }, pools, treeKind === 'flowers'
      ? { crossBiomeChance: 1 - flowerBiomePurity, allowHighContrastBiomes: flowerAllowHighContrast, walkableOnly: onFuzzyEdge }
      : { crossBiomeChance: 1 - treeBiomePurity, allowHighContrastBiomes: treeAllowHighContrast, walkableOnly: onFuzzyEdge })
    return (treeKind === 'flowers' ? rebalanceGrass(sampled, pools, flowerGrassChance) : sampled).filter((a) => placeableInArea(a.sid, a.node))
  }, [treeKind, vfxKind, fireflyIndex, stackByNode, treePools, walkablePools, sizeX, tilesMap, treeBiomePurity, treeAllowHighContrast, flowerBiomePurity, flowerAllowHighContrast, flowerGrassChance])
  const [treeStaged, setTreeStaged] = useState<{ node: number; sid: string }[]>([])
  const treeDecidedRef = useRef(new Map<number, string | null>())
  const previewTreeStroke = useCallback((nodes: number[]) => {
    const decided = treeDecidedRef.current
    setTreeStaged(mergeStrokeDecisions(decided, nodes, sampleTreeAdditions(nodes, decided)))
  }, [sampleTreeAdditions])
  const commitTreeStroke = useCallback((nodes?: number[]) => {
    const additions = nodes ? sampleTreeAdditions(nodes) : treeStaged
    if (additions.length === 0) return
    applyEdit({ kind: 'paintObjects', additions: withScatterRotation(additions), deletions: [] }, treeKind === 'flowers' ? 'scatter walkables' : treeKind === 'vfx' ? 'paint vfx' : 'scatter trees')
    treeDecidedRef.current.clear()
    setTreeStaged([])
  }, [treeStaged, sampleTreeAdditions, applyEdit, treeKind])
  const stopTreePainting = () => {
    setTreesActive(false)
    treeDragRef.current = null
    treeDecidedRef.current.clear()
    setTreeStaged((prev) => (prev.length ? [] : prev))
  }

  // ── Eraser (issue #195 follow-up) — deletes non-terrain content (objects/
  // units/zones/rivers/roads/ramps) under the brush, same freehand
  // (brush-radius, via eraserDragRef mirroring obstacleDragRef above) or
  // Rectangle-mode selection every other paint tool already offers. Never
  // touches tilesMap/levelsMap/waterMap. Applies immediately on stroke
  // release, same as every other brush tool here (no extra confirmation
  // step, unlike the single-object Delete tool in the info panel — Ctrl+Z
  // covers an eraser mistake same as any other edit).
  const [eraserActive, setEraserActive] = useState(false)
  // ── Beautify tool: brush / rectangle / bucket pick tiles, and on release the generator's cosmetic rules run on them (rmg/beautify-area.ts).
  const [beautifyActive, setBeautifyActive] = useState(false)
  const [beautifyBucketMode, setBeautifyBucketMode] = useState(false)
  const beautifyDragRef = useRef<Set<number> | null>(null)
  const [beautifyStroke, setBeautifyStroke] = useState<number[]>([])
  useEffect(() => { if (!beautifyActive) { beautifyDragRef.current = null; setBeautifyStroke((prev) => (prev.length ? [] : prev)) } }, [beautifyActive])
  const stopBeautifyTool = () => { setBeautifyActive(false); beautifyDragRef.current = null; setBeautifyStroke([]) }
  // ── Select / copy / paste of objects (see map-grid/clipboard.ts). 'select' picks objects (click, Ctrl+click, rectangle), 'paste' lets the copied
  // area follow the cursor until Esc. Ends whenever another tool starts (effect further down).
  const [copyMode, setCopyMode] = useState<'off' | 'select' | 'paste'>('off')
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [pasteAnchor, setPasteAnchor] = useState<{ x: number; z: number } | null>(null)
  const [copyNote, setCopyNote] = useState<string | null>(null)
  // The library prefab being pasted (its name shows in the paste bar); null for a fresh copy.
  const [pasteName, setPasteName] = useState<string | null>(null)
  const clipboard = useMapGridStore((s) => s.clipboard)
  const setClipboard = useMapGridStore((s) => s.setClipboard)
  // The selection area painting is limited to. A mask made for another map size is ignored.
  const storedMask = useMapDocumentStore((s) => s.selectionMask)
  const setSelectionMask = useMapDocumentStore((s) => s.setSelectionMask)
  const fuzzyEdge = useMapGridStore((s) => s.fuzzyEdge)
  const fuzzyEdgeWidth = useMapGridStore((s) => s.fuzzyEdgeWidth)
  const setFuzzyEdge = useMapGridStore((s) => s.setFuzzyEdge)
  const areaMask = storedMask && storedMask.length === sizeX * sizeZ ? storedMask : null
  const catalogRef = useRef(catalog)
  catalogRef.current = catalog
  const areaCount = useMemo(() => (areaMask ? maskCount(areaMask) : 0), [areaMask])
  /** Selected tiles that are within the fuzzy edge's width of the area's border (object tools place only walkable objects there). */
  const areaEdge = useMemo(() => (areaMask && fuzzyEdge ? edgeBand(areaMask, sizeX, sizeZ, fuzzyEdgeWidth) : null), [areaMask, fuzzyEdge, fuzzyEdgeWidth, sizeX, sizeZ])
  // The outline as one SVG path in the map's own pixels (the zoomed content div scales it).
  const areaOutlinePath = useMemo(() => (areaMask ? maskOutlinePath(areaMask, sizeX, sizeZ, BASE_CELL_PX) : ''), [areaMask, sizeX, sizeZ])
  // The tools' callbacks outlive a render, so they read the area through a ref.
  const areaRef = useRef<{ mask: Uint8Array; edge: Uint8Array | null; sizeX: number; sizeZ: number } | null>(null)
  areaRef.current = areaMask ? { mask: areaMask, edge: areaEdge, sizeX, sizeZ } : null
  const onFuzzyEdge = (node: number): boolean => areaRef.current?.edge?.[node] === 1
  const limitToArea = (nodes: number[]): number[] => filterNodes(nodes, areaRef.current?.mask ?? null)
  const inArea = (node: number): boolean => !areaRef.current || areaRef.current.mask[node] === 1
  /** Whether this object may be painted here: inside the area, and on the fuzzy edge only if nothing of it blocks. */
  const placeableInArea = (sid: string, node: number, rotation?: number): boolean => {
    const area = areaRef.current
    return !area || placementAllowed(sid, node, rotation, area, area.sizeX, area.sizeZ, catalogRef.current)
  }
  function restrictEditToArea(edit: MapSaveEdit): MapSaveEdit | null {
    const area = areaRef.current
    if (!area) return edit
    switch (edit.kind) {
      case 'paintTerrain': case 'paintLevel': case 'paintWater': case 'paintRoad': case 'paintClimb': case 'paintZone': case 'paintRiver': {
        const changes = (edit.changes as { node: number }[]).filter((c) => area.mask[c.node] === 1)
        return changes.length > 0 ? ({ ...edit, changes } as MapSaveEdit) : null
      }
      case 'paintObjects': {
        const additions = edit.additions.filter((a) => placeableInArea(a.sid, a.node, a.rotation))
        return additions.length > 0 ? { ...edit, additions } : null
      }
      case 'addObject': return (edit.entityType === 0 ? placeableInArea(edit.sid, edit.node, edit.rotation) : inArea(edit.node)) ? edit : null
      case 'addMarker': return inArea(edit.node) ? edit : null
      default: return edit
    }
  }
  const growArea = (nodes: number[], mode: 'replace' | 'add' | 'subtract') => setSelectionMask(combineMask(areaMask, maskFromNodes(nodes, sizeX * sizeZ), mode))
  const deselectArea = () => setSelectionMask(null)
  const invertArea = () => setSelectionMask(areaMask ? invertMask(areaMask) : null)
  const eraserDragRef = useRef<Set<number> | null>(null)
  const stopEraser = () => { setEraserActive(false); setErasedKeys((prev) => (prev.size ? new Set() : prev)); setErasedLine((prev) => (prev.size ? new Set() : prev)) }
  // The tile index registers an object on every footprint cell, the same overlap rule commitEraserStroke deletes by.
  const hideErasedAt = useCallback((tiles: number[]) => {
    const lines = tiles.filter((n) => (roadsMap[n] ?? 0) !== 0 || riverNodes.has(n))
    if (lines.length > 0) setErasedLine((prev) => (lines.every((n) => prev.has(n)) ? prev : new Set([...prev, ...lines])))
    setErasedKeys((prev) => {
      let next: Set<string> | null = null
      for (const n of tiles) {
        for (const item of tileIndex.get(n) ?? []) {
          if (prev.has(item.key) || next?.has(item.key)) continue
          next ??= new Set(prev)
          next.add(item.key)
        }
      }
      return next ?? prev
    })
  }, [tileIndex, roadsMap, riverNodes])
  const commitEraserStroke = useCallback((nodes: number[]) => {
    setErasedKeys(new Set())
    setErasedLine(new Set())
    if (nodes.length === 0) return
    const erased = new Set(nodes)
    // Match by footprint overlap (resolveFootprintCells — the same function
    // click/hover selection already uses), not just an object's own anchor
    // node, so erasing part of a multi-tile mountain/building removes it
    // even if its anchor sits just outside the brushed area. Markers/squads
    // have no footprint template and resolve to their own single node.
    const targets: { entityType: 0 | 1 | 2; entityId: number }[] = []
    for (const obj of placedObjects) {
      const cells = resolveFootprintCells(obj, catalog)
      if (cells.some((c) => erased.has(c.z * sizeX + c.x))) {
        targets.push({ entityType: obj.type, entityId: obj.id })
      }
    }
    for (const { entityType, entityId } of targets) {
      applyEdit({ kind: 'deleteObject', entityType, entityId }, 'erase object')
    }
    // Also deletes any river node under the brush (reuses the same tool
    // rather than a bespoke river-eraser) — the surviving neighbors of a
    // deleted node need their own `s` re-derived too (e.g. a straight line
    // losing one end becomes a point), same reclassification computeShapeChanges
    // does for a newly-painted stroke in commitRiverStroke below.
    const erasedRiverNodes = nodes.filter((n) => riverNodes.has(n))
    if (erasedRiverNodes.length > 0) {
      const survivingSet = new Set(riverNodes.keys())
      for (const n of erasedRiverNodes) survivingSet.delete(n)
      const affected: number[] = []
      for (const n of erasedRiverNodes) {
        const x = n % sizeX
        const z = Math.floor(n / sizeX)
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx
          const nz = z + dz
          if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
          affected.push(nz * sizeX + nx)
        }
      }
      const changes = computeShapeChanges(affected, survivingSet, sizeX, sizeZ)
      applyEdit({ kind: 'paintRiver', changes, deletions: erasedRiverNodes }, 'erase river')
    }
      // Also clears any road tile under the brush — same reuse-the-tool
      // convention as rivers above.
      const erasedRoadNodes = nodes.filter((n) => (roadsMap[n] ?? 0) !== 0)
      if (erasedRoadNodes.length > 0) {
          applyEdit({ kind: 'paintRoad', changes: erasedRoadNodes.map((n) => ({ node: n, roadId: 0 })) }, 'erase road')
      }
      // Also clears any ramp (climbsMap) tile under the brush — same
      // reuse-the-tool convention as rivers/roads above, since Ramp itself
      // has no eraser of its own (single-tile-only, no Bucket/Rectangle).
      const erasedRampNodes = nodes.filter((n) => (climbsMap[n] ?? 0) !== 0)
      if (erasedRampNodes.length > 0) {
          applyEdit({ kind: 'paintClimb', changes: erasedRampNodes.map((n) => ({ node: n, climb: 0 as const })) }, 'erase ramp')
      }
  }, [placedObjects, catalog, sizeX, sizeZ, riverNodes, roadsMap, climbsMap, applyEdit])

  const stopPainting = () => {
    setPaintBiome(null)
    setPaintStaged((prev) => (prev.size ? new Map() : prev))
  }
  // Accumulates the in-progress stroke locally (for live preview) — see
  // commitPaintStroke below (called from onPointerUp) for where this
  // actually applies to the document.
  const stagePaintNode = useCallback((node: number, biomeId: BiomeId) => {
    const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
    if (tiles.every((n) => paintStaged.get(n) === biomeId)) return
    setPaintStaged((prev) => {
      const next = new Map(prev)
      for (const n of tiles) next.set(n, biomeId)
      return next
    })
  }, [paintStaged, brushRadius, brushDisperse, sizeX, sizeZ])
  const commitPaintStroke = useCallback(() => {
    if (paintStaged.size === 0) return
    const changes = [...paintStaged.entries()].map(([node, biomeId]) => ({ node, biomeId }))
    setPaintStaged(new Map())
    applyEdit({ kind: 'paintTerrain', changes }, 'paint terrain')
  }, [paintStaged, applyEdit])

  // Bucket-fill region (issue #193 Phase 3, extended #205 to Level/
  // Obstacles/Trees) — every tile contiguous with `node` sharing its current
  // biome AND its current elevation level (a lower/higher level is always a
  // physical boundary, same as a real cliff edge — never optional, unlike
  // the object-blocking check below), optionally also stopping at a blocked
  // tile (object footprint, elevation wall, water — see buildBlockedTileSet)
  // when the bucketFillObjectsAsBoundary setting is on, so a mountain/
  // building can act as a wall instead of being invisible to the fill.
  // Shared by all four bucket tools below — only what they DO with the
  // resulting region differs.
  const bucketFillRegion = useCallback((node: number): number[] => {
    if (tilesMap[node] === undefined) return []
    const targetBiome = tilesMap[node]
    const targetLevel = levelsMap[node]
    const objectsAsBoundary = settings.bucketFillObjectsAsBoundary
    return floodFillRegion(node, sizeX, sizeZ, (n) => inArea(n) && tilesMap[n] === targetBiome && levelsMap[n] === targetLevel && (!objectsAsBoundary || !blockedTileSet.has(n)))
  }, [tilesMap, levelsMap, sizeX, sizeZ, settings.bucketFillObjectsAsBoundary, blockedTileSet])

  // Click a tile, flood-fill every contiguous tile of ITS CURRENT biome with
  // the newly chosen biome, and apply immediately (the whole region is known
  // synchronously from one click, same as Water's flood-fill — no drag to
  // batch).
  const applyBucketFill = useCallback((node: number, biomeId: BiomeId) => {
    const region = bucketFillRegion(node)
    if (region.length === 0) return
    applyEdit({ kind: 'paintTerrain', changes: region.map((n) => ({ node: n, biomeId })) }, 'bucket-fill terrain')
  }, [bucketFillRegion, applyEdit])

  // After a level edit has been applied: water next to a newly lowered area spreads over it (water-extend.ts). A second edit, so it is
  // computed only once the stroke is done, never while drawing. levelsMap/waterMap here are still the ones from before the edit.
  const spreadWaterOver = useCallback((changes: { node: number; level: number }[]) => {
    if (changes.length === 0 || waterMap.length === 0) return
    const water = waterExtensionAfterLevelPaint(levelsMap, waterMap, sizeX, sizeZ, changes)
    if (water.length > 0) applyEdit({ kind: 'paintWater', changes: water }, 'spread water over lowered area')
  }, [levelsMap, waterMap, sizeX, sizeZ, applyEdit])

  // Same idea for Level — flood-fill the biome region, set every tile's
  // level in one edit.
  const applyLevelBucketFill = useCallback((node: number, level: -1 | 0 | 1) => {
    const region = bucketFillRegion(node)
    if (region.length === 0) return
    const changes = region.map((n) => ({ node: n, level }))
    applyEdit({ kind: 'paintLevel', changes }, 'bucket-fill level')
    spreadWaterOver(changes)
  }, [bucketFillRegion, applyEdit, spreadWaterOver])

  // Same idea for Obstacles/Trees — flood-fill the biome region, then feed
  // it straight to the same commit function a freehand/Rectangle stroke
  // already uses (both already accept an arbitrary node list).
  // Disperse in bucket mode: only the share 1 - disperse of the region (at least 1 %) is handed on, chosen at random, so 100 % scatters over about 1 % of the area.
  const applyObstacleBucketFill = useCallback((node: number) => {
    const region = bucketFillRegion(node)
    if (region.length === 0) return
    const keep = Math.min(region.length, Math.max(1, Math.round(region.length * Math.max(0.01, 1 - brushDisperse))))
    for (let i = 0; i < keep; i++) { const j = i + Math.floor(Math.random() * (region.length - i)); [region[i], region[j]] = [region[j], region[i]] }
    commitObstacleStroke(region.slice(0, keep))
  }, [bucketFillRegion, commitObstacleStroke, brushDisperse])

  const applyTreeBucketFill = useCallback((node: number) => {
    const region = bucketFillRegion(node)
    if (region.length > 0) commitTreeStroke(region)
  }, [bucketFillRegion, commitTreeStroke])

  // ── Player Areas paint tool ──────────────────────────────────────────────
  const stopZonePainting = () => {
    setPaintZone(null)
    setPaintZoneStaged((prev) => (prev.size ? new Map() : prev))
  }
  const stageZoneNode = useCallback((node: number, zoneId: number) => {
    const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
    if (tiles.every((n) => paintZoneStaged.get(n) === zoneId)) return
    setPaintZoneStaged((prev) => {
      const next = new Map(prev)
      for (const n of tiles) next.set(n, zoneId)
      return next
    })
  }, [paintZoneStaged, brushRadius, brushDisperse, sizeX, sizeZ])
  const commitZoneStroke = useCallback(() => {
    if (paintZoneStaged.size === 0) return
    const changes = [...paintZoneStaged.entries()].map(([node, zoneId]) => ({ node, zoneId }))
    setPaintZoneStaged(new Map())
    applyEdit({ kind: 'paintZone', changes }, 'paint player area')
  }, [paintZoneStaged, applyEdit])

  // Bucket fill boundary (user-specified, 2026-09-14): flows through
  // unpainted tiles AND tiles already in the SAME zone id (so bucket-filling
  // can "top up" a zone without swallowing a neighbor), stops at any
  // blocked tile (buildBlockedTileSet — object footprint/elevation wall/
  // water) and at any tile belonging to a DIFFERENT zone id. Deliberately
  // its own rule, not bucketFillRegion above (which flood-fills by
  // biome+level, an unrelated concept for this tool).
  const applyZoneBucketFill = useCallback((node: number, zoneId: number) => {
    const startZone = customAreasPainting[node] ?? 0
    // Stops at blocked tiles (a closed wall) and at the edge of the clicked tile's biome (open ground between two terrains).
    const startBiome = tilesMap[node]
    const region = floodFillRegion(node, sizeX, sizeZ, (n) => {
      if (!inArea(n) || blockedTileSet.has(n) || tilesMap[n] !== startBiome) return false
      const z = customAreasPainting[n] ?? 0
      return z === 0 || z === startZone
    })
    if (region.length === 0) return
    // A city or mine inside the area is part of it: its blocked tiles are painted too (see zone-fill.ts).
    const inside = enclosedBlockedTiles(region, (n) => blockedTileSet.has(n), (n) => (customAreasPainting[n] ?? 0) === 0 || customAreasPainting[n] === startZone, sizeX, sizeZ)
    applyEdit({ kind: 'paintZone', changes: limitToArea([...region, ...inside]).map((n) => ({ node: n, zoneId })) }, 'bucket-fill player area')
  }, [customAreasPainting, tilesMap, sizeX, sizeZ, blockedTileSet, applyEdit])

  // Interactable brush settings + pool — declared here (rather than
  // alongside the rest of the tool below) so applyRectangleFill's
  // 'interactable' branch can reference them without a temporal-dead-zone
  // error, same reasoning as roadBrush/isValidRampNode's own early
  // declarations. See interactable-pool.ts's own doc comment for why this
  // pool excludes city/barracks structures and leaves most interactables
  // biome-unlabeled (a curated editor judgment call, not confirmed data).
  const [interactableActive, setInteractableActive] = useState(false)
  const [interactableBiomePurity, setInteractableBiomePurity] = useState(0.9)
  const [interactableAllowHighContrast, setInteractableAllowHighContrast] = useState(false)
  const interactablePools = useMemo(
    () => (catalog ? buildInteractablePools(catalog.mapObjects) : null),
    [catalog],
  )

  // Encounter (issue #203) brush settings — declared here for the same
  // temporal-dead-zone reason as the Interactable block above, since
  // applyRectangleFill's 'squad' branch needs them too. squadDifficulties
  // is a multi-select set of RANDOM_SQUAD_DIFFICULTY_RANGES labels — each
  // placement picks one of the enabled labels at random (pickSquadRange,
  // squad-pool.ts), so one stroke can mix difficulties. 'Random' is
  // mutually exclusive with the rest (it already spans their whole
  // combined range) — toggleSquadDifficulty below enforces that.
  // squadBiomePurity drives sampleFraction (squad-pool.ts) the same 0-1
  // way Obstacles/Trees/Landmark's biome-mix slider drives their own
  // sampling.
  const [squadActive, setSquadActive] = useState(false)
  const [squadDifficulties, setSquadDifficulties] = useState<string[]>(['Random'])
  const [resourceActive, setResourceActive] = useState(false)
  const [resourceGuardBelow, setResourceGuardBelow] = useState(false)
  const toggleSquadDifficulty = useCallback((label: string) => {
    setSquadDifficulties((prev) => {
      if (label === 'Random') return ['Random']
      const withoutRandom = prev.filter((l) => l !== 'Random')
      const next = withoutRandom.includes(label) ? withoutRandom.filter((l) => l !== label) : [...withoutRandom, label]
      return next.length === 0 ? ['Random'] : next
    })
  }, [])
  const [squadBiomePurity, setSquadBiomePurity] = useState(0.9)
  const [squadPlaceResourceAbove, setSquadPlaceResourceAbove] = useState(false)

  // Rectangle mode's release-time commit — the whole enclosed region is
  // known at once, so (unlike freehand) this applies immediately rather
  // than accumulating into an in-progress buffer first.
  // A ramp tile is only ever valid on the LOWER side of a levelsMap
  // boundary, directly bordering a strictly higher neighbor (see the Ramp
  // tool's own doc comment below for the real-data confirmation).
  const isValidRampNode = useCallback((node: number): boolean => {
    const level = levelsMap[node] ?? 0
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx
      const nz = z + dz
      if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
      if ((levelsMap[nz * sizeX + nx] ?? 0) > level) return true
    }
    return false
  }, [levelsMap, sizeX, sizeZ])
  const applyRectangleFill = useCallback((tool: 'terrain' | 'level' | 'obstacles' | 'trees' | 'interactable' | 'squad' | 'eraser' | 'resource' | 'zone', bounds: RectangleBounds) => {
    const nodes = limitToArea(nodesInRectangle(bounds, sizeX))
    if (nodes.length === 0) return
    if (tool === 'obstacles') {
      commitObstacleStroke(nodes)
      return
    }
    if (tool === 'trees') {
      commitTreeStroke(nodes)
      return
    }
    if (tool === 'interactable') {
      if (interactablePools) {
        const additions: { node: number; sid: string }[] = []
        for (const n of nodes) {
          const biome = tilesMap[n]
          if (biome === undefined || biome < 1 || biome > 7) continue
          const sid = sampleInteractable(biome as BiomeId, interactablePools, {
            crossBiomeChance: 1 - interactableBiomePurity,
            allowHighContrastBiomes: interactableAllowHighContrast,
          })
          if (sid) additions.push({ node: n, sid })
        }
        if (additions.length > 0) applyEdit({ kind: 'paintObjects', additions, deletions: [] }, 'scatter interactables')
      }
      return
    }

    if (tool === 'squad') {
      const additions: { node: number; sid: string; randomSquadOverrides?: { requestedValue: number; fraction: string } }[] = []
      for (const n of nodes) {
        const biome = tilesMap[n]
        const fraction = biome !== undefined && biome >= 1 && biome <= 7 ? sampleFraction(biome as BiomeId, squadBiomePurity) : ''
        const range = pickSquadRange(squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights)
        additions.push({ node: n, sid: 'random-squad', randomSquadOverrides: { requestedValue: randomInRange(range.min, range.max), fraction } })
        if (squadPlaceResourceAbove) {
          const z = Math.floor(n / sizeX)
          if (z < sizeZ - 1) additions.push({ node: n + sizeX, sid: 'random-res' })
        }
      }
      if (additions.length > 0) applyEdit({ kind: 'paintObjects', additions, deletions: [] }, 'place Encounter squads')
      return
    }

    if (tool === 'resource') {
      const additions: { node: number; sid: string; randomSquadOverrides?: { requestedValue: number; fraction: string } }[] = []
      for (const n of nodes) {
          additions.push({ node: n, sid: sampleResource([]) })
          if (resourceGuardBelow) {
              const z = Math.floor(n / sizeX)
              if (z > 0) {
                  const guardNode = n - sizeX
                  const biome = tilesMap[guardNode]
                  const fraction = biome !== undefined && biome >= 1 && biome <= 7 ? sampleFraction(biome as BiomeId, squadBiomePurity) : ''
                  const range = pickSquadRange(squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights)
                  additions.push({ node: guardNode, sid: 'random-squad', randomSquadOverrides: { requestedValue: randomInRange(range.min, range.max), fraction } })
              }
          }
      }
      if (additions.length > 0) applyEdit({ kind: 'paintObjects', additions, deletions: [] }, 'scatter resources')
      return
    }

    if (tool === 'zone' && paintZone !== null) {
      applyEdit({ kind: 'paintZone', changes: nodes.map((n) => ({ node: n, zoneId: paintZone })) }, 'paint player area')
      return
    }
    if (tool === 'eraser') {
      commitEraserStroke(nodes)
      return
    }
    if (tool === 'terrain' && paintBiome !== null) {
      applyEdit({ kind: 'paintTerrain', changes: nodes.map((n) => ({ node: n, biomeId: paintBiome })) }, 'paint terrain')
    } else if (tool === 'level' && levelBrush !== null) {
      const changes = nodes.map((n) => ({ node: n, level: levelBrush }))
      applyEdit({ kind: 'paintLevel', changes }, 'paint level')
      spreadWaterOver(changes)
    }
  }, [sizeX, sizeZ, paintBiome, levelBrush, paintZone, applyEdit, spreadWaterOver, commitObstacleStroke, commitTreeStroke, commitEraserStroke, interactablePools, interactableBiomePurity, interactableAllowHighContrast, squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights, squadBiomePurity, squadPlaceResourceAbove, resourceGuardBelow, tilesMap])

  // True while an elevation (Level or Ramp) stroke is down. The cliff pieces are heavy to draw and every pointer move changes the staged
  // elevation, so the cliff layer is left as it was (not redrawn) for the stroke and redrawn once when the button is released; the tiles being
  // painted show the flat elevation shading meanwhile, whatever the shading setting is.
  const [elevationStroke, setElevationStroke] = useState(false)
  const stopLevelPainting = () => {
    setElevationStroke(false)
    setLevelBrush(null)
    setPaintLevelStaged((prev) => (prev.size ? new Map() : prev))
  }
  // Accumulates the in-progress stroke locally (for live preview) — see
  // commitLevelStroke below (called from onPointerUp) for where this
  // actually applies to the document.
  const stageLevelNode = useCallback((node: number, level: -1 | 0 | 1) => {
    const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
    if (tiles.every((n) => paintLevelStaged.get(n) === level)) return
    setPaintLevelStaged((prev) => {
      const next = new Map(prev)
      for (const n of tiles) next.set(n, level)
      return next
    })
  }, [paintLevelStaged, brushRadius, brushDisperse, sizeX, sizeZ])
  const commitLevelStroke = useCallback(() => {
    if (paintLevelStaged.size === 0) return
    const changes = [...paintLevelStaged.entries()].map(([node, level]) => ({ node, level }))
    setPaintLevelStaged(new Map())
    applyEdit({ kind: 'paintLevel', changes }, 'paint level')
    spreadWaterOver(changes)
  }, [paintLevelStaged, applyEdit, spreadWaterOver])

  const stopWaterPainting = () => {
    setWaterBrush(null)
  }
  // One click fills the whole contiguous level -1 region containing this
  // tile and applies immediately — see the waterBrush doc comment above for
  // why there's no in-progress buffer for this tool. Water is only ever
  // paintable at level -1 (issue #195 follow-up — user-requested, tighter
  // than the format itself); raising a watered tile to 0/1 via the Level
  // tool clears its water instead (see paintLevelTiles in map-write.ts).
  const applyWaterFill = useCallback((node: number, waterId: number) => {
    if (levelsMap[node] !== -1) return
    const region = floodFillRegion(node, sizeX, sizeZ, (n) => inArea(n) && (levelsMap[n] ?? 0) === -1)
    if (region.length === 0) return
    applyEdit({ kind: 'paintWater', changes: region.map((n) => ({ node: n, waterId })) }, 'paint water')
  }, [levelsMap, sizeX, sizeZ, applyEdit])

  // roadBrush/paintRoadStaged/roadPaintingRef declared above (near
  // waterBrush) so applyRectangleFill can reference roadBrush without a
  // temporal-dead-zone error. No level/water side effects here — real
  // sample data shows roads coexisting freely with both, including at a
  // straight road/river crossing (confirmed: painting a road at an
  // existing river node needs no special handling — see paintRoadTiles's
  // doc comment in map-write.ts).
  const stopRoadPainting = () => {
    setRoadBrush(null)
    setPaintRoadStaged((prev) => (prev.size ? new Map() : prev))
  }
  // Accumulates the in-progress stroke locally (for live preview) — see
  // commitRoadStroke below (called from onPointerUp) for where this
  // actually applies to the document.
  // Always exactly one tile, never scaled by brushRadius (user-requested —
  // a real road is a single-tile-wide path, unlike Terrain/Level/Obstacles/
  // Trees/Ramp which are legitimately area brushes).
  // A road or river stroke and the bridges it makes, as one undo step.
  const applyEdits = useCallback((touched: number[], edit: MapSaveEdit, label: string, roadIds: ArrayLike<number>, riverShapes: ReadonlyMap<number, number>) => {
    const catalogById = new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o]))
    const plan = planBridges({ sizeX, sizeZ, roadIds, riverShapes, waterMap, placedObjects, catalogById, touched })
    if (plan.add.length === 0 && plan.remove.length === 0) { applyEdit(edit, label); return }
    useMapDocumentStore.getState().applyEditsAsOne((apply) => {
      apply(edit)
      for (const r of plan.remove) apply({ kind: 'deleteObject', entityType: r.entityType, entityId: r.entityId })
      for (const a of plan.add) apply({ kind: 'addObject', entityType: 0, sid: a.sid, node: a.node, rotation: a.rotation })
    })
  }, [catalog, sizeX, sizeZ, waterMap, placedObjects, applyEdit])
  const stageRoadNode = useCallback((node: number, roadId: number) => {
    if (!inArea(node) || paintRoadStaged.get(node) === roadId) return
    setPaintRoadStaged((prev) => {
      const next = new Map(prev)
      next.set(node, roadId)
      return next
    })
  }, [paintRoadStaged])
  const commitRoadStroke = useCallback(() => {
    if (paintRoadStaged.size === 0) return
    const changes = [...paintRoadStaged.entries()].map(([node, roadId]) => ({ node, roadId }))
    setPaintRoadStaged(new Map())
    // A road that now crosses a straight river gets its bridge, in the same undo step.
    const roadIds = Array.from({ length: sizeX * sizeZ }, (_, n) => roadsMap[n] ?? 0)
    for (const c of changes) roadIds[c.node] = c.roadId
    const riverShapes = new Map<number, number>()
    for (const [n, r] of riverNodes) if (!r.isWaterfall) riverShapes.set(n, r.s)
    applyEdits(changes.map((c) => c.node), { kind: 'paintRoad', changes }, 'paint road', roadIds, riverShapes)
  }, [paintRoadStaged, applyEdit, applyEdits])

  // ── Ramp — paintRampStaged declared earlier (near rampDirectionMap) so
  // that memo can merge in live-preview data without a temporal-dead-zone
  // error. A ramp tile is only ever valid on the LOWER side of a levelsMap
  // boundary, directly bordering a strictly higher neighbor — confirmed
  // structural across every real sample map with zero exceptions (see
  // ramp-direction.ts's own doc comment) — so painting filters out any
  // node without one, rather than creating an orphaned climb=1 tile the
  // existing direction-arrow renderer would never draw an arrow for
  // anyway. Direction (up/down/left/right, matching every real ramp
  // orientation) is never chosen by the user — it's derived automatically
  // from which neighbor is higher, exactly like every already-placed ramp
  // in every real sample map, via the SAME buildRampDirectionMap this tool
  // now feeds live-staged data into.
  const [rampActive, setRampActive] = useState(false)
  const rampPaintingRef = useRef(false)
  const stopRampPainting = () => {
    setElevationStroke(false)
    setRampActive(false)
    setPaintRampStaged((prev) => (prev.size ? new Set() : prev))
  }
  // isValidRampNode declared earlier (near applyRectangleFill).
  // Deliberately NOT scaled by brushRadius/brushDisperse (user-requested —
  // unlike every area brush, a ramp tile is a single structural marker).
  const stageRampNode = useCallback((node: number) => {
    if (!inArea(node) || !isValidRampNode(node) || paintRampStaged.has(node)) return
    setPaintRampStaged((prev) => new Set(prev).add(node))
  }, [paintRampStaged, isValidRampNode])
  const commitRampStroke = useCallback(() => {
    if (paintRampStaged.size === 0) return
    const changes = [...paintRampStaged].map((node) => ({ node, climb: 1 as const }))
    setPaintRampStaged(new Set())
    applyEdit({ kind: 'paintClimb', changes }, 'paint ramp')
  }, [paintRampStaged, applyEdit])

  // ── Interactable — interactableActive/interactableBiomePurity/
  // interactableAllowHighContrast/interactablePools declared earlier (near
  // isValidRampNode) so applyRectangleFill's own 'interactable' branch can
  // reference them. Scaled by brushRadius/brushDisperse same as Terrain/
  // Level/Zone (user-requested — unlike Road/Ramp, which stay single-tile).
  // A node already staged this stroke keeps its first pick rather than
  // re-rolling on every revisit, matching how re-dragging over an
  // already-painted road tile doesn't change anything either.
  const interactablePaintingRef = useRef(false)
  const [interactableStaged, setInteractableStaged] = useState<Map<number, string>>(new Map())
  const stageInteractableNode = useCallback((node: number) => {
    if (!interactablePools) return
    const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
      .filter((n) => !interactableStaged.has(n))
    if (tiles.length === 0) return
    setInteractableStaged((prev) => {
      const next = new Map(prev)
      for (const n of tiles) {
        const biome = tilesMap[n]
        if (biome === undefined || biome < 1 || biome > 7) continue
        const sid = sampleInteractable(biome as BiomeId, interactablePools, {
          crossBiomeChance: 1 - interactableBiomePurity,
          allowHighContrastBiomes: interactableAllowHighContrast,
        })
        if (sid) next.set(n, sid)
      }
      return next
    })
  }, [interactablePools, interactableStaged, tilesMap, interactableBiomePurity, interactableAllowHighContrast, brushRadius, brushDisperse, sizeX, sizeZ])
  const commitInteractableStroke = useCallback(() => {
    if (interactableStaged.size === 0) return
    const additions = [...interactableStaged.entries()].map(([node, sid]) => ({ node, sid }))
    setInteractableStaged(new Map())
    applyEdit({ kind: 'paintObjects', additions, deletions: [] }, 'scatter interactables')
  }, [interactableStaged, applyEdit])
  const stopInteractablePainting = () => {
    setInteractableActive(false)
    setInteractableStaged((prev) => (prev.size ? new Map() : prev))
  }

  // ── Encounter (issue #203) — squadActive/squadDifficulties/squadBiomePurity/
  // squadPlaceResourceAbove declared earlier (near interactablePools) so
  // applyRectangleFill's own 'squad' branch can reference them. Scaled by
  // brushRadius/brushDisperse same as Terrain/Level/Zone (user-requested —
  // each tile in the brushed area gets its own independently-rolled guard,
  // not a single spawner per drag position). A node already staged this
  // stroke keeps its first roll rather than re-rolling on every revisit,
  // matching Interactable's own "first pick sticks" rule.
  const squadPaintingRef = useRef(false)
  const [squadStaged, setSquadStaged] = useState<Map<number, { requestedValue: number; fraction: string }>>(new Map())
  const stageSquadNode = useCallback((node: number) => {
    const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
      .filter((n) => !squadStaged.has(n))
    if (tiles.length === 0) return
    setSquadStaged((prev) => {
      const next = new Map(prev)
      for (const n of tiles) {
        const range = pickSquadRange(squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights)
        const biome = tilesMap[n]
        const fraction = biome !== undefined && biome >= 1 && biome <= 7 ? sampleFraction(biome as BiomeId, squadBiomePurity) : ''
        next.set(n, { requestedValue: randomInRange(range.min, range.max), fraction })
      }
      return next
    })
  }, [squadStaged, squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights, squadBiomePurity, tilesMap, brushRadius, brushDisperse, sizeX, sizeZ])
  const commitSquadStroke = useCallback(() => {
    if (squadStaged.size === 0) return
    const additions: { node: number; sid: string; randomSquadOverrides?: { requestedValue: number; fraction: string } }[] = []
    for (const [node, overrides] of squadStaged) {
      additions.push({ node, sid: 'random-squad', randomSquadOverrides: overrides })
      if (squadPlaceResourceAbove) {
        const z = Math.floor(node / sizeX)
        if (z < sizeZ - 1) additions.push({ node: node + sizeX, sid: 'random-res' })
      }
    }
    setSquadStaged(new Map())
    applyEdit({ kind: 'paintObjects', additions, deletions: [] }, 'place Encounter squads')
  }, [squadStaged, squadPlaceResourceAbove, sizeX, sizeZ, applyEdit])
  const stopSquadPainting = () => {
    setSquadActive(false)
    setSquadStaged((prev) => (prev.size ? new Map() : prev))
  }

    // ── Resource — scaled by brushRadius/brushDisperse same as
    // Terrain/Level/Zone (user-requested), unlike Road/Ramp which stay
    // single-tile. A node already staged this stroke keeps its first pick,
    // matching Interactable/Encounter's own "first pick sticks" rule.
    const resourcePaintingRef = useRef(false)
    const [resourceStaged, setResourceStaged] = useState<Map<number, string>>(new Map())
    const stageResourceNode = useCallback((node: number) => {
        const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
          .filter((n) => !resourceStaged.has(n))
        if (tiles.length === 0) return
        setResourceStaged((prev) => {
          const next = new Map(prev)
          for (const n of tiles) next.set(n, sampleResource([]))
          return next
        })
    }, [resourceStaged, brushRadius, brushDisperse, sizeX, sizeZ])
    const commitResourceStroke = useCallback(() => {
        if (resourceStaged.size === 0) return
        const additions: { node: number; sid: string; randomSquadOverrides?: { requestedValue: number; fraction: string } }[] = []
        for (const [node, sid] of resourceStaged) {
            additions.push({ node, sid })
            if (resourceGuardBelow) {
                const z = Math.floor(node / sizeX)
                if (z > 0) {
                    const guardNode = node - sizeX
                    const biome = tilesMap[guardNode]
                    const fraction = biome !== undefined && biome >= 1 && biome <= 7 ? sampleFraction(biome as BiomeId, squadBiomePurity) : ''
                    const range = pickSquadRange(squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights)
                    additions.push({ node: guardNode, sid: 'random-squad', randomSquadOverrides: { requestedValue: randomInRange(range.min, range.max), fraction } })
                }
            }
        }
        setResourceStaged(new Map())
        applyEdit({ kind: 'paintObjects', additions, deletions: [] }, 'place resources')
    }, [resourceStaged, resourceGuardBelow, sizeX, applyEdit, tilesMap, squadBiomePurity, squadDifficulties, settings.squadDifficultyRanges, settings.squadRandomWeights])
    const stopResourcePainting = () => { setResourceActive(false); setResourceStaged((prev) => (prev.size ? new Map() : prev)) }

  // ── River (issue: roads/rivers investigation) — a single-mode tool (no
  // material choice — rivers.json only ever defines one real type) that
  // traces a PATH, not an area fill, so it needs the dragged tiles' actual
  // ORDER rather than the unordered Set/Map every other freehand tool uses
  // — river-drag captures them into a plain ordered array (riverDragRef),
  // append-if-different-from-last on every pointermove, same per-move
  // sampling every other freehand tool already does (no Bresenham
  // interpolation needed). No brush-radius/Rectangle-mode support — a
  // river is inherently one tile wide, matching the real format's own
  // sparse per-node (not per-area) shape. Applies immediately on stroke
  // release (no staged preview, same convention as Obstacles/Eraser) since
  // there's no in-progress buffer to render a "final" color for — the real
  // color only renders once committed anyway (see the river canvas pass
  // below). Deletion reuses the Eraser tool (see commitEraserStroke's own
  // extension above) rather than a bespoke river-eraser.
  const [riverActive, setRiverActive] = useState(false)
  const riverDragRef = useRef<number[] | null>(null)
  // Live-preview mirror of riverDragRef's contents — a ref alone can't
  // trigger a re-render, so this is kept in sync on every drag step
  // (pointerdown/pointermove) purely to drive the line-feature canvas's
  // live preview while painting (user-requested — nothing showed until
  // release before this).
  const [riverStaged, setRiverStaged] = useState<Set<number>>(new Set())
  const stopRiverPainting = () => {
    setRiverActive(false)
    riverDragRef.current = null
    setRiverStaged((prev) => (prev.size ? new Set() : prev))
  }
  const commitRiverStroke = useCallback((orderedNodes: number[]) => {
    const newNodes = orderedNodes.filter((n) => !riverNodes.has(n))
    if (newNodes.length === 0) return
    const mergedSet = new Set(riverNodes.keys())
    for (const n of newNodes) mergedSet.add(n)
    // Reclassify every newly-painted node AND any pre-existing neighbor
    // whose own shape just changed (e.g. a straight line gaining a branch
    // becomes a join) — not just the new nodes themselves.
    const affected = [...newNodes]
    for (const n of newNodes) {
      const x = n % sizeX
      const z = Math.floor(n / sizeX)
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nx >= sizeX || nz < 0 || nz >= sizeZ) continue
        affected.push(nz * sizeX + nx)
      }
    }
    const changes = computeShapeChanges(affected, mergedSet, sizeX, sizeZ)
    // A river that now crosses a road gets the bridge too, in the same undo step.
    const riverShapes = new Map<number, number>()
    for (const [n, r] of riverNodes) if (!r.isWaterfall) riverShapes.set(n, r.s)
    for (const c of changes) riverShapes.set(c.node, c.s)
    applyEdits(newNodes, { kind: 'paintRiver', changes }, 'paint river', Array.from({ length: sizeX * sizeZ }, (_, n) => roadsMap[n] ?? 0), riverShapes)
  }, [riverNodes, roadsMap, sizeX, sizeZ, applyEdit, applyEdits])

  const fitToViewport = useCallback(() => {
    if (!viewportEl || sizeX <= 0 || sizeZ <= 0) return
    const { width, height } = viewportEl.getBoundingClientRect()
    if (width <= 0 || height <= 0) return
    const totalW = sizeX * BASE_CELL_PX
    const totalH = sizeZ * BASE_CELL_PX
    const scale = clampScale(Math.min(width / totalW, height / totalH, 1))
    setTransform({
      x: (width - totalW * scale) / 2,
      y: (height - totalH * scale) / 2,
      scale,
    })
    setContainerSize({ width, height })
  }, [viewportEl, sizeX, sizeZ])

  // The "Create a map" tutorial asks for the new map at 80%. Applied after a short wait so it lands on top of the auto-fit above
  // (a fresh dialog fits on its first measurement), centred on the map, and only once.
  const pendingZoom = useOnboardingStore((s) => s.pendingZoom)
  useEffect(() => {
    if (pendingZoom === null || !viewportEl || sizeX <= 0 || sizeZ <= 0) return
    const timer = window.setTimeout(() => {
      const { width, height } = viewportEl.getBoundingClientRect()
      if (width <= 0 || height <= 0) return
      setTransform({ scale: pendingZoom, x: (width - sizeX * BASE_CELL_PX * pendingZoom) / 2, y: (height - sizeZ * BASE_CELL_PX * pendingZoom) / 2 })
      useOnboardingStore.getState().setPendingZoom(null)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [pendingZoom, viewportEl, sizeX, sizeZ])

  // Auto-fit on the FIRST real (non-zero) layout measurement after opening.
  const hasAutoFitRef = useRef(false)
  useEffect(() => {
    // Keyed on the element, not on `open`: a grid covered by another view keeps its camera and is not fitted again when it comes back.
    if (!viewportEl) { hasAutoFitRef.current = false; return }
    const ro = new ResizeObserver((entries) => {
      const { width, height } = entries[0].contentRect
      setContainerSize({ width, height })
      if (!hasAutoFitRef.current && width > 0 && height > 0) {
        hasAutoFitRef.current = true
        fitToViewport()
      }
    })
    ro.observe(viewportEl)
    return () => ro.disconnect()
  }, [viewportEl, fitToViewport])

  // Panning must work when the drag starts on top of an icon cell (icons can
  // cover most of the visible area once zoomed in), so pointer capture can't
  // simply be skipped based on the pointerdown target. It also can't be
  // acquired unconditionally on pointerdown and released again on a
  // non-moved pointerup: empirically (verified with a real browser), once
  // capture has been active for any part of a pointerdown→pointerup
  // sequence, the browser's derived click event still targets the capturing
  // element even after capture is released before the click is dispatched —
  // releasing "in time" does not un-redirect it.
  //
  // The fix instead is to never acquire capture in the first place until
  // real movement is confirmed: acquire it lazily inside onPointerMove, the
  // instant the pointer crosses a small threshold. A plain click (no
  // movement) then never triggers capture at all, so it reaches whatever's
  // actually under the cursor — the cell — with no redirection to fight.
  const CLICK_DRAG_THRESHOLD_PX = 4
  // How far outside the selected object's footprint (in screen px, not
  // scaled by zoom) the rotate-drag "ring" extends — hovering here (not
  // directly over the object, which is the move-drag zone) shows the rotate
  // cursor and arms a drag-rotate gesture on pointerdown.
  const ROTATE_HANDLE_MARGIN_PX = 14
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Panning is the right mouse button only, so it never fights the
    // object-move/paint gestures below (which need left-button drag) and so
    // native HTML5 image drag on an icon <img> (a "no-drop" cursor, since
    // nothing here is a real drop target) never gets a chance to hijack a
    // left-button gesture in the first place.
    if (e.button === 2) {
      e.preventDefault()
      dragRef.current = { startX: e.clientX, startY: e.clientY, startTx: transform.x, startTy: transform.y, moved: false, button: 2 }
      lastPanMovedRef.current = false
      setIsPanning(true)
      return
    }
    if (e.button !== 0) return
    // Picking mode (Scenario Editor's "pick from map" button) overrides every
    // other tool while active — a click here means "resolve the pending
    // field," never paint/place/select.
    if (pendingPick) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        if (pendingPick.kind === 'node') {
          if (String(node) === pendingPick.currentValue) {
            // same tile re-clicked — nothing would actually change
          } else if (pendingPick.confirmOnChange) {
            setNodeConfirm(node)
          } else {
            resolvePick(String(node))
          }
        } else {
          const itemsHere = tileIndex.get(node) ?? []
          if (pendingPick.kind === 'mapEntity') {
            // An object with no entity SID yet gets one assigned on the spot
            // (same naming as 'Create a rule for this'), so any placed object
            // can be picked. Zone markers (type 1) are not pickable objects.
            const target = itemsHere.find((it) => it.entitySid) ?? itemsHere.find((it) => it.type !== 1)
            if (!target) setPickHint(t('mapGrid.mapGridDialog.pickHints.clickObject'))
            else if (target.entitySid) resolvePick(target.entitySid)
            else if (!canEditEntities) setPickHint(t('mapGrid.mapGridDialog.pickHints.noEntitySid'))
            else resolvePick(ensureEntitySid(target))
          } else {
            const spawner = itemsHere.find((it) => it.spawnerInfo?.spawnPointType === 1 && it.spawnerInfo.heroSid)
            if (spawner?.spawnerInfo?.heroSid) resolvePick(spawner.spawnerInfo.heroSid)
            else setPickHint(t('mapGrid.mapGridDialog.pickHints.clickHeroSpawner'))
          }
        }
      }
      return
    }
    // Select / paste: a left press starts a selection rectangle (a plain click is a one-tile rectangle) or stamps the copied area.
    if (copyMode === 'select') {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      // A plain press on a selected object grabs the whole selection (a click without a drag still just selects that tile, below).
      if (node !== null && canEditEntities && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && (tileIndex.get(node) ?? []).some((o) => selectedKeys.has(o.key))) {
        groupMoveRef.current = { anchor: node, startX: e.clientX, startY: e.clientY, moved: false, dx: 0, dz: 0 }
        return
      }
      if (node !== null && selectShape === 'lasso') {
        e.currentTarget.setPointerCapture(e.pointerId)
        const first = screenToTileFloat(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        lassoRef.current = [first]
        setLassoPath([first])
        return
      }
      if (node !== null) {
        e.currentTarget.setPointerCapture(e.pointerId)
        rectangleDragRef.current = { tool: 'select', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
        setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
      }
      return
    }
    if (copyMode === 'paste') {
      stampPaste()
      return
    }
    // Paint mode replaces panning entirely while active — a pointer-down
    // starts a paint stroke (captured so it continues even if the cursor
    // briefly leaves the canvas), not a viewport drag.
    if (paintBiome !== null) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'terrain', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      if (terrainBucketMode) {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) applyBucketFill(node, paintBiome)
        return
      }
      paintingRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stagePaintNode(node, paintBiome)
      return
    }
    // Player Areas — same freehand/Bucket/Rectangle shape as Terrain above.
    if (paintZone !== null) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'zone', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      if (zoneBucketMode) {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) applyZoneBucketFill(node, paintZone)
        return
      }
      zonePaintingRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageZoneNode(node, paintZone)
      return
    }
    // Same freehand-stroke idea for the Level brush.
    if (levelBrush !== null) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'level', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      if (levelBucketMode) {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) applyLevelBucketFill(node, levelBrush)
        return
      }
      levelPaintingRef.current = true
      setElevationStroke(true)
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageLevelNode(node, levelBrush)
      return
    }
    // Water is always click-to-flood-fill, not a drag stroke or a rectangle
    // selection (issue #205) — one pointerdown computes and applies the
    // whole contiguous region in one action (see applyWaterFill's doc
    // comment), ignoring interactionMode entirely so a 'rectangle' mode left
    // over from a previously-active tool can't silently no-op Water.
    if (waterBrush !== null) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) applyWaterFill(node, waterBrush)
      return
    }
    // The Road brush is always a freehand stroke (a stale 'rectangle' mode left over from another tool has no effect).
    if (roadBrush !== null) {
      roadPaintingRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      lastRoadNodeRef.current = node
      if (node !== null) stageRoadNode(node, roadBrush)
      return
    }
    // Ramp — always exactly one tile per position, no Bucket/Rectangle
    // (user-requested — a ramp tile is a structural marker derived from the
    // level boundary, not an area brush), ignoring interactionMode entirely
    // so a stale 'rectangle' mode left over from another tool has no effect.
    if (rampActive) {
      rampPaintingRef.current = true
      setElevationStroke(true)
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageRampNode(node)
      return
    }
    // Interactable — always exactly one tile per position, same as Road.
    if (interactableActive) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'interactable', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      interactablePaintingRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageInteractableNode(node)
      return
    }
    // Encounter — always exactly one tile per position, same as Landmark/Road.
    if (squadActive) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'squad', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      squadPaintingRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageSquadNode(node)
      return
    }
    // Resource — same as Landmark/Road/Encounter.
    if (resourceActive) {
      if (interactionMode === 'rectangle') {
          const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
          if (node !== null) {
              e.currentTarget.setPointerCapture(e.pointerId)
              rectangleDragRef.current = { tool: 'resource', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
              setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
          }
          return
      }
      resourcePaintingRef.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageResourceNode(node)
      return
    }
    // River — ordered stroke capture, no Rectangle-mode/brush-radius (see
    // riverActive's own doc comment above).
    if (riverActive) {
      riverDragRef.current = []
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null && inArea(node)) {
        riverDragRef.current.push(node)
        setRiverStaged(new Set(riverDragRef.current))
      }
      return
    }
    // Fuzzy obstacle brush — freehand drag accumulates the raw node set
    // (sampled once as a whole on release, see commitObstacleStroke); a
    // Rectangle-mode drag reuses the exact same rectangleDragRef machinery
    // Terrain/Level/Water already use.
    if (obstacleBrushActive) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'obstacles', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      if (obstacleBucketMode) {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) applyObstacleBucketFill(node)
        return
      }
      obstacleDragRef.current = new Set()
      obstacleDecidedRef.current.clear()
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        for (const n of limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))) {
          obstacleDragRef.current.add(n)
        }
        previewObstacleStroke([...obstacleDragRef.current])
      }
      return
    }
    // Trees — identical drag machinery to Obstacles above, just a
    // different drag ref/commit function.
    if (treesActive) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'trees', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      if (treeBucketMode) {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) applyTreeBucketFill(node)
        return
      }
      treeDragRef.current = new Set()
      treeDecidedRef.current.clear()
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        for (const n of limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))) {
          treeDragRef.current.add(n)
        }
        previewTreeStroke([...treeDragRef.current])
      }
      return
    }
    // Eraser — same freehand/Rectangle drag machinery as Obstacles above,
    // committed via commitEraserStroke instead of the fuzzy sampler.
    if (eraserActive) {
      if (interactionMode === 'rectangle') {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          e.currentTarget.setPointerCapture(e.pointerId)
          rectangleDragRef.current = { tool: 'eraser', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
          setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        }
        return
      }
      eraserDragRef.current = new Set()
      e.currentTarget.setPointerCapture(e.pointerId)
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
        for (const n of tiles) eraserDragRef.current.add(n)
        hideErasedAt(tiles)
      }
      return
    }
    // Beautify: the same drag machinery as the Eraser, plus a bucket (the connected tiles of the same ground), committed on release.
    if (beautifyActive) {
      const rect = e.currentTarget.getBoundingClientRect()
      const node = screenToNode(e.clientX, e.clientY, rect)
      if (node === null) return
      if (interactionMode === 'rectangle') {
        e.currentTarget.setPointerCapture(e.pointerId)
        rectangleDragRef.current = { tool: 'beautify', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
        setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
        return
      }
      if (beautifyBucketMode) {
        void beautifyNodes(bucketFillRegion(node))
        return
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      beautifyDragRef.current = new Set(limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse)))
      setBeautifyStroke([...beautifyDragRef.current])
      return
    }
    // Objects gets the same Bucket/Rectangle dispatch as Obstacles/Trees
    // above — but only for placingSid (a fixed sid); placing a creature/
    // zone marker stays single-click-only (their own doc comments), so this
    // checks placingSid specifically, ahead of the broader click-vs-drag
    // arm below that also covers those two.
    if (placingSid && !isSingleTileSid(placingSid) && interactionMode === 'rectangle') {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        e.currentTarget.setPointerCapture(e.pointerId)
        rectangleDragRef.current = { tool: 'objects', startX: node % sizeX, startZ: Math.floor(node / sizeX) }
        setRectanglePreview({ minX: node % sizeX, maxX: node % sizeX, minZ: Math.floor(node / sizeX), maxZ: Math.floor(node / sizeX) })
      }
      return
    }
    if (placingSid && !isSingleTileSid(placingSid) && objectsBucketMode) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        const region = bucketFillRegion(node)
        if (region.length > 0) commitObjectPaintStroke(region)
      }
      return
    }
    // Same idea while placing/painting objects: a left-button-down here is a
    // paint-stroke candidate, resolved into either a stroke or a single
    // placement by whether it crosses the threshold (see onPointerMove/Up).
    if (placingSid || placingCreatureId || placingZoneSid) {
      paintObjectDragRef.current = { startX: e.clientX, startY: e.clientY, moved: false }
      return
    }
    // A pointerdown in the rotate-handle ring around the selected object
    // (see isInRotateRing/ROTATE_HANDLE_MARGIN_PX) arms a drag-rotate — takes
    // priority over move-drag/pan since it's the more specific gesture, and
    // works independently of moveState (rotate isn't gated behind Move mode,
    // same as the pre-existing chevron rotate buttons).
    if (canEditEntities && selectedRotatable && !portalLinkFrom) {
      const rect = e.currentTarget.getBoundingClientRect()
      if (isInRotateRing(e.clientX, e.clientY, rect)) {
        const r = selectedFootprintClientRect(rect)!
        const centerX = (r.left + r.right) / 2
        const centerY = (r.top + r.bottom) / 2
        rotateDragRef.current = {
          item: selectedRotatable,
          centerX,
          centerY,
          lastAngle: Math.atan2(e.clientY - centerY, e.clientX - centerX),
          accumAngle: 0,
          rotation: selectedRotatable.rotation ?? 0,
        }
        e.currentTarget.setPointerCapture(e.pointerId)
        return
      }
    }
    // A pointerdown directly on an occupied tile (no move/placing/paint
    // already active) is a drag-to-move candidate — real commitment (calling
    // startMove) waits for the same movement threshold as panning below, so
    // a plain click still reaches the icon's own onClick unmolested.
    // Not while linking portals: the click must reach the pointer-up that picks the partner, not arm a drag-move of the portal under it.
    if (canEditEntities && !moveState && !portalLinkFrom) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      const item = node !== null ? primaryByNode.get(node)?.primary : undefined
      if (item) {
        moveDragRef.current = { item, startX: e.clientX, startY: e.clientY, moved: false }
        return
      }
    }
    dragRef.current = { startX: e.clientX, startY: e.clientY, startTx: transform.x, startTy: transform.y, moved: false, button: 0 }
  }

  // Screen (client) coordinates → world tile node, via the same inverse-
  // transform math zoomAt() uses. Works for every tile in map bounds
  // regardless of occupancy or the icon LOD tier (issue #125) — hover/click
  // no longer depend on a DOM node existing for that specific cell.
  //
  // The .map format's own row-major node numbering (node = z*sizeX+x, per
  // olden_era_map_format.md) puts z=0 at the map's south edge, but this
  // dialog draws screen row 0 at the top — so every conversion between a
  // tile's data z and its on-screen row goes through `sizeZ - 1 - z` (a
  // self-inverse flip, used identically in both directions here and at
  // every z→pixel site below). Without it the grid rendered vertically
  // mirrored versus the real game/map editor (issue #130).
  const screenToNode = useCallback((clientX: number, clientY: number, rect: DOMRect): number | null => {
    const worldX = (clientX - rect.left - transform.x) / transform.scale
    const worldY = (clientY - rect.top - transform.y) / transform.scale
    const x = Math.floor(worldX / BASE_CELL_PX)
    const screenRow = Math.floor(worldY / BASE_CELL_PX)
    const z = sizeZ - 1 - screenRow
    if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) return null
    return z * sizeX + x
  }, [transform, sizeX, sizeZ])

  // Same math as screenToNode, but never returns null for an out-of-bounds
  // cursor — Rectangle mode's live preview needs to keep tracking the drag
  // past the map's edge (computeRectangleBounds clamps the result itself),
  // matching how a real rectangle-select tool behaves when you drag off
  // the canvas.
  const screenToTileRaw = useCallback((clientX: number, clientY: number, rect: DOMRect): { x: number; z: number } => {
    const worldX = (clientX - rect.left - transform.x) / transform.scale
    const worldY = (clientY - rect.top - transform.y) / transform.scale
    const x = Math.floor(worldX / BASE_CELL_PX)
    const screenRow = Math.floor(worldY / BASE_CELL_PX)
    const z = sizeZ - 1 - screenRow
    return { x, z }
  }, [transform, sizeZ])

  // The same mapping with the fractions kept (tile (x, z) covers [x, x+1) x [z, z+1)), for the lasso path.
  const screenToTileFloat = (clientX: number, clientY: number, rect: DOMRect): LassoPoint => ({
    x: (clientX - rect.left - transform.x) / transform.scale / BASE_CELL_PX,
    z: sizeZ - (clientY - rect.top - transform.y) / transform.scale / BASE_CELL_PX,
  })

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (lassoRef.current) {
      const point = screenToTileFloat(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      const last = lassoRef.current[lassoRef.current.length - 1]
      // 0.25 tile apart keeps a long drag to a few hundred points.
      if (Math.hypot(point.x - last.x, point.z - last.z) >= 0.25) {
        lassoRef.current = [...lassoRef.current, point]
        setLassoPath(lassoRef.current)
      }
      return
    }
    if (copyMode === 'paste') {
      const { x, z } = screenToTileRaw(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      setPasteAnchor((prev) => (prev && prev.x === x && prev.z === z ? prev : { x, z }))
    }
    if (rectangleDragRef.current) {
      const drag = rectangleDragRef.current
      const { x, z } = screenToTileRaw(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      rectPointerRef.current = { x, z }
      setRectMods((prev) => (prev.shift === e.shiftKey && prev.alt === e.altKey ? prev : { shift: e.shiftKey, alt: e.altKey }))
      const bounds = computeRectangleBounds(drag.startX, drag.startZ, x, z, drag.tool !== 'select' && e.shiftKey, drag.tool !== 'select' && e.altKey, sizeX, sizeZ)
      // Same tile bounds: keep the old object so a pointer move inside one tile does not re-render this whole dialog.
      setRectanglePreview((prev) => (prev && prev.minX === bounds.minX && prev.maxX === bounds.maxX && prev.minZ === bounds.minZ && prev.maxZ === bounds.maxZ ? prev : bounds))
      return
    }
    if (paintingRef.current && paintBiome !== null) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stagePaintNode(node, paintBiome)
      setHoveredNode(node)
      return
    }
    if (zonePaintingRef.current && paintZone !== null) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageZoneNode(node, paintZone)
      setHoveredNode(node)
      return
    }
    if (levelPaintingRef.current && levelBrush !== null) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageLevelNode(node, levelBrush)
      setHoveredNode(node)
      return
    }
    if (roadPaintingRef.current && roadBrush !== null) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        // The tiles the pointer skipped since the last sample are part of the road too.
        const last = lastRoadNodeRef.current
        if (last !== null && last !== node) for (const between of lineTiles(last, node, sizeX)) stageRoadNode(between, roadBrush)
        else stageRoadNode(node, roadBrush)
        lastRoadNodeRef.current = node
      }
      setHoveredNode(node)
      return
    }
    if (rampPaintingRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageRampNode(node)
      setHoveredNode(node)
      return
    }
    if (interactablePaintingRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageInteractableNode(node)
      setHoveredNode(node)
      return
    }
    if (squadPaintingRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageSquadNode(node)
      setHoveredNode(node)
      return
    }
    if (resourcePaintingRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) stageResourceNode(node)
      setHoveredNode(node)
      return
    }
    if (riverDragRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null && inArea(node) && riverDragRef.current[riverDragRef.current.length - 1] !== node) {
        // The tiles the pointer skipped since the last sample are part of the river too.
        const last = riverDragRef.current[riverDragRef.current.length - 1]
        for (const between of last === undefined ? [node] : lineTiles(last, node, sizeX)) if (inArea(between) && !riverDragRef.current.includes(between)) riverDragRef.current.push(between)
        setRiverStaged(new Set(riverDragRef.current))
      }
      setHoveredNode(node)
      return
    }
    if (obstacleDragRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        for (const n of limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))) {
          obstacleDragRef.current.add(n)
        }
        previewObstacleStroke([...obstacleDragRef.current])
      }
      setHoveredNode(node)
      return
    }
    if (treeDragRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        for (const n of limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))) {
          treeDragRef.current.add(n)
        }
        previewTreeStroke([...treeDragRef.current])
      }
      setHoveredNode(node)
      return
    }
    if (eraserDragRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        const tiles = limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
        for (const n of tiles) eraserDragRef.current.add(n)
        hideErasedAt(tiles)
      }
      setHoveredNode(node)
      return
    }
    if (beautifyDragRef.current) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) {
        const before = beautifyDragRef.current.size
        for (const n of limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))) beautifyDragRef.current.add(n)
        if (beautifyDragRef.current.size !== before) setBeautifyStroke([...beautifyDragRef.current])
      }
      setHoveredNode(node)
      return
    }
    if (rotateDragRef.current) {
      const drag = rotateDragRef.current
      const angle = Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX)
      // Normalized signed delta since the last sample, in (-PI, PI] — avoids
      // a step-jump when atan2 wraps across +-PI while dragging around.
      let delta = angle - drag.lastAngle
      if (delta > Math.PI) delta -= 2 * Math.PI
      if (delta < -Math.PI) delta += 2 * Math.PI
      drag.lastAngle = angle
      drag.accumAngle += delta
      const STEP = Math.PI / 2
      // atan2 on screen (Y-down) coordinates increases clockwise on screen,
      // matching CSS rotate()'s positive-is-clockwise convention and this
      // codebase's stepRotation(+1) — no sign flip needed.
      //
      // Tracks drag.rotation locally (rather than calling stepRotate, which
      // re-reads item.rotation from the pre-drag snapshot) because multiple
      // steps can fire within one synchronous drag before a re-render ever
      // refreshes that snapshot — using the stale value for a second step
      // would recompute the same result as the first instead of advancing.
      while (drag.accumAngle >= STEP) {
        drag.rotation = stepRotation(drag.rotation, 1)
        applyEdit({ kind: 'rotateObject', entityId: drag.item.id, newRotation: drag.rotation }, 'rotate object')
        drag.accumAngle -= STEP
      }
      while (drag.accumAngle <= -STEP) {
        drag.rotation = stepRotation(drag.rotation, -1)
        applyEdit({ kind: 'rotateObject', entityId: drag.item.id, newRotation: drag.rotation }, 'rotate object')
        drag.accumAngle += STEP
      }
      return
    }
    if (groupMoveRef.current) {
      const drag = groupMoveRef.current
      const rect = e.currentTarget.getBoundingClientRect()
      if (!drag.moved) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) <= CLICK_DRAG_THRESHOLD_PX) return
        drag.moved = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      const node = screenToNode(e.clientX, e.clientY, rect)
      if (node !== null) {
        drag.dx = (node % sizeX) - (drag.anchor % sizeX)
        drag.dz = Math.floor(node / sizeX) - Math.floor(drag.anchor / sizeX)
        setGroupDelta({ dx: drag.dx, dz: drag.dz })
      }
      setHoveredNode(node)
      return
    }
    if (moveDragRef.current) {
      const drag = moveDragRef.current
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      const rect = e.currentTarget.getBoundingClientRect()
      if (!drag.moved) {
        if (Math.hypot(dx, dy) <= CLICK_DRAG_THRESHOLD_PX) {
          setHoveredNode(screenToNode(e.clientX, e.clientY, rect))
          return
        }
        drag.moved = true
        startMove(drag.item)
        // A drag-move is one gesture that commits on release, so it needs no Save/Cancel controls and must not open the info column (it
        // would resize the map under the cursor mid-drag). Esc cancels it.
        setSpawnerSelectorOpen(false)
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      const node = screenToNode(e.clientX, e.clientY, rect)
      if (node !== null && isNodeInBoundsForMove(drag.item, node)) {
        setMoveState((prev) => (prev ? { ...prev, node } : prev))
      }
      setHoveredNode(node)
      return
    }
    if (paintObjectDragRef.current) {
      const drag = paintObjectDragRef.current
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      const rect = e.currentTarget.getBoundingClientRect()
      if (!drag.moved) {
        if (Math.hypot(dx, dy) <= CLICK_DRAG_THRESHOLD_PX) {
          setHoveredNode(screenToNode(e.clientX, e.clientY, rect))
          return
        }
        drag.moved = true
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      // Drag-painting a placed object (map-grid painter, generalized from
      // terrain to any object): stamps a candidate at every newly-crossed
      // tile into paintObjectStaged, same "stage locally, then explicit
      // Save" convention as terrain paint — nothing here writes to disk. A
      // plain (non-dragged) click still falls through to onPointerUp's own
      // brush-radius-aware commit below (not a bespoke single-tile path —
      // see that branch's own comment for why).
      const node = screenToNode(e.clientX, e.clientY, rect)
      // A single-tile object (spawner, random hero) is placed by the click on
      // release, never by dragging a trail of them.
      if (node !== null && placingSid && !isSingleTileSid(placingSid)) stageObjectPaint(node, placingSid)
      setHoveredNode(node)
      return
    }
    const drag = dragRef.current
    if (drag) {
      const dx = e.clientX - drag.startX
      const dy = e.clientY - drag.startY
      if (!drag.moved) {
        if (Math.hypot(dx, dy) <= CLICK_DRAG_THRESHOLD_PX) {
          setHoveredNode(screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()))
          return
        }
        drag.moved = true
        if (drag.button === 2) e.currentTarget.setPointerCapture(e.pointerId)
      }
      // Only the right-button (pan) gesture actually moves the viewport —
      // a left-button drag that reaches here matched nothing else in
      // onPointerDown (e.g. empty background, no move/placing active), so it
      // deliberately does nothing rather than panning.
      if (drag.button === 2) {
        setTransform((prev) => ({ ...prev, x: drag.startTx + dx, y: drag.startTy + dy }))
        setHoveredNode(null) // suppress hover info while actively panning
      }
      return
    }
    setHoveredNode(screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()))
    setIsRotateHover(!!selectedRotatable && isInRotateRing(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect()))
  }
  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    // First, so no other tool's leftover drag can swallow the release and leave the stroke preview on the map.
    if (beautifyDragRef.current) {
      const stroke = [...beautifyDragRef.current]
      beautifyDragRef.current = null
      setBeautifyStroke([])
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      void beautifyNodes(stroke)
      return
    }
    if (groupMoveRef.current) {
      const drag = groupMoveRef.current
      groupMoveRef.current = null
      setGroupDelta(null)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      if (!drag.moved) {
        const x = drag.anchor % sizeX
        const z = Math.floor(drag.anchor / sizeX)
        applySelectHit({ minX: x, maxX: x, minZ: z, maxZ: z }, false)
      } else if (drag.dx !== 0 || drag.dz !== 0) {
        nudgeSelection(drag.dx, drag.dz)
      }
      return
    }
    if (rotateDragRef.current) {
      // Each 90deg step already committed live during the drag (see
      // onPointerMove) — nothing left to persist here, just release.
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      rotateDragRef.current = null
      return
    }
    if (lassoRef.current) {
      const path = lassoRef.current
      lassoRef.current = null
      setLassoPath(null)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      // Shift (or Ctrl) adds, Alt takes away from the selection area; Alt leaves the selected objects alone.
      const additive = e.ctrlKey || e.metaKey || e.shiftKey
      const start = path[0]
      // A loop that never left its first tile is a click.
      if (path.every((q) => Math.hypot(q.x - start.x, q.z - start.z) < 1)) {
        const x = Math.min(sizeX - 1, Math.max(0, Math.floor(start.x)))
        const z = Math.min(sizeZ - 1, Math.max(0, Math.floor(start.z)))
        applySelectHit({ minX: x, maxX: x, minZ: z, maxZ: z }, additive, e.altKey)
        return
      }
      const inLoop = nodesInPolygon(path, sizeX, sizeZ)
      growArea(inLoop, e.altKey ? 'subtract' : additive ? 'add' : 'replace')
      if (e.altKey) return
      const hits = keysOnNodes(inLoop, (n) => tileIndex.get(n) ?? [])
      setCopyNote(null)
      setSelectedKeys((prev) => combineSelection(prev, hits, additive ? 'add' : 'replace'))
      return
    }
    if (rectangleDragRef.current) {
      const drag = rectangleDragRef.current
      const { x, z } = screenToTileRaw(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      // Select uses Shift and Alt to add to / take away from the area, so they do not square or centre its rectangle.
      const selecting = drag.tool === 'select'
      const bounds = computeRectangleBounds(drag.startX, drag.startZ, x, z, !selecting && e.shiftKey, !selecting && e.altKey, sizeX, sizeZ)
      // 'objects' is handled directly (not via applyRectangleFill) since it
      // needs placingSid/commitObjectPaintStroke, both declared later in
      // this component — safe to reference here since onPointerUp is a
      // plain function, not a useCallback with an eagerly-evaluated deps
      // array, but not safe to add to applyRectangleFill's own deps list.
      if (drag.tool === 'objects') {
        commitObjectPaintStroke(limitToArea(nodesInRectangle(bounds, sizeX)))
      } else if (drag.tool === 'beautify') {
        void beautifyNodes(limitToArea(nodesInRectangle(bounds, sizeX)))
      } else if (drag.tool === 'select') {
        applySelectHit(bounds, e.ctrlKey || e.metaKey || e.shiftKey, e.altKey)
      } else {
        applyRectangleFill(drag.tool, bounds)
      }
      rectangleDragRef.current = null
      rectPointerRef.current = null
      setRectMods({ shift: false, alt: false })
      setRectanglePreview(null)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      return
    }
    if (paintingRef.current) {
      paintingRef.current = false
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitPaintStroke()
      return
    }
    if (zonePaintingRef.current) {
      zonePaintingRef.current = false
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitZoneStroke()
      return
    }
    if (levelPaintingRef.current) {
      levelPaintingRef.current = false
      setElevationStroke(false)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitLevelStroke()
      return
    }
    if (roadPaintingRef.current) {
      roadPaintingRef.current = false
      lastRoadNodeRef.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitRoadStroke()
      return
    }
    if (rampPaintingRef.current) {
      rampPaintingRef.current = false
      setElevationStroke(false)
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitRampStroke()
      return
    }
    if (interactablePaintingRef.current) {
      interactablePaintingRef.current = false
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitInteractableStroke()
      return
    }
    if (squadPaintingRef.current) {
      squadPaintingRef.current = false
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitSquadStroke()
      return
    }
    if (resourcePaintingRef.current) {
      resourcePaintingRef.current = false
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      commitResourceStroke()
      return
    }
    if (riverDragRef.current) {
      commitRiverStroke(riverDragRef.current)
      riverDragRef.current = null
      setRiverStaged(new Set())
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      return
    }
    if (obstacleDragRef.current) {
      commitObstacleStroke()
      obstacleDragRef.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      return
    }
    if (treeDragRef.current) {
      commitTreeStroke()
      treeDragRef.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      return
    }
    if (eraserDragRef.current) {
      commitEraserStroke([...eraserDragRef.current])
      eraserDragRef.current = null
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
      return
    }
    if (moveDragRef.current) {
      const drag = moveDragRef.current
      if (drag.moved) {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
        // onPointerMove already writes the live cursor tile straight into
        // moveState.node on every drag tick (so the ghost preview tracks the
        // cursor) without ever calling applyEdit — so by the time we get
        // here, moveState.node already equals the drop tile. Comparing
        // against drag.item.node (the pre-drag origin) instead of going
        // through applyMoveTo's own moveState.node===node guard is what
        // actually commits the drop; applyMoveTo would see "no change" and
        // no-op.
        //
        // Unlike click/arrow-key move (which stays armed so you can keep
        // trying spots), a mouse-drag is a single self-contained gesture —
        // releasing exits move mode automatically (same as clicking "Done"),
        // so that button is never actually needed for this interaction path.
        //
        // The commit (applyEdit/selectNode) deliberately runs OUTSIDE the
        // setMoveState call, not inside its updater — a real bug found this
        // session (user report: "Maximum update depth exceeded" freezing TSE
        // when moving an item off an obstacle it overlapped): this app is
        // wrapped in <React.StrictMode> (main.tsx), which double-invokes a
        // setState updater function in dev to catch impurity — an updater
        // that performs a real side effect (applyEdit mutates a SEPARATE
        // Zustand store, itself synchronously re-rendering subscribers)
        // therefore ran that side effect twice per commit, and reading
        // `moveState` directly here (this handler's own closure, already
        // current by the time a real pointerup fires) is both the correct
        // fix and the simpler code — no functional updater needed at all
        // since nothing else can race a discrete pointerup event.
        if (moveState && moveState.node !== drag.item.node) {
          applyEdit({ kind: 'moveObject', entityType: moveState.type, entityId: moveState.id, newNode: moveState.node }, 'move object')
          // If the info column is already open it follows the moved object; a closed one stays closed (selecting a tile would open it).
          if (columnOpen) useMapGridStore.setState({ selectedNode: moveState.node })
          setSpawnerSelectorOpen(false)
        }
        setMoveState(null)
      }
      moveDragRef.current = null
      return
    }
    if (paintObjectDragRef.current) {
      const wasClick = !paintObjectDragRef.current.moved
      if (paintObjectDragRef.current.moved && e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId)
      }
      paintObjectDragRef.current = null
      // A plain click (not a paint stroke) while placing a new object commits
      // it immediately and stays in placing mode (issue #167 Phase B) — same
      // "fires on pointerup, not the icon's own onClick" reasoning as Move.
      // Runs through the same brush-radius/Disperse-aware commit a drag
      // stroke uses (not a bespoke single-tile placeAt) — Size/Disperse
      // apply to Objects the same as every other brush tool now, where a
      // plain click already stamps the whole brush area (e.g. Terrain
      // stages its brush on pointerDown, before any drag distance exists),
      // so a click here needs to do the same rather than always placing
      // exactly one tile regardless of brush size.
      if (wasClick && placingSid) {
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) {
          const tiles = isSingleTileSid(placingSid)
            ? [node]
            : limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
          commitObjectPaintStroke(tiles)
        }
      } else if (wasClick && placingCreatureId) {
        // Single-click only — a drag here never staged anything (see
        // paintObjectDragRef's onPointerMove branch above), so it simply
        // does nothing on release instead of placing.
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null && placingCreatureTemplateSid && isNodeInBoundsForPlacement(placingCreatureTemplateSid, node)) {
          void placeCreatureAt(node)
        }
      } else if (wasClick && placingZoneSid) {
        // Single-click only, same as placing a creature above — zones have
        // no drag-to-paint.
        const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
        if (node !== null) placeZoneAt(node)
      } else if (!wasClick) {
        // An Objects-paint drag stroke — commit the whole accumulated batch now.
        commitObjectPaintStroke()
      }
      return
    }
    const drag = dragRef.current
    const wasClick = !drag?.moved && drag?.button !== 2 // a right-click is not a placement/move click
    if (drag?.moved && drag.button === 2 && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    if (drag?.button === 2) {
      setIsPanning(false)
      lastPanMovedRef.current = drag.moved
    }
    dragRef.current = null
    // A plain click (not a pan) while a move is active relocates immediately
    // — fires here (not the icon cells' own onClick) so it works identically
    // whether the click lands on an empty tile or an occupied one.
    if (wasClick && moveState) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) applyMoveTo(node)
    }
    if (wasClick && portalLinkFrom) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null) finishPortalLink(node)
    }
    // With no tool in use, a click on bare ground (no object there) clears the selected tile and closes the info column.
    if (wasClick && drag && !moveState && !portalLinkFrom && copyMode === 'off' && !otherToolActive) {
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      if (node !== null && (tileIndex.get(node) ?? []).length === 0) useMapGridStore.setState({ selectedNode: null })
    }
  }
  const onContextMenuViewport = (e: ReactMouseEvent) => {
    // The right button pans the map, so the native context menu never opens over it.
    e.preventDefault()
    if (lastPanMovedRef.current) {
      lastPanMovedRef.current = false
      return
    }
    if (placingSid) {
      e.preventDefault()
      stopPlacing()
    } else if (placingCreatureId) {
      e.preventDefault()
      stopPlacingCreature()
    } else {
      // Nothing is being placed: a right-click on an object offers the favorites menu for the one on top.
      const node = screenToNode(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())
      const top = node === null ? undefined : orderStack(tileIndex.get(node) ?? [], catalog, manualStacks[node]).find((i) => i.type === 0 && catalog?.mapObjects.some((o) => o.id === i.sid))
      if (top) {
        const name = catalog?.mapObjects.find((o) => o.id === top.sid)
        window.dispatchEvent(new CustomEvent(FAVORITE_MENU_EVENT, { detail: { x: e.clientX, y: e.clientY, entry: { kind: 'object', sid: top.sid }, label: name ? `${localName(catalog, 'mapObjects', name)} (${top.sid})` : top.sid } }))
      }
    }
  }
  const onPointerLeaveViewport = () => {
    setHoveredNode(null)
    setIsRotateHover(false)
  }

  const zoomAt = useCallback((cursorX: number, cursorY: number, factor: number) => {
    setTransform((prev) => {
      const newScale = clampScale(prev.scale * factor)
      const worldX = (cursorX - prev.x) / prev.scale
      const worldY = (cursorY - prev.y) / prev.scale
      return { scale: newScale, x: cursorX - worldX * newScale, y: cursorY - worldY * newScale }
    })
  }, [])

  const onWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    const factor = Math.exp(-e.deltaY * 0.001)
    zoomAt(e.clientX - rect.left, e.clientY - rect.top, factor)
  }

  // Pans to a tile's center, keeping the current zoom level as-is (unlike
  // zoomTo100/fitToViewport, which both change scale) — used by the spawner
  // selector's "jump to this spawner" rows. z is converted to a screen row
  // via the same `sizeZ - 1 - z` flip the highlight-marker overlay and every
  // other screen<->world conversion in this file already use (issue #130).
  const centerOnWorld = useCallback((worldX: number, worldY: number) => {
    setTransform((prev) => ({ ...prev, x: containerSize.width / 2 - worldX * prev.scale, y: containerSize.height / 2 - worldY * prev.scale }))
  }, [containerSize])
  const centerOnTile = useCallback((x: number, z: number) => {
    centerOnWorld((x + 0.5) * BASE_CELL_PX, (sizeZ - 1 - z + 0.5) * BASE_CELL_PX)
  }, [sizeZ, centerOnWorld])

  // What the minimap draws on top of the terrain: one colour per occupied tile, and the player starts.
  const minimapSwatches = useMemo(() => {
    const out = new Map<number, string>()
    for (const [node, pick] of primaryByNode) out.set(node, GROUP_COLORS[pick.group])
    return out
  }, [primaryByNode])
  const minimapStarts = useMemo(
    () => placedObjects.filter((o) => o.type === 0 && PLAYER_START_SIDS.has(o.sid)).map((o) => ({ x: o.x, z: o.z, owner: o.spawnerInfo?.owner ?? -1 })),
    [placedObjects],
  )

  // Dev menu > Hero shots: pans to random land spots and saves what the view shows there, at the current zoom, as screenshots for the start screen.
  const [heroShotStatus, setHeroShotStatus] = useState('')
  // The busy flag has its own ref: the object below is replaced on every render, so a flag on it would be reset on a stale copy and stay set.
  const heroShotsBusyRef = useRef(false)
  const heroShotsRef = useRef({ viewportEl, sizeX, sizeZ, scale: transform.scale, waterMap, centerOnTile })
  heroShotsRef.current = { viewportEl, sizeX, sizeZ, scale: transform.scale, waterMap, centerOnTile }
  useEffect(() => {
    const onRequest = (e: Event) => {
      const request = (e as CustomEvent<HeroShotsRequest>).detail
      const live = heroShotsRef.current
      if (!live.viewportEl || heroShotsBusyRef.current || live.sizeX <= 0) return
      request.handled = true
      heroShotsBusyRef.current = true
      void (async () => {
        const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
        let saved = 0
        try {
          for (let i = 1; i <= request.count; i++) {
            const cur = heroShotsRef.current
            const rect = cur.viewportEl!.getBoundingClientRect()
            const halfW = HERO_SHOT_WIDTH / window.devicePixelRatio / 2 / (BASE_CELL_PX * cur.scale)
            const halfH = HERO_SHOT_HEIGHT / window.devicePixelRatio / 2 / (BASE_CELL_PX * cur.scale)
            const between = (min: number, max: number) => (max > min ? min + Math.random() * (max - min) : (min + max) / 2)
            let x = 0, z = 0
            if (request.stay) {
              // Only the dev dialog fading out needs to be waited for.
              await new Promise((r) => setTimeout(r, 400))
            } else {
              for (let tries = 0; tries < 40; tries++) {
                x = Math.floor(between(halfW, cur.sizeX - halfW)); z = Math.floor(between(halfH, cur.sizeZ - halfH))
                if (!cur.waterMap[z * cur.sizeX + x]) break
              }
              setHeroShotStatus(`Hero shots: moving to ${i} of ${request.count}`)
              cur.centerOnTile(x, z)
              // Time for the icon layer and the textures to catch up with the new spot.
              await new Promise((r) => setTimeout(r, 1800))
            }
            setHeroShotStatus('')
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
            const bitmap = await createImageBitmap(new Blob([await captureWindowPng()], { type: 'image/png' }))
            const k = bitmap.width / window.innerWidth
            if (rect.width * k < HERO_SHOT_WIDTH || rect.height * k < HERO_SHOT_HEIGHT) throw new Error(`the view is ${Math.round(rect.width * k)}x${Math.round(rect.height * k)} px, a shot needs ${HERO_SHOT_WIDTH}x${HERO_SHOT_HEIGHT}`)
            const canvas = document.createElement('canvas')
            canvas.width = HERO_SHOT_WIDTH; canvas.height = HERO_SHOT_HEIGHT
            const sx = Math.round((rect.left + rect.width / 2) * k - HERO_SHOT_WIDTH / 2)
            const sy = Math.round((rect.top + rect.height / 2) * k - HERO_SHOT_HEIGHT / 2)
            canvas.getContext('2d')!.drawImage(bitmap, sx, sy, HERO_SHOT_WIDTH, HERO_SHOT_HEIGHT, 0, 0, HERO_SHOT_WIDTH, HERO_SHOT_HEIGHT)
            bitmap.close()
            const png = new Uint8Array(await (await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('no image'))), 'image/png'))).arrayBuffer())
            const path = await saveScreenshotPng(`hero-${stamp}-${String(i).padStart(2, '0')}.png`, png)
            saved++
            logInfo(`Hero shot saved: ${path} (${request.stay ? 'current view' : `tile ${x},${z}`})`)
          }
          setHeroShotStatus(`Hero shots: ${saved} saved in Pictures/Screenshots`)
        } catch (err) {
          logError(`Hero shots failed: ${err instanceof Error ? err.message : String(err)}`)
          setHeroShotStatus(`Hero shots failed after ${saved}: ${err instanceof Error ? err.message : String(err)}`)
        } finally {
          heroShotsBusyRef.current = false
          window.setTimeout(() => setHeroShotStatus(''), 6000)
        }
      })()
    }
    window.addEventListener('oe:dev-hero-shots', onRequest)
    return () => window.removeEventListener('oe:dev-hero-shots', onRequest)
  }, [])

  const zoomTo100 = useCallback(() => {
    setTransform((prev) => {
      const worldX = (containerSize.width / 2 - prev.x) / prev.scale
      const worldY = (containerSize.height / 2 - prev.y) / prev.scale
      return { scale: 1, x: containerSize.width / 2 - worldX, y: containerSize.height / 2 - worldY }
    })
  }, [containerSize])

  // ── Canvas overview layer — redrawn whenever the occupied set / filter /
  // catalog changes, or whenever the canvas element itself (re)mounts. Same
  // callback-ref reasoning as viewportEl above.
  const [canvasEl, setCanvasEl] = useState<HTMLCanvasElement | null>(null)
  // Ground textures: a canvas stacked under canvasEl, shown through the base terrain fill (which gets alpha
  // 1 - strength while textures are on), so swatches, tints, roads and icons above stay untouched. Strength 0 or
  // nothing extracted leaves the base canvas opaque, i.e. exactly the flat-colour grid.
  const [textureCanvasEl, setTextureCanvasEl] = useState<HTMLCanvasElement | null>(null)
  const biomeTextures = useBiomeTextures()
  const textureLoadProgress = useTextureLoadProgress()
  const textureStrength = biomeTextures.size > 0 && settings.terrainTextureEnabled ? TERRAIN_TEXTURE_STRENGTH : 0
  useEffect(() => {
    if (!textureCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const scale = textureScale(sizeX, sizeZ, quality.terrain)
    textureCanvasEl.width = sizeX * scale
    textureCanvasEl.height = sizeZ * scale
    const ctx = textureCanvasEl.getContext('2d')
    if (!ctx || textureStrength <= 0) return
    const patterns = buildTexturePatterns(ctx, biomeTextures, scale)
    const stagedTilesMap = paintStaged.size > 0 ? tilesMap.map((t, node) => paintStaged.get(node) ?? t) : tilesMap
    // One path per texture, filled once: far fewer fill calls than one per tile.
    const paths = new Map<TextureKey, Path2D>()
    for (let node = 0; node < sizeX * sizeZ; node++) {
      const key = textureKeyFor(stagedTilesMap[node], stagedWaterMap[node])
      if (key === null || !patterns.has(key)) continue
      let path = paths.get(key)
      if (!path) paths.set(key, (path = new Path2D()))
      path.rect((node % sizeX) * scale, (sizeZ - 1 - Math.floor(node / sizeX)) * scale, scale, scale)
    }
    for (const [key, path] of paths) {
      ctx.fillStyle = patterns.get(key)!
      ctx.fill(path)
    }
    if (settings.biomeEdgeFade) {
      const keys = stagedTilesMap.map((t, node) => textureKeyFor(t, stagedWaterMap[node]))
      drawBiomeEdgeFade(ctx, patterns, keys, sizeX, sizeZ, scale)
    }
  }, [textureCanvasEl, biomeTextures, textureStrength, tilesMap, stagedWaterMap, sizeX, sizeZ, paintStaged, quality.terrain, settings.biomeEdgeFade])
  // Cliff pieces along the edges of raised ground: the game's own cliff meshes, rendered locally (cliff-autotile.ts). Sprites are drawn
  // back to front, so a nearer wall overlaps the one behind it. Staged elevation/ramp strokes are included so a brush previews live.
  // As in the game, the upward-facing surfaces of the rock carry the ground texture of the tile's biome: each piece is baked once per biome
  // with the texture painted through its top-surface mask.
  const [cliffCanvasEl, setCliffCanvasEl] = useState<HTMLCanvasElement | null>(null)
  // Objects drawn as a bundled image (transparent webp) get no group-color swatch while their icon
  // is visible, so the terrain and neighbours show through. Zoomed out the icon layer is off, and
  // the swatch is then the only thing marking the object.
  const iconsVisibleForSwatch = BASE_CELL_PX * transform.scale >= iconLodPx
  // Zoomed out far enough that objects are not drawn, the fine detail (cliff edges, road/river textures and edge shading) is not either.
  const cliffSprites = useCliffSprites()
  const cliffLayerCacheRef = useRef<{ canvas: HTMLCanvasElement; key: unknown[]; scale: number; sizeX: number; sizeZ: number } | null>(null)
  useEffect(() => {
    if (!cliffCanvasEl || sizeX <= 0 || sizeZ <= 0 || elevationStroke) return
    const scale = textureScale(sizeX, sizeZ, quality.cliffs)
    cliffCanvasEl.width = sizeX * scale
    cliffCanvasEl.height = sizeZ * scale
    const out = cliffCanvasEl.getContext('2d')
    if (!out || !settings.showCliffs || !iconsVisibleForSwatch || !renderIndex || cliffSprites.sprites.size === 0) return
    // Baking every piece is slow, so the finished layer is kept and copied back when the layer is switched on again (wheel zoom, zooming
    // back in) with nothing it depends on changed. It is drawn on an offscreen canvas and copied to the visible one at the end.
    const cacheKey = [cliffSprites, renderIndex, biomeTextures, tilesMap, waterMap, levelsMap, climbsMap, paintLevelStaged, paintRampStaged]
    const cached = cliffLayerCacheRef.current
    if (cached && cached.scale === scale && cached.sizeX === sizeX && cached.sizeZ === sizeZ && cached.key.every((v, i) => v === cacheKey[i])) {
      out.drawImage(cached.canvas, 0, 0)
      return
    }
    const layer = document.createElement('canvas')
    layer.width = cliffCanvasEl.width
    layer.height = cliffCanvasEl.height
    const ctx = layer.getContext('2d')
    if (!ctx) return
    let levels = levelsMap
    if (paintLevelStaged.size > 0) {
      levels = levelsMap.slice()
      for (const [node, level] of paintLevelStaged) levels[node] = level
    }
    let climbs = climbsMap
    if (paintRampStaged.size > 0) {
      climbs = climbsMap.slice()
      for (const node of paintRampStaged) climbs[node] = 1
    }
    ctx.imageSmoothingQuality = 'high'
    const s = scale / RENDER_PX_PER_TILE
    const patterns = biomeTextures.size > 0 ? buildTexturePatterns(ctx, biomeTextures, scale) : new Map<TextureKey, CanvasPattern>()
    // Each piece is split into the rock and its ground shadow (the dark, semi-transparent pixels): a shadow may only fall on tiles that are not
    // higher than the piece's own tile, since a higher wall would cut it off.
    interface Baked { rock: HTMLCanvasElement; shadow: HTMLCanvasElement }
    const baked = new Map<string, Baked>()
    // The rock is tan like the game's (a plain render is greyer), and its tops carry the biome's ground texture.
    const bake = (sid: string, key: TextureKey | null, w: number, h: number): Baked | null => {
      const id = sid + '|' + key
      const known = baked.get(id)
      if (known) return known
      const img = cliffSprites.sprites.get(sid)
      if (!img) return null
      const rock = document.createElement('canvas')
      rock.width = w
      rock.height = h
      const shadow = document.createElement('canvas')
      shadow.width = w
      shadow.height = h
      const g = rock.getContext('2d')
      const sg = shadow.getContext('2d')
      if (!g || !sg) return null
      g.imageSmoothingQuality = 'high'
      g.drawImage(img, 0, 0, w, h)
      // Per pixel, not a multiply fill, which would also colour the semi-transparent shadow.
      const px = g.getImageData(0, 0, w, h)
      const sh = sg.createImageData(w, h)
      for (let i = 0; i < px.data.length; i += 4) {
        if (px.data[i + 3] < 200 && px.data[i] + px.data[i + 1] + px.data[i + 2] < 60) {
          sh.data.set(px.data.subarray(i, i + 4), i)
          px.data[i + 3] = 0
          continue
        }
        px.data[i] *= 1.18
        px.data[i + 1] *= 1.1
        px.data[i + 2] *= 0.9
      }
      g.putImageData(px, 0, 0)
      sg.putImageData(sh, 0, 0)
      const mask = cliffSprites.masks.get(sid)
      const pattern = key !== null ? patterns.get(key) : undefined
      if (mask && pattern) {
        const top = document.createElement('canvas')
        top.width = w
        top.height = h
        const t = top.getContext('2d')
        if (t) {
          t.fillStyle = pattern
          t.fillRect(0, 0, w, h)
          t.globalCompositeOperation = 'destination-in'
          t.drawImage(mask, 0, 0, w, h)
          g.globalAlpha = 0.7
          g.drawImage(top, 0, 0)
        }
      }
      const result = { rock, shadow }
      baked.set(id, result)
      return result
    }
    const placed: { baked: Baked | null; img: HTMLImageElement; x: number; y: number; w: number; h: number; node: number; rim: boolean }[] = []
    for (const piece of buildCliffPieces(sizeX, sizeZ, levels, climbs)) {
      const img = cliffSprites.sprites.get(piece.sid)
      const entry = renderIndex.objects[piece.sid]
      if (!img || !entry) continue
      const w = Math.max(1, Math.ceil(entry.w * s))
      const h = Math.max(1, Math.ceil(entry.h * s))
      const key = textureKeyFor(tilesMap[piece.node], waterMap[piece.node])
      const cx = ((piece.node % sizeX) + 0.5 + (piece.shiftX ?? 0)) * scale
      const cy = (sizeZ - 1 - Math.floor(piece.node / sizeX) + 0.5 + (piece.wall ? CLIFF_TOP_SHIFT : 0) + (piece.shiftY ?? 0)) * scale
      placed.push({ baked: bake(piece.sid, key, w, h), img, x: cx - entry.ox * s, y: cy - entry.oy * s, w, h, node: piece.node, rim: /_top_r180_/.test(piece.sid) })
    }
    // Ramps: the slope the game puts where a wall has a gap, the ground texture on the game's S-curve profile (RAMP_PROFILE). A point at
    // height h is drawn (RAMP_HEIGHT - h) * cos(camera) lower than the plateau edge it climbs to, like the wall sprites above.
    for (const ramp of buildRampSlopes(sizeX, sizeZ, levels, climbs)) {
      const pattern = patterns.get(textureKeyFor(tilesMap[ramp.node], waterMap[ramp.node]) as TextureKey)
      if (!pattern) continue
      const cx = (ramp.node % sizeX) + 0.5
      const cz = sizeZ - 1 - Math.floor(ramp.node / sizeX) + 0.5
      // Screen position (in tiles) of the point p along the climb (0 low edge, 1 high edge) and v across it, at height h.
      const at = (p: number, v: number, h: number): [number, number] => [
        (cx + (p - 0.5) * ramp.dx - v * ramp.dz) * scale,
        (cz - (p - 0.5) * ramp.dz - v * ramp.dx + (RAMP_HEIGHT - h) * CAMERA_COS) * scale,
      ]
      for (let i = 0; i + 1 < RAMP_PROFILE.length; i++) {
        const [p0, h0] = RAMP_PROFILE[i]
        const [p1, h1] = RAMP_PROFILE[i + 1]
        // A hair wider across, so neighbouring ramp tiles do not show a seam.
        const quad = [at(p0, -0.505, h0), at(p0, 0.505, h0), at(p1, 0.505, h1), at(p1, -0.505, h1)]
        const path = new Path2D()
        quad.forEach(([x, y], k) => (k === 0 ? path.moveTo(x, y) : path.lineTo(x, y)))
        path.closePath()
        ctx.fillStyle = pattern
        ctx.fill(path)
        // Diffuse light on the slope, against flat ground: darker facing away from the east, lighter facing it.
        const g = (h1 - h0) / (p1 - p0)
        // Light from the north-east, 50 degrees above the horizon.
        const lightUp = Math.sin((50 * Math.PI) / 180)
        const lightEast = Math.cos((50 * Math.PI) / 180) / Math.SQRT2
        const lightNorth = lightEast
        const lit = (-g * (ramp.dx * lightEast + ramp.dz * lightNorth) + lightUp) / Math.sqrt(1 + g * g) / lightUp
        // 0 at both ends of the ramp, 1 in the middle (sine of the strip's midpoint along the climb).
        const fade = Math.sin(Math.PI * ((p0 + p1) / 2))
        const DARK = 0.4   // darkest alpha, west-facing mid-section
        const LIGHT = 0.25  // lightest alpha, east-facing mid-section
        ctx.fillStyle = lit < 1 ? `rgba(0,0,0,${fade * DARK})` : `rgba(255,255,210,${fade * LIGHT})`
        ctx.fill(path)
      }
    }
    // Shadows first (under every rock), each clipped to the tiles around its piece that are not higher than the piece's tile.
    for (const p of placed) {
      if (!p.baked) continue
      const tx = p.node % sizeX
      const tz = Math.floor(p.node / sizeX)
      const clip = new Path2D()
      for (let dz = -3; dz <= 3; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = tx + dx
          const nz = tz + dz
          if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ || (levels[nz * sizeX + nx] ?? 0) > (levels[p.node] ?? 0)) continue
          clip.rect(nx * scale, (sizeZ - 1 - nz) * scale, scale, scale)
        }
      }
      ctx.save()
      ctx.clip(clip)
      ctx.drawImage(p.baked.shadow, p.x, p.y)
      ctx.restore()
    }
    // Rocks: higher ground to the south is nearer to the camera and hides what lies behind it, so a piece is cut away where it reaches over
    // a higher tile south of its own (a lowered area's side walls and corner piles would otherwise show below its south rim). The rim that
    // belongs to that very wall (high ground to the south, turn 180) is the exception: it sits on that boundary.
    for (const p of placed) {
      let hidden: Path2D | null = null
      if (!p.rim) {
        const tx = p.node % sizeX
        const tz = Math.floor(p.node / sizeX)
        for (let dz = 1; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = tx + dx
            const nz = tz - dz
            if (nx < 0 || nz < 0 || nx >= sizeX || (levels[nz * sizeX + nx] ?? 0) <= (levels[p.node] ?? 0)) continue
            hidden ??= new Path2D()
            hidden.rect(nx * scale, (sizeZ - 1 - nz) * scale + 0.25 * scale, scale, scale)
          }
        }
      }
      ctx.save()
      if (hidden) {
        const keep = new Path2D()
        keep.rect(p.x - 2, p.y - 2, p.w + 4, p.h + 4)
        keep.addPath(hidden)
        ctx.clip(keep, 'evenodd')
      }
      if (p.baked) ctx.drawImage(p.baked.rock, p.x, p.y)
      else ctx.drawImage(p.img, p.x, p.y, p.w, p.h)
      ctx.restore()
    }
    cliffLayerCacheRef.current = { canvas: layer, key: cacheKey, scale, sizeX, sizeZ }
    out.drawImage(layer, 0, 0)
  }, [cliffCanvasEl, cliffSprites, renderIndex, biomeTextures, tilesMap, waterMap, settings.showCliffs, iconsVisibleForSwatch, levelsMap, climbsMap, paintLevelStaged, paintRampStaged, sizeX, sizeZ, quality.cliffs, elevationStroke])
  useEffect(() => {
    if (!canvasEl || sizeX <= 0 || sizeZ <= 0) return
    const canvas = canvasEl
    canvas.width = sizeX
    canvas.height = sizeZ
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    // Base pass: every tile gets its light terrain/water fill, occupied or
    // not — this is what makes the grid readable even with all filters off.
    // An in-progress (not yet committed) Paint Terrain drag stroke wins over
    // the committed tilesMap value — same `terrainFillColor()` call as
    // committed tiles, just fed the in-progress value, so a mid-stroke tile
    // renders pixel-identical to what committing will produce (issue #195
    // Phase 1 pattern). Water has no in-progress buffer — it applies
    // immediately on click, so waterMap already reflects it by the next render.
    // Shared with GenerateRandomMapDialog.tsx's own live-preview canvas
    // (`paintTerrainCanvas`) so both stay in sync by construction.
    const stagedTilesMap = paintStaged.size > 0 ? tilesMap.map((t, node) => paintStaged.get(node) ?? t) : tilesMap
    paintTerrainCanvas(ctx, sizeX, sizeZ, stagedTilesMap, stagedWaterMap, settings.terrainOpacity, undefined, 1 - textureStrength)
    // Occupied-tile pass: opaque group-color swatch on top, as before.
    for (const [node, top] of primaryByNode) {
      // Fog drawn as particles has no swatch of its own: the object under it (if any) keeps its colour.
      const particle = (sid: string) => (settings.fogParticles && (isFogSid(sid) || isSmokeSid(sid))) || (settings.fogParticles && (fireflyGlow(sid) !== undefined || isFireSid(sid)))
      const pick = particle(top.primary.sid) ? stackByNode.get(node)?.find((p) => !particle(p.primary.sid)) : top
      if (!pick) continue
      const under = iconsVisibleForSwatch && settings.iconImagesEnabled && hasObjectRender(renderSidFor(pick.primary))
        ? underlayByNode.get(node)
        : undefined
      if (iconsVisibleForSwatch && settings.iconImagesEnabled && hasObjectRender(renderSidFor(pick.primary)) && !under) continue
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      ctx.fillStyle = GROUP_COLORS[(under ?? pick).group]
      ctx.fillRect(x, sizeZ - 1 - z, 1, 1)
    }
    // Road/river rendering moved to a dedicated sub-tile-resolution canvas
    // (lineFeatureCanvasEl below) — a real river/road only covers roughly a
    // third of a tile's width (confirmed against reference screenshots),
    // not the whole tile, which this 1px/tile canvas has no resolution to
    // draw correctly.
    // Elevation tint pass: translucent darker/lighter fill over every
    // level -1 / level 1 tile (src/lib/map-grid/elevation-shading.ts),
    // toggle-gated. On top of the occupied swatch pass (translucent, so the
    // category color underneath stays legible) but before the blocked-tile
    // pass below.
    if (settings.showElevationShading || elevationStroke) {
      // Mid-stroke with shading off, only the tiles being painted get it; the rest of the map keeps its cliffs as they were.
      const tinted = settings.showElevationShading
        ? elevationTintMap.entries()
        : [...paintLevelStaged.keys()].flatMap((node) => { const tint = elevationTintMap.get(node); return tint ? [[node, tint] as const] : [] })
      for (const [node, tint] of tinted) {
        const x = node % sizeX
        const z = Math.floor(node / sizeX)
        ctx.fillStyle = tint === 'lighter' ? 'rgba(255, 255, 255, 0.3)' : 'rgba(0, 0, 0, 0.2)'
        ctx.fillRect(x, sizeZ - 1 - z, 1, 1)
      }
    }
  }, [
    canvasEl, primaryByNode, underlayByNode, stackByNode, settings.fogParticles, tilesMap, stagedWaterMap, sizeX, sizeZ, settings.terrainOpacity, textureStrength,
    settings.showElevationShading, elevationStroke, paintLevelStaged, elevationTintMap, paintStaged, iconsVisibleForSwatch, settings.iconImagesEnabled, renderIndex,
  ])

  // ── Road/river line-feature canvas — a SEPARATE, higher-internal-
  // resolution element (SUBPX subpixels per tile, same technique the
  // staged-outline canvases below already use) since canvasEl above is
  // exactly 1 canvas pixel per tile and has no resolution to draw anything
  // narrower than a full tile. A real river/road covers roughly a third of
  // a tile's width, confirmed against reference screenshots (a river
  // winds through the CENTER of the tiles it occupies, with plenty of
  // terrain visible on either side) — BAND_SUBPX below matches that
  // proportion. Connectivity-aware (connectedDirections, tile-
  // connectivity.ts): each occupied tile draws a small centered band, plus
  // an arm extending toward every cardinal neighbor that also has the same
  // feature, so a painted stroke reads as one continuous line rather than
  // a row of disconnected dots — still an abstract representative line,
  // not real game graphics (per the original ask), just shaped instead of
  // a flat full-tile fill. Live-preview data (paintRoadStaged/riverStaged)
  // merges in exactly like every other paint tool's preview.
  // Water as a translucent plane over the cliff walls, with the game's ripple shading and glints (water-surface.ts). The pit's walls show
  // faintly through it and the rim stones stand out of it, as in GME. Stacked after the cliff canvas.
  const waterSurface = useWaterSurface()
  const [waterCanvasEl, setWaterCanvasEl] = useState<HTMLCanvasElement | null>(null)
  const waterLayerCacheRef = useRef<{ canvas: HTMLCanvasElement; waterMap: typeof waterMap; surface: HTMLCanvasElement; scale: number; sizeX: number; sizeZ: number } | null>(null)
  useEffect(() => {
    if (!waterCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const scale = textureScale(sizeX, sizeZ, quality.cliffs)
    waterCanvasEl.width = sizeX * scale
    waterCanvasEl.height = sizeZ * scale
    const ctx = waterCanvasEl.getContext('2d')
    if (!ctx || !settings.waterSurface || !iconsVisibleForSwatch || !waterSurface) return
    // The shore fade (32 strips over every shore edge) is what makes this slow, so the finished layer is kept and only copied back when the
    // layer is switched on again or the canvas is remounted; it is rebuilt only when the water, its size or the texture changed.
    // Tiles a Level stroke is raising out of the water are cut out of the finished layer, so the cache itself stays valid for the stroke.
    const cutOutStroke = () => {
      for (const node of waterClearedByStroke) ctx.clearRect((node % sizeX) * scale, (sizeZ - 1 - Math.floor(node / sizeX)) * scale, scale, scale)
    }
    const cached = waterLayerCacheRef.current
    if (cached && cached.waterMap === waterMap && cached.surface === waterSurface && cached.scale === scale && cached.sizeX === sizeX && cached.sizeZ === sizeZ) {
      ctx.drawImage(cached.canvas, 0, 0)
      cutOutStroke()
      return
    }
    const layer = document.createElement('canvas')
    layer.width = waterCanvasEl.width
    layer.height = waterCanvasEl.height
    const lctx = layer.getContext('2d')
    if (!lctx) return
    // One path per water type: each type has its own colour in the game (terrain-colors.ts WATER_BASE_COLORS).
    const path = new Path2D()
    const pathsByType = new Map<number, Path2D>()
    for (let node = 0; node < sizeX * sizeZ; node++) {
      const waterId = waterMap[node]
      if (!waterId) continue
      let typePath = pathsByType.get(waterId)
      if (!typePath) pathsByType.set(waterId, (typePath = new Path2D()))
      const x = (node % sizeX) * scale
      const y = (sizeZ - 1 - Math.floor(node / sizeX)) * scale
      typePath.rect(x, y, scale, scale)
      path.rect(x, y, scale, scale)
    }
    for (const [waterId, typePath] of pathsByType) {
      lctx.fillStyle = waterOverlayColor(waterId, WATER_SURFACE_ALPHA)
      lctx.fill(typePath)
    }
    const pattern = waterSurfacePattern(lctx, waterSurface, scale)
    if (pattern) {
      lctx.fillStyle = pattern
      lctx.fill(path)
    }
    fadeWaterShore(lctx, (node) => !!waterMap[node], sizeX, sizeZ, scale)
    waterLayerCacheRef.current = { canvas: layer, waterMap, surface: waterSurface, scale, sizeX, sizeZ }
    ctx.drawImage(layer, 0, 0)
    cutOutStroke()
  }, [waterCanvasEl, waterSurface, waterMap, waterClearedByStroke, sizeX, sizeZ, settings.waterSurface, iconsVisibleForSwatch, quality.cliffs])
  const [lineFeatureCanvasEl, setLineFeatureCanvasEl] = useState<HTMLCanvasElement | null>(null)
  // Tiles whose top object hides a road/river under it (a flat swatch, not a picture). The line canvas is expensive to redraw, so this keeps
  // its previous Set when an edit (rotating a tree) doesn't change which tiles are covered; depending on primaryByNode redrew it every edit.
  const coveredLineNodesRef = useRef<Set<number>>(new Set())
  const coveredLineNodes = useMemo(() => {
    const next = new Set<number>()
    for (const [node, pick] of primaryByNode) {
      if (!(iconsVisibleForSwatch && settings.iconImagesEnabled && hasObjectRender(renderSidFor(pick.primary)))) next.add(node)
    }
    const prev = coveredLineNodesRef.current
    if (prev.size === next.size && [...next].every((n) => prev.has(n))) return prev
    coveredLineNodesRef.current = next
    return next
    // renderIndex: hasObjectRender reads the render store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primaryByNode, iconsVisibleForSwatch, settings.iconImagesEnabled, renderIndex])
  const lineTextures = useLineTextures()
  const roadStrokes = useRoadStrokes()
  const riverSprites = useRiverSprites()
  useEffect(() => {
    if (!lineFeatureCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const canvas = lineFeatureCanvasEl
    // Textured: a finer canvas (within the draw quality's limits) and a slightly wider band, so the texture reads; flat colours keep the coarse one.
    const texturesOn = settings.lineFeatureTextures && iconsVisibleForSwatch
    const textured = texturesOn && lineTextures.size > 0
    const strokedRoads = texturesOn && roadStrokes !== null
    const strokedRivers = texturesOn && riverSprites.size > 0 && renderIndex !== null
    const SUBPX = textured || strokedRoads || strokedRivers ? layerPxPerTile({ ...quality.lines, pxPerTile: strokedRoads || strokedRivers ? quality.lines.pxPerTile : Math.min(32, quality.lines.pxPerTile) }, sizeX, sizeZ, 12) : 12
    const BAND = textured || strokedRoads || strokedRivers ? SUBPX * 0.3 : 3.5
    const OFFSET = Math.floor((SUBPX - BAND) / 2)
    canvas.width = sizeX * SUBPX
    canvas.height = sizeZ * SUBPX
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const mergedRoadId = (node: number): number => (erasedLine.has(node) ? 0 : paintRoadStaged.get(node) ?? roadsMap[node] ?? 0)
    const hasRoad = (node: number) => mergedRoadId(node) !== 0
    const hasRiver = (node: number) => (riverNodes.has(node) && !erasedLine.has(node)) || riverStaged.has(node)

    // Edge shading (user-requested, settings-flagged): darkest right at a
    // shaded edge, fading gradually toward the lighter base color at the
    // opposite/center side, rather than a single flat dark line. `offset`
    // is 0 at the near (start) side of the strip's short axis, BAND-1 at
    // the far side; `near`/`far` say which of those two sides is an outer
    // edge that should be shaded at all (a strip can have one or both).
    const MAX_SHADE_ALPHA = 0.2
    const shadeAlphaAt = (offset: number, near: boolean, far: boolean): number => {
      if (!near && !far) return 0
      const distFromShadedEdge = near && far ? Math.min(offset, BAND - 1 - offset) : near ? offset : BAND - 1 - offset
      return MAX_SHADE_ALPHA * Math.max(0, 1 - distFromShadedEdge / (BAND - 1))
    }
    // A horizontal strip [xStart, xStart+width) that's BAND subpixels tall
    // starting at yTop — shades its top row (near) and/or bottom row (far).
    const shadeHorizontal = (xStart: number, width: number, yTop: number, near: boolean, far: boolean) => {
      for (let row = 0; row < BAND; row++) {
        const alpha = shadeAlphaAt(row, near, far)
        if (alpha <= 0) continue
        ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`
        ctx.fillRect(xStart, yTop + row, width, 1)
      }
    }
    // A vertical strip [yStart, yStart+height) that's BAND subpixels wide
    // starting at xLeft — shades its left column (near) and/or right (far).
    const shadeVertical = (yStart: number, height: number, xLeft: number, near: boolean, far: boolean) => {
      for (let col = 0; col < BAND; col++) {
        const alpha = shadeAlphaAt(col, near, far)
        if (alpha <= 0) continue
        ctx.fillStyle = `rgba(0, 0, 0, ${alpha})`
        ctx.fillRect(xLeft + col, yStart, 1, height)
      }
    }

    // One repeating pattern per texture, a copy spanning 2 tiles.
    const patterns = new Map<LineTextureKey, CanvasPattern>()
    if (textured) {
      for (const [key, src] of lineTextures) {
        const size = Math.round(SUBPX * 2)
        const tile = document.createElement('canvas')
        tile.width = tile.height = size
        tile.getContext('2d')?.drawImage(src, 0, 0, size, size)
        const pattern = ctx.createPattern(tile, 'repeat')
        if (pattern) patterns.set(key, pattern)
      }
    }
    const fillFor = (kind: 'road1' | 'road2' | 'river', color: string): string | CanvasPattern =>
      patterns.get(kind === 'road2' ? 'stone' : kind === 'road1' ? 'dirt' : 'water') ?? color
    // An object drawn as a picture lets the road or river show through its transparent parts; only a flat swatch (no picture) hides it.
    const coversLine = (node: number) => coveredLineNodes.has(node)
    const drawBand = (node: number, color: string | CanvasPattern, hasFeature: (n: number) => boolean) => {
      if (coversLine(node)) return
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      const baseX = x * SUBPX
      const baseY = (sizeZ - 1 - z) * SUBPX
      const dirs = connectedDirections(node, hasFeature, sizeX, sizeZ)
      ctx.fillStyle = color
      ctx.fillRect(baseX + OFFSET, baseY + OFFSET, BAND, BAND)
      for (const dir of dirs) {
        if (dir === 'E') ctx.fillRect(baseX + OFFSET + BAND, baseY + OFFSET, SUBPX - OFFSET - BAND, BAND)
        else if (dir === 'W') ctx.fillRect(baseX, baseY + OFFSET, OFFSET, BAND)
        else if (dir === 'N') ctx.fillRect(baseX + OFFSET, baseY, BAND, OFFSET)
        else if (dir === 'S') ctx.fillRect(baseX + OFFSET, baseY + OFFSET + BAND, BAND, SUBPX - OFFSET - BAND)
      }
      // Optional edge shading — see shadeHorizontal/shadeVertical's own doc
      // comments for the gradient itself. Applied along the LONG edges only
      // (parallel to the direction of travel), never the short end-cap
      // edges, semi-transparent black over whatever color was just filled
      // so it works uniformly for both road colors and the river color
      // without a per-color darken table.
      // The switch is hidden while textured roads and rivers are on, so shading is off then whatever its saved value.
      if (!settings.lineFeatureShading || !iconsVisibleForSwatch || texturesOn || dirs.length === 0) return
      const hasH = dirs.includes('E') || dirs.includes('W')
      const hasV = dirs.includes('N') || dirs.includes('S')
      if (hasH && !hasV) {
        // Pure horizontal (a straight run, or a single E/W dead-end) — one
        // continuous strip across the whole span, including the center,
        // shaded on both long edges (fading toward the lighter middle row).
        const left = dirs.includes('W') ? baseX : baseX + OFFSET
        const right = dirs.includes('E') ? baseX + SUBPX : baseX + OFFSET + BAND
        shadeHorizontal(left, right - left, baseY + OFFSET, true, true)
      } else if (hasV && !hasH) {
        // Pure vertical — same as above, rotated.
        const top = dirs.includes('N') ? baseY : baseY + OFFSET
        const bottom = dirs.includes('S') ? baseY + SUBPX : baseY + OFFSET + BAND
        shadeVertical(top, bottom - top, baseX + OFFSET, true, true)
      } else if (dirs.length === 2) {
        // A clean 90° turn (exactly one horizontal + one vertical arm) —
        // shade only the OUTER (convex) edge, which runs continuously from
        // the far end of one arm, straight through the center, to the far
        // end of the other arm (fading toward the inner/lighter side); the
        // INNER (concave) notch where the two arms meet is left unshaded
        // entirely, not just uncrossed.
        const hDir = dirs.includes('E') ? 'E' : 'W'
        const vDir = dirs.includes('N') ? 'N' : 'S'
        const hLeft = hDir === 'W' ? baseX : baseX + OFFSET
        const hRight = hDir === 'E' ? baseX + SUBPX : baseX + OFFSET + BAND
        shadeHorizontal(hLeft, hRight - hLeft, baseY + OFFSET, vDir === 'S', vDir === 'N')
        const vTop = vDir === 'N' ? baseY : baseY + OFFSET
        const vBottom = vDir === 'S' ? baseY + SUBPX : baseY + OFFSET + BAND
        shadeVertical(vTop, vBottom - vTop, baseX + OFFSET, hDir === 'E', hDir === 'W')
      } else {
        // 3+ directions (join/cross) — no single outer/inner edge exists,
        // so shade each arm's own body only (both its long edges, fading
        // toward its own lighter middle), avoiding any full-span strip
        // crossing through the shared center square.
        if (dirs.includes('E')) shadeHorizontal(baseX + OFFSET + BAND, SUBPX - OFFSET - BAND, baseY + OFFSET, true, true)
        if (dirs.includes('W')) shadeHorizontal(baseX, OFFSET, baseY + OFFSET, true, true)
        if (dirs.includes('N')) shadeVertical(baseY, OFFSET, baseX + OFFSET, true, true)
        if (dirs.includes('S')) shadeVertical(baseY + OFFSET + BAND, SUBPX - OFFSET - BAND, baseX + OFFSET, true, true)
      }
    }

    const tileCount = sizeX * sizeZ
    if (strokedRoads && roadStrokes) {
      // The game's own road strokes, one per connection (road-strokes.ts).
      const roadAt = (node: number) => mergedRoadId(node)
      const segments = buildRoadSegments(sizeX, sizeZ, roadAt).filter((seg) => !(coversLine(seg.az * sizeX + seg.ax) && coversLine(seg.bz * sizeX + seg.bx)))
      const lone = buildLoneRoadTiles(sizeX, sizeZ, roadAt).filter((l) => !coversLine(l.z * sizeX + l.x))
      drawRoads(ctx, roadStrokes, segments, lone, SUBPX, sizeZ, buildFusedRoadTiles(sizeX, sizeZ, roadAt).filter((f) => !coversLine(f.z * sizeX + f.x)))
    } else if (roadsMap.length === tileCount) {
      for (let node = 0; node < tileCount; node++) {
        const roadId = mergedRoadId(node)
        if (!roadId) continue
        drawBand(node, fillFor(roadId === 2 ? 'road2' : 'road1', ROAD_BASE_COLORS[roadId] ?? ROAD_BASE_COLORS[1]), hasRoad)
      }
    }
    // The game's river pieces: one render per tile, chosen by its connections (river-tiles.ts); the flat band where one is missing.
    const riverLayer = strokedRivers && settings.waterSurface && waterSurface ? document.createElement('canvas') : null
    if (riverLayer) {
      riverLayer.width = canvas.width
      riverLayer.height = canvas.height
    }
    const riverLayerCtx = riverLayer?.getContext('2d') ?? null
    if (riverLayerCtx) riverLayerCtx.imageSmoothingQuality = 'high'
    const drawRiver = (node: number) => {
      const sid = (() => {
        const dirs = connectedDirections(node, hasRiver, sizeX, sizeZ)
        // While the eraser runs, the pieces next to an erased tile are drawn from what is left, not from the shape stored for them.
        const mask = (erasedLine.size === 0 ? riverNodes.get(node)?.s : undefined) ?? (dirs.includes('E') ? 1 : 0) + (dirs.includes('W') ? 2 : 0) + (dirs.includes('N') ? 4 : 0) + (dirs.includes('S') ? 8 : 0)
        return riverSid(mask, node)
      })()
      const sprite = strokedRivers ? riverSprites.get(sid) : undefined
      const entry = renderIndex?.objects[sid]
      if (!sprite || !entry) {
        drawBand(node, fillFor('river', RIVER_BASE_COLOR), hasRiver)
        return
      }
      if (coversLine(node)) return
      const k = SUBPX / RENDER_PX_PER_TILE
      const target = riverLayerCtx ?? ctx
      target.drawImage(sprite, ((node % sizeX) + 0.5) * SUBPX - entry.ox * k, (sizeZ - 1 - Math.floor(node / sizeX) + 0.5) * SUBPX - entry.oy * k, sprite.width * k, sprite.height * k)
    }
    ctx.imageSmoothingQuality = 'high'
    for (const node of riverNodes.keys()) if (!erasedLine.has(node)) drawRiver(node)
    for (const node of riverStaged) {
      if (!riverNodes.has(node)) drawRiver(node)
    }
    // The ripple shading and glints go on the river pieces only (not on a road beneath them), hence the separate layer.
    if (riverLayer && riverLayerCtx && waterSurface) {
      const pattern = waterSurfacePattern(riverLayerCtx, waterSurface, SUBPX)
      if (pattern) {
        riverLayerCtx.globalCompositeOperation = 'source-atop'
        riverLayerCtx.fillStyle = pattern
        riverLayerCtx.fillRect(0, 0, riverLayer.width, riverLayer.height)
      }
      ctx.drawImage(riverLayer, 0, 0)
    }
  }, [lineFeatureCanvasEl, waterSurface, settings.waterSurface, sizeX, sizeZ, roadsMap, paintRoadStaged, riverNodes, riverStaged, erasedLine, coveredLineNodes, iconsVisibleForSwatch, settings.lineFeatureShading, settings.lineFeatureTextures, lineTextures, roadStrokes, riverSprites, renderIndex, quality.lines])

  // ── Blocked-tile overlay canvas — a SEPARATE, top-stacked element (not one
  // more pass on canvasEl above) so the red tint paints over every tile
  // regardless of type, including the ones with a rendered object icon. The
  // icon layer below is DOM, stacked visually on top of canvasEl — a pass
  // added there would still render underneath every icon, which is exactly
  // the "overlay doesn't go on top of the map objects" bug this fixes. This
  // canvas is placed after the icon layer in the JSX instead, so it paints
  // over icons too. Same 1-unit-per-tile pixelated technique, same cheap
  // cost class as every other canvas layer here.
  // Staged (not yet committed) objects of the brushes, as flat group-coloured blocks for when the grid is zoomed out too far for their icons
  // (stagedXxxIcons below only draw once icons are visible). A separate small canvas, so a stroke does not repaint the terrain canvas.
  const stagedSwatches = useMemo(() => {
    const out = new Map<number, string>()
    if (iconsVisibleForSwatch) return out
    const add = (node: number, sid: string, type: 0 | 2 = 0) => {
      const group = groupOf({ key: '', type, id: -1, sid, x: 0, z: 0, node }, catalog)
      if (group) out.set(node, GROUP_COLORS[group])
    }
    for (const [node, sid] of paintObjectStaged) add(node, sid)
    for (const { node, sid } of obstacleStaged) add(node, sid)
    for (const { node, sid } of treeStaged) add(node, sid)
    for (const [node, sid] of interactableStaged) add(node, sid)
    for (const [node, sid] of resourceStaged) add(node, sid)
    for (const node of squadStaged.keys()) {
      add(node, 'random-squad', 2)
      if (squadPlaceResourceAbove && node + sizeX < sizeX * sizeZ) add(node + sizeX, 'random-res')
    }
    return out
  }, [iconsVisibleForSwatch, catalog, paintObjectStaged, obstacleStaged, treeStaged, interactableStaged, resourceStaged, squadStaged, squadPlaceResourceAbove, sizeX, sizeZ])
  const [stagedSwatchCanvasEl, setStagedSwatchCanvasEl] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!stagedSwatchCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const canvas = stagedSwatchCanvasEl
    canvas.width = sizeX
    canvas.height = sizeZ
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, sizeX, sizeZ)
    for (const [node, color] of stagedSwatches) {
      ctx.fillStyle = color
      ctx.fillRect(node % sizeX, sizeZ - 1 - Math.floor(node / sizeX), 1, 1)
    }
  }, [stagedSwatchCanvasEl, stagedSwatches, sizeX, sizeZ])
  const [blockedCanvasEl, setBlockedCanvasEl] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!blockedCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const canvas = blockedCanvasEl
    canvas.width = sizeX
    canvas.height = sizeZ
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, sizeX, sizeZ)
    if (!settings.showBlockedTiles) return
    ctx.fillStyle = 'rgba(220, 38, 38, 0.6)'
    for (const node of blockedTileSet) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      ctx.fillRect(x, sizeZ - 1 - z, 1, 1)
    }
    ctx.fillStyle = 'rgba(85,255,65,0.6)'
    // A tile that is blocked stays red: red under green mixed into a colour that is hard to read.
    for (const node of entranceTileSet) {
      if (blockedTileSet.has(node)) continue
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      ctx.fillRect(x, sizeZ - 1 - z, 1, 1)
    }
  }, [blockedCanvasEl, sizeX, sizeZ, settings.showBlockedTiles, blockedTileSet, entranceTileSet])

  // The selection area: tiles outside it are dimmed, and the fuzzy edge band is tinted amber.
  const [areaCanvasEl, setAreaCanvasEl] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!areaCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    areaCanvasEl.width = sizeX
    areaCanvasEl.height = sizeZ
    const ctx = areaCanvasEl.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, sizeX, sizeZ)
    if (!areaMask) return
    const image = ctx.createImageData(sizeX, sizeZ)
    for (let node = 0; node < areaMask.length; node++) {
      const x = node % sizeX
      const z = (node - x) / sizeX
      const at = ((sizeZ - 1 - z) * sizeX + x) * 4
      if (!areaMask[node]) { image.data[at + 3] = 90 }
      else if (areaEdge?.[node]) { image.data[at] = 245; image.data[at + 1] = 158; image.data[at + 2] = 11; image.data[at + 3] = 80 }
    }
    ctx.putImageData(image, 0, 0)
  }, [areaCanvasEl, sizeX, sizeZ, areaMask, areaEdge])

  // ── Player Areas overlay canvas — a translucent fill per zone id
  // (zone-colors.ts), skipping unpainted (0) tiles entirely. Stacked right
  // after the base terrain canvas and before the line-feature canvas (see
  // that canvas's own JSX comment) so a road/river still draws its ink on
  // top of a zone fill, matching every other overlay's own "what layers
  // over what" convention here.
  const [zoneCanvasEl, setZoneCanvasEl] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!zoneCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const canvas = zoneCanvasEl
    canvas.width = sizeX
    canvas.height = sizeZ
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, sizeX, sizeZ)
    if (!settings.showPlayerAreas) return
    for (let node = 0; node < sizeX * sizeZ; node++) {
      const zoneId = paintZoneStaged.get(node) ?? customAreasPainting[node] ?? 0
      if (zoneId === 0) continue
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      ctx.fillStyle = colorForZone(zoneId)
      ctx.globalAlpha = 0.35
      ctx.fillRect(x, sizeZ - 1 - z, 1, 1)
    }
    ctx.globalAlpha = 1
  }, [zoneCanvasEl, sizeX, sizeZ, settings.showPlayerAreas, customAreasPainting, paintZoneStaged])

  // ── Terrain-paint "pending" indicator canvas (issue #167 Phase D, redone
  // for issue #195 Phase 1) — the base canvasEl pass above now already
  // renders a staged tile with its real, final `terrainFillColor()`, so this
  // canvas's only remaining job is marking WHICH tiles are still unsaved, not
  // showing what they'll look like. A flat color fill can't do that without
  // distorting the now-accurate color underneath, so this draws a thin
  // outline instead — which needs sub-tile precision this canvas's siblings
  // don't (they're exactly 1 canvas pixel per tile, CSS-scaled up). Internal
  // resolution is bumped to SUBPX-per-tile just for this canvas; its CSS
  // display size (set in the JSX) stays identical to every other layer, so
  // it still lines up pixel-for-pixel on screen.
  const [paintCanvasEl, setPaintCanvasEl] = useState<HTMLCanvasElement | null>(null)
  useEffect(() => {
    if (!paintCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    const canvas = paintCanvasEl
    const SUBPX = 8
    canvas.width = sizeX * SUBPX
    canvas.height = sizeZ * SUBPX
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // No outline is drawn: the thick black border read as a distracting
    // artifact while dragging, and the base canvas already shows the staged
    // tile in its final colour (same reasoning as road/water below).
  }, [paintCanvasEl, sizeX, sizeZ, paintStaged])

  // Object paint has no "pending" outline canvas (user-requested removal, as for Road below): the real catalog icon of each staged
  // stamp renders via `stagedObjectPaintIcons`, and a thick green square on every tile's centre read as an artifact.

  // Level has no "pending" outline canvas either (user-requested removal: blue squares around every drawn tile looked bad): the staged
  // elevation shows through the base canvas's elevation shading, which is forced on while the stroke is down.

  // Road has no in-progress-stroke outline canvas (user-requested removal —
  // it read as a distracting thick square border around every tile while
  // painting) — the real color already renders live via lineFeatureCanvasEl
  // above (paintRoadStaged merges straight into that), so there's nothing
  // extra worth outlining, same reasoning Water already had.

  // Water has no in-progress-stroke outline canvas (unlike Terrain/Level/
  // Objects) — a click applies immediately, so there's nothing pending to
  // outline by the time this would render.

  // ── Windowed DOM layer ──────────────────────────────────────────────────────
  const effectiveCellPx = BASE_CELL_PX * transform.scale
  const showIcons = effectiveCellPx >= iconLodPx

  const iconSize = BASE_CELL_PX

  // No margin beyond the screen edge: every extra mounted icon makes panning at far zoom-out (ultra) visibly choppier, and the edge shows no gaps.
  const visibleRange = useMemo(
    () => getVisibleRange(
      { translateX: transform.x, translateY: transform.y, scale: transform.scale },
      containerSize,
      { sizeX, sizeZ },
      BASE_CELL_PX,
      0,
    ),
    [transform, containerSize, sizeX, sizeZ],
  )

  // Every drawn single-tile object, not only the top of each stack: objects placed on top of each other all show, in stack order.
  const visibleCells = useMemo(() => {
    if (!showIcons || sizeX <= 0 || sizeZ <= 0) return []
    const cells: { x: number; z: number; node: number; pick: { primary: PlacedObject; group: GridGroup; count: number } }[] = []
    // visibleRange.zMin/zMax are screen rows (top-down pixel space); convert
    // each to its data z via the same sizeZ-1-z flip used everywhere else.
    for (let screenRow = visibleRange.zMin; screenRow <= visibleRange.zMax; screenRow++) {
      const z = sizeZ - 1 - screenRow
      for (let x = visibleRange.xMin; x <= visibleRange.xMax; x++) {
        const node = z * sizeX + x
        const stack = stackByNode.get(node)
        if (!stack) continue
        for (const pick of stack) {
          // Multi-tile footprints (issue #167) get one bigger icon spanning
          // their bounding box instead — see multiTileIcons below — so skip
          // them here to avoid rendering the same object once per cell.
          const cells1 = pick.primary.type !== 2 ? footprintCellsByKey.get(pick.primary.key) : undefined
          const bounds1 = cells1 ? footprintIconBounds(cells1) : null
          if (bounds1 && (bounds1.maxX > bounds1.minX || bounds1.maxZ > bounds1.minZ)) continue
          cells.push({ x, z, node, pick })
        }
      }
    }
    return cells
  }, [showIcons, visibleRange, sizeX, sizeZ, stackByNode, footprintCellsByKey])

  // The fog tiles in view, drawn as particles when that setting is on (the icon then keeps only its sparkle).
  const { fogTiles, smokeTiles } = useMemo(() => {
    const fog: { x: number; row: number; node: number }[] = []
    const smoke: { x: number; row: number; node: number }[] = []
    if (!settings.fogParticles) return { fogTiles: fog, smokeTiles: smoke }
    for (const c of visibleCells) {
      const tile = { x: c.x, row: sizeZ - 1 - c.z, node: c.node }
      if (isFogSid(c.pick.primary.sid)) fog.push(tile)
      else if (isSmokeSid(c.pick.primary.sid)) smoke.push(tile)
    }
    return { fogTiles: fog, smokeTiles: smoke }
  }, [settings.fogParticles, visibleCells, sizeZ])

  const { fireflyTiles, fireTiles } = useMemo(() => {
    const tiles: FireflyTile[] = []
    const fire: FireTile[] = []
    if (!settings.fogParticles) return { fireflyTiles: tiles, fireTiles: fire }
    for (const c of visibleCells) {
      const glow = fireflyGlow(c.pick.primary.sid)
      if (glow) tiles.push({ x: c.x, row: sizeZ - 1 - c.z, node: c.node, glow })
      else if (isFireSid(c.pick.primary.sid)) fire.push({ x: c.x, row: sizeZ - 1 - c.z, node: c.node })
    }
    return { fireflyTiles: tiles, fireTiles: fire }
  }, [settings.fogParticles, visibleCells, sizeZ])

  // Multi-tile footprint icons (issue #167) — discovered by iterating placed
  // objects directly rather than the node grid, so a large object's bounding
  // box is found by its own extent-vs-viewport intersection regardless of
  // where its anchor tile happens to sit (no overdraw margin needed for
  // this, unlike the original plan's assumption — see MapGridDialog's commit
  // notes). Only objects that actually win the stacking pick at their own
  // anchor tile render here, so one 1x1 object sitting exactly on another
  // object's anchor still takes priority the same way primaryByNode already
  // decides everywhere else.
  const multiTileIcons = useMemo(() => {
    if (!showIcons || sizeX <= 0 || sizeZ <= 0) return []
    const icons: {
      key: string
      minX: number; maxX: number; minZ: number; maxZ: number
      screenRowMin: number; screenRowMax: number
      pick: { primary: PlacedObject; group: GridGroup; count: number }
    }[] = []
    for (const obj of placedObjects) {
      if (obj.type === 2) continue
      const cells = footprintCellsByKey.get(obj.key)
      if (!cells) continue
      const bounds = footprintIconBounds(cells)
      if (!bounds) continue
      if (bounds.maxX === bounds.minX && bounds.maxZ === bounds.minZ) continue // plain 1x1 — handled above
      const pick = pickByKey.get(obj.key)
      if (!pick) continue
      const screenRowMin = sizeZ - 1 - bounds.maxZ
      const screenRowMax = sizeZ - 1 - bounds.minZ
      if (bounds.maxX < visibleRange.xMin || bounds.minX > visibleRange.xMax) continue
      if (screenRowMax < visibleRange.zMin || screenRowMin > visibleRange.zMax) continue
      icons.push({ key: obj.key, ...bounds, screenRowMin, screenRowMax, pick })
    }
    return icons
  }, [showIcons, sizeX, sizeZ, placedObjects, footprintCellsByKey, pickByKey, visibleRange])

  // Combined, position-sorted render list — plain 1x1 icons and multi-tile
  // bounding boxes together, painted in top-left → bottom-right order
  // (screen row, then x) so overlapping objects layer correctly: whichever
  // is further down/right paints on top, matching how these are visually
  // placed in the real game. Two separate `.map()` passes (multi-tile always
  // fully on top of single-tile, regardless of actual screen position) was
  // the bug this replaces.
  const sortedIconEntries = useMemo(() => {
    const entries: {
      key: string
      left: number; top: number; width: number; height: number
      clickNode: number
      pick: { primary: PlacedObject; group: GridGroup; count: number }
      row: number; col: number
      /** Tiles the object stands on, for the stack order. */
      nodes: number[]
    }[] = []
    for (const c of visibleCells) {
      const screenRow = sizeZ - 1 - c.z
      entries.push({
        key: c.pick.primary.key,
        left: c.x * BASE_CELL_PX,
        top: screenRow * BASE_CELL_PX,
        width: BASE_CELL_PX,
        height: BASE_CELL_PX,
        clickNode: c.node,
        pick: c.pick,
        row: screenRow,
        col: c.x,
        nodes: [c.node],
      })
    }
    for (const m of multiTileIcons) {
      const nodes = (footprintCellsByKey.get(m.key) ?? []).filter((cell) => cell.value === 1 && cell.x >= 0 && cell.x < sizeX && cell.z >= 0 && cell.z < sizeZ).map((cell) => cell.z * sizeX + cell.x)
      entries.push({
        key: m.key,
        left: m.minX * BASE_CELL_PX,
        top: m.screenRowMin * BASE_CELL_PX,
        width: (m.maxX - m.minX + 1) * BASE_CELL_PX,
        height: (m.screenRowMax - m.screenRowMin + 1) * BASE_CELL_PX,
        clickNode: m.pick.primary.node,
        pick: m.pick,
        row: m.screenRowMin,
        col: m.minX,
        nodes,
      })
    }
    // Lower right in front by default; an object always comes after the one under it on a shared tile (stack-order.ts).
    const keysByNode = new Map<number, string[]>()
    for (const [node, picks] of stackByNode) keysByNode.set(node, picks.map((p) => p.primary.key))
    const placedByKey = new Map(placedObjects.map((o) => [o.key, o]))
    // A tile the user has arranged by hand keeps that order whatever the ids say.
    const byDepth = (upper: string, lower: string, node: number) => {
      const a = placedByKey.get(upper)
      const b = placedByKey.get(lower)
      return !!a && !!b && !manualStacks[node] && isDefaultDepthOrder(a, b, catalog, sessionFromId)
    }
    return layerOrder(entries, keysByNode, byDepth)
  }, [visibleCells, multiTileIcons, footprintCellsByKey, stackByNode, sizeX, sizeZ, placedObjects, manualStacks, catalog, sessionFromId])

  // Ramp/slope direction arrows — windowed to the viewport the same way
  // visibleCells is, since ramp tiles (unlike the flood-fill tint/overlay
  // canvases) render as small DOM icons, not a canvas fill.
  const visibleRampArrows = useMemo(() => {
    if (!showIcons || !settings.showElevationShading || sizeX <= 0 || sizeZ <= 0) return []
    const arrows: { node: number; x: number; z: number; direction: RampDirection }[] = []
    for (let screenRow = visibleRange.zMin; screenRow <= visibleRange.zMax; screenRow++) {
      const z = sizeZ - 1 - screenRow
      for (let x = visibleRange.xMin; x <= visibleRange.xMax; x++) {
        const node = z * sizeX + x
        const direction = rampDirectionMap.get(node)
        if (direction) arrows.push({ node, x, z, direction })
      }
    }
    return arrows
  }, [showIcons, settings.showElevationShading, visibleRange, sizeX, sizeZ, rampDirectionMap])

  // ── Hover info panel + click-to-edit ────────────────────────────────────────
  const [hoveredNode, setHoveredNode] = useState<number | null>(null)
  const infoNode = hoveredNode
  const infoItems = infoNode !== null ? tileIndex.get(infoNode) ?? [] : []


  // Selection lives in a shared store (not local state) so AppShell's
  // panel-sync broadcast can see it for the undocked cross-window mirror.
  const selectedNode = useMapGridStore((s) => s.selectedNode)
  const columnClosed = useMapGridStore((s) => s.columnClosed)
  const selectNode = useMapGridStore((s) => s.selectNode)
  const closeColumn = useMapGridStore((s) => s.closeColumn)
  // Everything on the tile, top of the stack first (the order the info column lists and the map draws).
  const selectedItems = useMemo(
    () => (selectedNode !== null ? orderStack(tileIndex.get(selectedNode) ?? [], catalog, manualStacks[selectedNode]) : []),
    [selectedNode, tileIndex, catalog, manualStacks],
  )
  const handleMoveInStack = (item: PlacedObject, delta: -1 | 1) => {
    if (selectedNode === null) return
    const keys = selectedItems.map((i) => i.key)
    const from = keys.indexOf(item.key)
    const to = from + delta
    if (from < 0 || to < 0 || to >= keys.length) return
    const moved = keys.splice(from, 1)[0]
    keys.splice(to, 0, moved)
    useStackOrderStore.getState().setOrder(selectedNode, keys)
  }
  // The cell-info column swaps to a full object browser while this is true
  // (see the column render below), forcing the column open even with no
  // tile selected — declared up here (not alongside the rest of the "Place
  // object" state below) so columnOpen can reference it without a
  // temporal-dead-zone issue.
  const [objectBrowserOpen, setObjectBrowserOpen] = useState(false)
  // Same "force the column open" convention as objectBrowserOpen above, for
  // the player-spawner selector's own info-column panel.
  const [spawnerSelectorOpen, setSpawnerSelectorOpen] = useState(false)
  const columnOpen = (selectedNode !== null && !columnClosed) || objectBrowserOpen || spawnerSelectorOpen

  // Imperatively resized rather than conditionally mounted (same convention
  // as AppShell's sidebar/editor/preview panels) so the Group/Panel tree
  // stays stable across opens/closes within one mount. State-backed (not a
  // plain useRef): closing the Map Grid dialog unmounts this Panel entirely
  // (MapGridDialog itself never unmounts — AppShell always renders it — but
  // it returns null while closed, which does unmount its children), so on
  // reopen a fresh Panel instance mounts with a fresh imperative handle. If
  // `columnOpen` was already true before the close and stays true after, its
  // value never "changes" from React's point of view, so a plain
  // `useEffect(..., [columnOpen])` keyed only on that boolean would never
  // re-fire against the new handle — the same class of stale-effect-on-
  // deferred-mount bug this file has already hit twice for viewportEl/canvasEl
  // (issue #122). Keying the effect on the ref value itself fixes it the same way.
  const [cellColumnPanel, setCellColumnPanel] = useState<PanelImperativeHandle | null>(null)
  useEffect(() => {
    cellColumnPanel?.resize(columnOpen ? '30%' : '0%')
  }, [columnOpen, cellColumnPanel])

  // Rename/set-display-name are docked-only (issue #125 scope decision) —
  // the undocked mirror renders MapGridCellContent without these callbacks.
  const entityUsageListMap = useMemo(() => buildEntityUsageMap(scenario, dialogs), [scenario, dialogs])
  const existingSids = useMemo(() => entities.map((e) => e.sid), [entities])
  const existingSidsAndLocTokens = useMemo(
    () => [...existingSids, ...Object.keys(localization)],
    [existingSids, localization],
  )
  const [renameTarget, setRenameTarget] = useState<MapEntity | null>(null)
  const [displayNameTarget, setDisplayNameTarget] = useState<MapEntity | null>(null)
  const [heroEditorTarget, setHeroEditorTarget] = useState<MapEntity | null>(null)
  // Every edit here applies to the in-memory .map document (applyEdit,
  // above) — nothing needs a real file path until an explicit Save, so a
  // brand-new never-saved map (see create-map.ts) must be fully editable
  // too. Previously required !!mapFilePath as well, a leftover from before
  // the in-memory-document rework when edits wrote straight to disk.
  const canEditEntities = isTauri()

  // issue #195 follow-up: every spawner/entity-property handler below used
  // to write to disk immediately on its own onChange already — that part's
  // unchanged, just now going through the shared in-memory applyEdit
  // wrapper (declared near the top of the component) instead of calling
  // saveMapFile directly.
  const handleSetNoCombineGeometry = (item: PlacedObject, value: boolean) =>
    applyEdit({ kind: 'setNoCombineGeometry', entityType: item.type, entityId: item.id, value }, 'set No Combine Geometry')
  const handleAssignEntitySid = (item: PlacedObject, sid: string) =>
    applyEdit({ kind: 'assignEntitySid', entityType: item.type, entityId: item.id, sid }, 'assign entity SID')
  const handleSetSpawnerPlayerType = (item: PlacedObject, spawnType: 0 | 1 | 2) =>
    applyEdit({ kind: 'setSpawnerPlayerType', entityType: item.type, entityId: item.id, spawnType }, 'set spawner Player type')
  const handleSetSpawnerLocked = (item: PlacedObject, locked: boolean) =>
    applyEdit({ kind: 'setSpawnerLocked', entityType: item.type, entityId: item.id, locked }, 'lock spawner slot')
  const handleSetSpawnerOwner = (item: PlacedObject, newOwner: number) =>
    applyEdit({ kind: 'swapSpawnerOwner', entityType: item.type, entityId: item.id, newOwner }, 'reassign spawner owner')
  // A city that's isDefined:true (real faction assigned) with spawnHero:true
  // needs a REAL, catalog-backed hero, not just a propHeroes row — real
  // player.log testing confirmed the {isDefined:false, heroSid:'random'}
  // placeholder (setCitySpawnHero's own default when toggled on) still
  // crashes on load once the city is active; it's only safe pre-activation.
  // Same catalog filter generate-random-map.ts's own player-city fix uses.
  const pickRandomHeroForFaction = (faction: string): string | undefined => {
    if (!catalog) return undefined
    const factionHeroes = catalog.heroes.filter((h) => h.fraction === faction && /^(human|necro|demon|dungeon|unfrozen|nature)_hero_\d+$/.test(h.id))
    if (factionHeroes.length === 0) return undefined
    return factionHeroes[Math.floor(Math.random() * factionHeroes.length)].id
  }
  const handleSetCityFaction = (item: PlacedObject, factionSid: string) => {
    const spawnHero = item.spawnerInfo?.spawnHero ?? false
    const heroSid = factionSid && spawnHero ? pickRandomHeroForFaction(factionSid) : undefined
    applyEdit({ kind: 'setCityFaction', entityType: item.type, entityId: item.id, factionSid, heroSid }, 'set faction')
  }
  const handleSetCitySpawnHero = (item: PlacedObject, spawnHero: boolean) => {
    const factionSid = item.spawnerInfo?.factionSid ?? ''
    const heroSid = spawnHero && factionSid ? pickRandomHeroForFaction(factionSid) : undefined
    applyEdit({ kind: 'setCitySpawnHero', entityType: item.type, entityId: item.id, spawnHero, heroSid }, 'toggle companion hero')
  }
  const handleSetHeroSid = (item: PlacedObject, heroSid: string) =>
    applyEdit({ kind: 'setHeroSid', entityType: item.type, entityId: item.id, heroSid }, 'set hero')
  // A random-hero belongs to an existing player; no spawner slot is involved.
  const handleSetObjectOwner = (item: PlacedObject, owner: number) =>
    applyEdit({ kind: 'setObjectOwner', entityType: item.type, entityId: item.id, owner }, 'set hero owner')
  const handleSetRandomCityFaction = (item: PlacedObject, factionSid: string) =>
    applyEdit({ kind: 'setRandomCityFaction', entityType: item.type, entityId: item.id, factionSid }, 'set city faction')
  const handleSetObjectHero = (item: PlacedObject, heroSid: string) =>
    applyEdit({ kind: 'setObjectHero', entityType: item.type, entityId: item.id, heroSid }, 'set hero')
  const handleSetObjectActions = (item: PlacedObject, which: 'before' | 'after', value: ObjectActions | null) =>
    applyEdit({ kind: 'setObjectActions', entityType: item.type, entityId: item.id, which, value }, `set actions ${which}`)
  // A zone changes size by taking another template; one whose shape would leave the map is refused.
  const zoneFits = (item: PlacedObject, sid: string): boolean => {
    const zone = catalog?.zoneTemplates.find((z) => z.id === sid)
    return !zone || isFootprintInBounds(computeFootprintTiles(zone, item.x, item.z), sizeX, sizeZ)
  }
  const handleSetZoneTemplate = (item: PlacedObject, sid: string) => {
    if (zoneFits(item, sid)) applyEdit({ kind: 'setMarkerSid', entityId: item.id, sid }, 'resize zone')
  }
  const handleSetMarkerState = (item: PlacedObject, isActivate: boolean, isDelete: boolean) =>
    applyEdit({ kind: 'setMarkerState', entityId: item.id, isActivate, isDelete }, 'set zone state')

  // The object's entity SID, assigning a fresh one (`<template sid>_<n>`, with
  // the faction in the name for city spawners) if it has none yet. Shared by
  // "Create a rule for this" and by picking an object for a form field.
  const ensureEntitySid = (item: PlacedObject): string => {
    if (item.entitySid) return item.entitySid
    const factionSid = item.spawnerInfo?.factionSid
    const factionName = factionSid ? catalog?.factions.find((f) => f.id === factionSid)?.name : undefined
    const factionToken = factionName ? factionName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') : undefined
    const base = factionToken ? `${item.sid}_${factionToken}` : item.sid
    let n = 1
    let candidate = `${base}_${n}`
    while (existingSids.includes(candidate)) { n += 1; candidate = `${base}_${n}` }
    applyEdit({ kind: 'assignEntitySid', entityType: item.type, entityId: item.id, sid: candidate }, 'assign entity SID')
    return candidate
  }

  // Subject-first trigger creation (MapGridCellContent's "Create a rule for
  // this") — resolves which SUBJECT_DEFS bucket applies from data already on
  // PlacedObject (no new capability system), auto-assigns an entity SID if
  // the object doesn't already have one (so the button works on any object,
  // not just ones an author already happened to name), eagerly creates a
  // real Quest/SubQuest/Trigger, and hands off to the Scenario Editor via
  // useViewBridgeStore.
  const handleCreateRule = (item: PlacedObject) => {
    const factionSid = item.spawnerInfo?.factionSid
    const factionName = factionSid ? catalog?.factions.find((f) => f.id === factionSid)?.name : undefined

    const entitySid = ensureEntitySid(item)
    const subjectKey: SubjectKey =
      item.type === 2 ? 'squad' : item.isCity ? 'castle' : item.portalInfo ? 'portal' : 'object'

    addQuest()
    const qi = useScenarioStore.getState().scenario.quests.length - 1
    updateQuest(qi, { sid: `rule_for_${entitySid}` })
    addSubQuest(qi)
    const sqi = useScenarioStore.getState().scenario.quests[qi].subQuests.length - 1
    addTrigger(qi, sqi)
    const ti = useScenarioStore.getState().scenario.quests[qi].subQuests[sqi].triggers.length - 1

    setScenarioSelection('trigger', [qi, sqi, ti])
    // The entrance is the tile a hero steps on to use the object; objects without one (squads, markers, decorations) use their own tile.
    const entrance = item.type === 0 ? objectBlockedCells(item.sid, item.x, item.z, catalog, true, item.rotation)[0] : undefined
    requestSubjectFirst({
      entitySid,
      displayName: item.displayName,
      node: entrance ? entrance.z * sizeX + entrance.x : item.node,
      subjectKey,
      path: [qi, sqi, ti],
      factionLabel: subjectKey === 'castle' ? (factionName ?? 'Random') : undefined,
    })
  }

  // Every portal on the map, including ones placed without a link row yet (the catalog's own portal list).
  const portalSids = useMemo(() => new Set(catalog?.rmgGeneratorConfig?.portals ?? []), [catalog])
  const allPortals = useMemo(() => placedObjects.filter((p) => p.type === 0 && (p.portalInfo || portalSids.has(p.sid))), [placedObjects, portalSids])
  const allSpawners = useMemo(() => placedObjects.filter((p) => p.spawnerInfo), [placedObjects])
  const selectSpawner = useCallback((item: PlacedObject) => {
    selectNode(item.node)
    centerOnTile(item.x, item.z)
    zoomTo100()
  }, [selectNode, centerOnTile])
  const focusItem = useCallback((item: PlacedObject) => {
    const point = objectFocusPoint(item, catalog)
    centerOnTile(point.x, point.z)
    zoomTo100()
  }, [catalog, centerOnTile, zoomTo100])
  const handleSetPortalTarget = (item: PlacedObject, patch: { targetIdx?: number; isActive?: boolean }) =>
    applyEdit({ kind: 'setPortalTarget', entityType: item.type, entityId: item.id, ...patch }, 'set portal target')
  // Linking: "Link to portal" in the info column arms portalLinkFrom, the next click on another portal makes the pair (both ways).
  const [portalLinkFrom, setPortalLinkFrom] = useState<PlacedObject | null>(null)
  const handleUnlinkPortal = (item: PlacedObject) =>
    applyEdit({ kind: 'linkPortals', a: { entityType: item.type, entityId: item.id }, b: null }, 'unlink portal')
  const finishPortalLink = (node: number) => {
    if (!portalLinkFrom) return
    const target = (tileIndex.get(node) ?? []).find((i) => i.key !== portalLinkFrom.key && allPortals.some((p) => p.key === i.key))
    if (!target) return
    applyEdit({ kind: 'linkPortals', a: { entityType: portalLinkFrom.type, entityId: portalLinkFrom.id }, b: { entityType: target.type, entityId: target.id } }, 'link portals')
    setPortalLinkFrom(null)
    selectNode(portalLinkFrom.node)
  }
  const [highlightedNode, setHighlightedNode] = useState<number | null>(null)

  const handleSetGuardSquad = (item: PlacedObject, unitProps: { sid: string; count: number }[]) =>
    applyEdit({ kind: 'setGuardSquad', entityType: item.type, entityId: item.id, unitProps }, 'set guard squad')
  const handleSetCityGarrison = (item: PlacedObject, sids: string[]) =>
    applyEdit({ kind: 'setCityGarrison', entityType: item.type, entityId: item.id, sids }, 'set city garrison')
  const handleSetRandomSquadValue = (item: PlacedObject, requestedValue: number) =>
    applyEdit({ kind: 'setRandomSquadValue', entityType: item.type, entityId: item.id, requestedValue }, 'set random-squad value')
  const handleSetRandomHire = (item: PlacedObject, change: { tier?: number; fraction?: number }) =>
    applyEdit({ kind: 'setRandomHire', entityType: item.type, entityId: item.id, ...change }, 'set random-hire tier/faction')
  const handleSetRandomSquadFraction = (item: PlacedObject, fraction: string) =>
    applyEdit({ kind: 'setRandomSquadFraction', entityType: item.type, entityId: item.id, fraction }, 'set random-squad faction')
  const handleSetRewardParams = (item: PlacedObject, parameters: string[]) =>
    applyEdit({ kind: 'setRewardParams', entityType: item.type, entityId: item.id, parameters }, 'set reward params')

  // ── Move (issue #167 Phase A) ───────────────────────────────────────────
  // One active move at a time, keyed by the moving instance's own `key`.
  // Once started, every grid click AND arrow-key press relocates it
  // immediately (issue #195 follow-up — not a "pick then confirm with a
  // separate Save"); move mode stays armed afterward so you can keep trying
  // different spots. See applyMoveTo below.
  const [moveState, setMoveState] = useState<{ key: string; type: 0 | 1 | 2; id: number; sid: string; node: number } | null>(null)

  const startMove = (item: PlacedObject) => {
    setMoveState({ key: item.key, type: item.type, id: item.id, sid: item.sid, node: item.node })
  }
  const cancelMove = () => setMoveState(null)

  // A destination is valid only if the FULL footprint (issue #167's
  // multi-tile footprint work) fits on the map — a multi-tile object can't
  // be nudged/clicked to a spot that would push any part of it off the edge.
  // Markers/squads (type 1/2) have no footprint template, so this reduces to
  // a plain single-tile bounds check for them.
  // A tile holds at most one encounter (random-squad): two on one tile stop the game from loading the map. Value = the id standing there.
  const encounterAtNode = useMemo(() => {
    const out = new Map<number, number>()
    for (const o of placedObjects) if (o.type === 0 && o.sid === 'random-squad') out.set(o.node, o.id)
    return out
  }, [placedObjects])
  // `ignoreIds`: encounters that move along (a nudged selection), so their old tiles do not count as taken; by default only the mover itself.
  const isNodeInBoundsForMove = useCallback((state: { type: 0 | 1 | 2; sid: string; id?: number }, node: number, ignoreIds?: ReadonlySet<number>): boolean => {
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) return false
    if (state.type === 0 && state.sid === 'random-squad') {
      const there = encounterAtNode.get(node)
      if (there !== undefined && !(ignoreIds ?? new Set([state.id])).has(there)) return false
    }
    if (state.type !== 0) return true
    const template = catalog?.mapObjects.find((o) => o.id === state.sid)
    return isFootprintInBounds(computeFootprintTiles(template, x, z), sizeX, sizeZ)
  }, [catalog, sizeX, sizeZ, encounterAtNode])

  // Relocates the currently-armed move target to `node` immediately (issue
  // #195 follow-up — no more separate Save step). Move mode stays armed
  // afterward so a click or arrow-key press can keep trying different spots,
  // same as before; only the moment each attempt takes effect changed —
  // there's no "staged, discardable" position anymore, only Ctrl+Z. Shared
  // by both the grid click handler (onPointerUp) and arrow-key nudging below.
  const applyMoveTo = useCallback((node: number) => {
    // Side effect (applyEdit) deliberately runs before setMoveState, not
    // inside its updater — see the drag-drop release handler's own comment
    // above for why a setState updater with a real side effect is unsafe
    // under this app's <React.StrictMode> (double-invoked in dev, so the
    // move — and every subscriber it synchronously notifies — used to fire
    // twice per commit).
    if (!moveState || !isNodeInBoundsForMove(moveState, node) || moveState.node === node) return
    applyEdit({ kind: 'moveObject', entityType: moveState.type, entityId: moveState.id, newNode: node }, 'move object')
    selectNode(node)
    setSpawnerSelectorOpen(false)
    setMoveState({ ...moveState, node })
  }, [moveState, isNodeInBoundsForMove, applyEdit, selectNode])

  // ── Rotate — only `objects[]` (type 0) instances ever carry a rotation.
  // Each click applies one step immediately (issue #195 follow-up) — no
  // local state needed at all, since "current rotation" always reads live
  // from the already-committed item.
  const stepRotate = (item: PlacedObject, delta: 1 | -1) => {
    applyEdit({ kind: 'rotateObject', entityId: item.id, newRotation: stepRotation(item.rotation ?? 0, delta) }, 'rotate object')
  }

  const setMirrored = (item: PlacedObject, mirrored: boolean) => {
    const quadrant = (item.rotation ?? 0) % 10
    applyEdit({ kind: 'rotateObject', entityId: item.id, newRotation: quadrant + (mirrored ? 10 : 0) }, mirrored ? 'mirror object' : 'unmirror object')
  }

  // ── Delete (issue #167 Phase C) ─────────────────────────────────────────
  // Unlike Add/Move/Rotate, a delete still needs a deliberate confirmation
  // step (destructive-action UX guidance from #167's original research) —
  // this is now purely an "are you sure?" UI flag, not a staged edit;
  // confirming applies the delete immediately.
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<{ key: string; type: 0 | 1 | 2; id: number } | null>(null)
  // Mirrors whichever row MapGridCellContent currently resolves as `selected`
  // (its own local selectedKey, reported upward) — lets the Delete/Backspace
  // keyboard shortcut below target the right item on a multi-item tile.
  const [inspectedItem, setInspectedItem] = useState<PlacedObject | null>(null)
  const startDelete = (item: PlacedObject) => {
    // An object that is part of a multi-selection is deleted with the rest of it.
    if (copyMode === 'select' && selectedKeys.size > 1 && selectedKeys.has(item.key)) { startDeleteSelection(); return }
    if (!settings.confirmBeforeDelete) {
      applyEdit({ kind: 'deleteObject', entityType: item.type, entityId: item.id }, 'delete object')
      return
    }
    setDeleteConfirmTarget({ key: item.key, type: item.type, id: item.id })
  }
  const cancelDelete = () => setDeleteConfirmTarget(null)
  const confirmDelete = () => {
    if (!deleteConfirmTarget) return
    applyEdit({ kind: 'deleteObject', entityType: deleteConfirmTarget.type, entityId: deleteConfirmTarget.id }, 'delete object')
    setDeleteConfirmTarget(null)
  }
  const deleteTarget = deleteConfirmTarget ? { key: deleteConfirmTarget.key } : null
  const deleteUsageWarnings = useMemo(() => {
    if (!deleteConfirmTarget) return []
    const item = placedObjects.find((o) => o.key === deleteConfirmTarget.key)
    if (!item?.entitySid) return []
    return (entityUsageListMap.get(item.entitySid) ?? []).map(describeEntityUsage)
  }, [deleteConfirmTarget, placedObjects, entityUsageListMap])

  // Arrow-key nudging (per the UX research in issue #167): while a move is
  // active, arrow keys relocate by one tile immediately, same as a click.
  // Ignored while focus is in a text field so it doesn't fight typing
  // elsewhere in the dialog (search box, etc.).
  useEffect(() => {
    if (!open || !moveState) return
    const handler = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      let dx = 0
      let dz = 0
      if (e.key === 'ArrowUp') dz = 1
      else if (e.key === 'ArrowDown') dz = -1
      else if (e.key === 'ArrowLeft') dx = -1
      else if (e.key === 'ArrowRight') dx = 1
      else return
      e.preventDefault()
      const x = moveState.node % sizeX
      const z = Math.floor(moveState.node / sizeX)
      applyMoveTo((z + dz) * sizeX + (x + dx))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, moveState, sizeX, applyMoveTo])

  // Arrow-key panning — an optional alternative to right-mouse-button drag.
  // Deliberately disabled while a move is active: the arrow keys relocate it
  // there instead (immediately above), and that takes priority over panning
  // the viewport.
  // With a selection in Select mode the arrows nudge the selected objects instead (see nudgeSelection).
  const selectionOwnsArrows = copyMode === 'select' && selectedKeys.size > 0
  const PAN_STEP_PX = 60
  useEffect(() => {
    if (!open || moveState || selectionOwnsArrows) return
    const handler = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      let dx = 0
      let dy = 0
      if (e.key === 'ArrowUp') dy = PAN_STEP_PX
      else if (e.key === 'ArrowDown') dy = -PAN_STEP_PX
      else if (e.key === 'ArrowLeft') dx = PAN_STEP_PX
      else if (e.key === 'ArrowRight') dx = -PAN_STEP_PX
      else return
      e.preventDefault()
      setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }))
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, moveState, selectionOwnsArrows])

  const moveTarget = moveState
    ? { key: moveState.key, x: moveState.node % sizeX, z: Math.floor(moveState.node / sizeX) }
    : null
  const moveFootprintBounds = useMemo(() => {
    if (!moveState) return null
    const x = moveState.node % sizeX
    const z = Math.floor(moveState.node / sizeX)
    if (moveState.type !== 0) return { minX: x, maxX: x, minZ: z, maxZ: z }
    const template = catalog?.mapObjects.find((o) => o.id === moveState.sid)
    return footprintIconBounds(computeFootprintTiles(template, x, z)) ?? { minX: x, maxX: x, minZ: z, maxZ: z }
  }, [moveState, sizeX, catalog])

  // ── Rotate via drag handle ───────────────────────────────────────────────
  // A template only supports rotation in-game at all when its own catalog
  // entry (Core/DB/map/objects/*.json) carries the randomRotation field —
  // present (true or false) for environments/animals and 3 interactable
  // exceptions, absent for every resource/fx/artifact/spawn (confirmed via
  // a full survey). This is the real gate, not whether the placed instance
  // happens to carry a rotations[] entry — every type-0 instance does,
  // rotatable or not, since it's a plain parallel array in the data format.
  const catalogSupportsRotation = useCallback((sid: string): boolean =>
    catalog?.mapObjects.find((o) => o.id === sid)?.randomRotation !== undefined, [catalog])
  // Only `randomRotation: true` sids (decorative scatter — trees/rocks/etc.,
  // where facing doesn't matter) get a random initial facing; `false` sids
  // (bridges, campaign set-pieces) still support manual rotation but start
  // at 0, same as everything else. Matches h3-import's own
  // randomDecorRotation (quadrant 0-3 only, never a mirrored +10 variant).
  const randomInitialRotation = useCallback((sid: string): number | undefined =>
    catalog?.mapObjects.find((o) => o.id === sid)?.randomRotation ? randomDecorRotation(Math.random) : undefined, [catalog])

  // Only the currently-selected objects[] (type 0) instance ever qualifies —
  // markers[]/squads[] never carry rotation, same gate the chevron buttons
  // (stepRotate callers in MapGridCellContent) already use.
  const selectedRotatable = useMemo(() => {
    if (selectedNode === null) return null
    const item = primaryByNode.get(selectedNode)?.primary
    return item && item.type === 0 && catalogSupportsRotation(item.sid) ? item : null
  }, [selectedNode, primaryByNode, catalogSupportsRotation])

  const selectedFootprintBounds = useMemo(() => {
    if (!selectedRotatable) return null
    const x = selectedRotatable.node % sizeX
    const z = Math.floor(selectedRotatable.node / sizeX)
    const template = catalog?.mapObjects.find((o) => o.id === selectedRotatable.sid)
    return footprintIconBounds(computeFootprintTiles(template, x, z)) ?? { minX: x, maxX: x, minZ: z, maxZ: z }
  }, [selectedRotatable, sizeX, catalog])

  // Converts the selected footprint's tile bounds into a CLIENT-space rect —
  // the inverse of screenToNode/screenToTileRaw's client→world math (same
  // transform.x/y/scale + BASE_CELL_PX/effectiveCellPx + the sizeZ-1-z row
  // flip), so it can be compared directly against a pointer event's
  // clientX/clientY without needing to walk the rendered overlay's own DOM
  // transform chain.
  const selectedFootprintClientRect = useCallback((rect: DOMRect) => {
    if (!selectedFootprintBounds) return null
    const b = selectedFootprintBounds
    return {
      left: b.minX * effectiveCellPx + transform.x + rect.left,
      right: (b.maxX + 1) * effectiveCellPx + transform.x + rect.left,
      top: (sizeZ - 1 - b.maxZ) * effectiveCellPx + transform.y + rect.top,
      bottom: (sizeZ - b.minZ) * effectiveCellPx + transform.y + rect.top,
    }
  }, [selectedFootprintBounds, effectiveCellPx, transform, sizeZ])

  // True when (clientX, clientY) is in the ring just outside the selected
  // object's footprint — not directly over it (that's the move-drag zone).
  const isInRotateRing = useCallback((clientX: number, clientY: number, rect: DOMRect): boolean => {
    const r = selectedFootprintClientRect(rect)
    if (!r) return false
    const insideOuter = clientX >= r.left - ROTATE_HANDLE_MARGIN_PX && clientX <= r.right + ROTATE_HANDLE_MARGIN_PX &&
      clientY >= r.top - ROTATE_HANDLE_MARGIN_PX && clientY <= r.bottom + ROTATE_HANDLE_MARGIN_PX
    const insideFootprint = clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom
    return insideOuter && !insideFootprint
  }, [selectedFootprintClientRect])

  // ── Place object (issue #167 Phase B) ───────────────────────────────────
  // Pick a map-object sid, then every subsequent grid click adds a new
  // instance immediately — unlike Move, this doesn't stage-then-save: each
  // click is its own independent write (fully backed-up/verified by
  // saveMapFile, same as every other edit here), and placing mode stays
  // active afterward so multiple copies can be stamped down in a row.
  // Escape or right-click ends it. Mutually exclusive with Move (the icon
  // click/pointerup guards below key off whichever of the two is active).
  const [placingSid, setPlacingSid] = useState<string | null>(null)
  // A favorite category being placed from: placingSid holds one of its objects (so every placing tool path works as usual), and each tile
  // that gets staged swaps in a random object of the category that suits the tile's terrain. Only valid while placingSid is still that object.
  const [placingCategory, setPlacingCategory] = useState<{ id: string; rep: string } | null>(null)
  const activeCategory = placingCategory && placingSid === placingCategory.rep ? placingCategory.id : null
  const categoryPool = useMemo(() => (activeCategory && catalog ? favoriteCategoryPool(activeCategory, catalog.mapObjects) : null), [activeCategory, catalog])
  // The same two controls the scatter tools have, since a category is a random pick across biomes.
  const [favoriteBiomePurity, setFavoriteBiomePurity] = useState(0.9)
  const [favoriteAllowHighContrast, setFavoriteAllowHighContrast] = useState(false)
  const sidForTile = useCallback((node: number, sid: string): string => {
    if (!categoryPool) return sid
    return pickFromCategory(categoryPool, tilesMap[node] as BiomeId, { purity: favoriteBiomePurity, allowHighContrast: favoriteAllowHighContrast }) ?? sid
  }, [categoryPool, tilesMap, favoriteBiomePurity, favoriteAllowHighContrast])
  const [favoritesOpen, setFavoritesOpen] = useState(false)
  // City/Hero spawner tool (next to Objects): which spawner it places.
  const [spawnerKind, setSpawnerKind] = useState<'city' | 'hero'>('city')
  const spawnerPlacing = placingSid === 'city-spawner' || placingSid === 'hero-spawner'
  const stopPlacing = () => {
    setPlacingSid(null)
    setPlacingCategory(null)
    setPaintObjectStaged((prev) => (prev.size ? new Map() : prev))
  }
  // Two-stage version for Escape/the "Placing…" button's own click — a
  // switch to a different mode (Paint terrain, place a creature, etc.) still
  // wants the full stopPlacing() above unconditionally. First press only
  // clears any staged drag-paint (stays in placing mode); only a second
  // press (nothing left staged) exits placing mode entirely.
  const stopPlacingOrClearStaged = () => {
    if (paintObjectStaged.size > 0) setPaintObjectStaged(new Map())
    else stopPlacing()
  }

  // ── Place creature (Object Browser "Units" mode) ────────────────────────
  // A picked creature resolves to its dedicated one-unit squad template sid
  // (Core/DB/squads/**/one_tier_units_squads/) — the actual squads[] write
  // uses that template sid, never the creature's own id. Mutually exclusive
  // with placingSid (each pick handler clears the other). Deliberately
  // single-click-only, no drag-to-paint: reuses paintObjectDragRef for its
  // click-vs-drag threshold, but stageObjectPaint is only ever called for
  // placingSid, so a drag while placing a creature just does nothing.
  const [placingCreatureId, setPlacingCreatureId] = useState<string | null>(null)
  const stopPlacingCreature = () => setPlacingCreatureId(null)

  // ── Place zone/marker (issue #193 Phase 3) — thin wrapper on the already-
  // fully-built addMarkerInstance/addMarker write path, which had zero UI
  // anywhere before this. Deliberately single-click-only (like Add object),
  // not a drag stroke — a zone marker is a single simple placement, applied
  // immediately (issue #195 follow-up).
  const [placingZoneSid, setPlacingZoneSid] = useState<string | null>(null)
  const stopPlacingZone = () => setPlacingZoneSid(null)
  const placeZoneAt = (node: number) => {
    if (!placingZoneSid) return
    // The whole shape has to fit on the map, like any multi-tile object.
    const zone = catalog?.zoneTemplates.find((z) => z.id === placingZoneSid)
    if (zone && !isFootprintInBounds(computeFootprintTiles(zone, node % sizeX, Math.floor(node / sizeX)), sizeX, sizeZ)) return
    applyEdit({ kind: 'addMarker', sid: placingZoneSid, node }, 'place zone')
  }
  const placingCreatureTemplateSid = useMemo(() => {
    if (!placingCreatureId) return null
    const creature = catalog?.creatures.find((c) => c.id === placingCreatureId)
    if (!creature) return null
    const template = catalog?.squadTemplates.find((t) => t.unitSids.length === 1 && t.unitSids[0] === creature.id)
    return template?.id ?? null
  }, [placingCreatureId, catalog])
  // The sid currently driving the ghost-preview/bounds-check — whichever
  // placement mode is active. isNodeInBoundsForPlacement/computeFootprintTiles
  // both fall back to a plain 1×1 anchored cell for a sid absent from
  // catalog.mapObjects (every squad template), which is exactly right here.
  const activePlacingSid = placingSid ?? placingCreatureTemplateSid

  const isNodeInBoundsForPlacement = useCallback((sid: string, node: number): boolean => {
    const x = node % sizeX
    const z = Math.floor(node / sizeX)
    if (x < 0 || x >= sizeX || z < 0 || z >= sizeZ) return false
    const template = catalog?.mapObjects.find((o) => o.id === sid)
    return isFootprintInBounds(computeFootprintTiles(template, x, z), sizeX, sizeZ)
  }, [catalog, sizeX, sizeZ])

  // Squads have no footprint template (always single-tile), so no
  // blocked-tile check — matches this handler's pre-existing behavior.
  const placeCreatureAt = (node: number) => {
    if (!placingCreatureTemplateSid) return
    applyEdit({ kind: 'addObject', entityType: 2, sid: placingCreatureTemplateSid, node }, 'place unit')
  }

  // ── Paint objects (map-grid painter generalized from terrain-only to any
  // placeable object) — dragging while placingSid is active stamps a
  // candidate into paintObjectStaged at every newly-crossed tile (an
  // in-progress stroke, purely local); commitObjectPaintStroke below applies
  // the whole batch the instant the drag ends (issue #195 follow-up — no
  // separate Save click). A tile already blocked (existing object footprint,
  // water, or elevation wall — the same buildBlockedTileSet the red overlay
  // uses, plus whatever THIS stroke has staged so far) can't be painted on
  // at all; an existing non-blocking decorative instance sitting exactly on
  // a paintable tile gets overwritten (deleted, then replaced) on commit.
  // Ground cover (grass etc.) is the bottom layer: object footprints don't stop it, only water
  // and elevation walls do.
  const terrainBlockedSet = useMemo(
    () => buildBlockedTileSet({ sizeX, sizeZ, placedObjects: [], levelsMap, climbsMap, waterMap }, catalog),
    [sizeX, sizeZ, levelsMap, climbsMap, waterMap, catalog],
  )
  // Objects may be placed on top of others (GME does too, e.g. a tree on a mountain's tile; the newest is drawn in front, see
  // stack-order.ts), so only water and elevation walls block; the stroke's own footprints still do.
  const isNodeBlockedForObjectPaint = useCallback((node: number): boolean => {
    if (terrainBlockedSet.has(node)) return true
    for (const [stagedNode, sid] of paintObjectStaged) {
      for (const cell of objectBlockedCells(sid, stagedNode % sizeX, Math.floor(stagedNode / sizeX), catalog)) {
        if (cell.z * sizeX + cell.x === node) return true
      }
    }
    return false
  }, [terrainBlockedSet, paintObjectStaged, sizeX, catalog])

  // Whether painting `paintedSid` on a tile removes an existing object there. Objects stack, so only a copy of the same
  // object is replaced (painting over a stroke twice must not pile up duplicates); ground cover also replaces other ground cover,
  // so grass never deletes the things it sits underneath.
  const objectPaintReplaces = useCallback((paintedSid: string | undefined, existing: PlacedObject): boolean => {
    if (!paintedSid) return false
    if (isGroundCoverSid(paintedSid, catalog)) return isGroundCoverSid(existing.sid, catalog)
    return existing.sid === paintedSid
  }, [catalog])

  // ── Select / copy / paste (map-grid/selection.ts, clipboard.ts, paste-apply.ts) ──────────────────────────────────────────────────────────────
  const templateLookup = useCallback((sid: string) => findMapObject(catalog, sid), [catalog])
  const isDecorationSid = useCallback((sid: string) => findMapObject(catalog, sid)?.category === 'environments', [catalog])
  const objectByKey = useMemo(() => new Map(placedObjects.map((o) => [o.key, o])), [placedObjects])
  const selectedObjects = useMemo(
    () => [...selectedKeys].map((k) => objectByKey.get(k)).filter((o): o is PlacedObject => !!o),
    [selectedKeys, objectByKey],
  )

  // A click picks the top object of the tile (Ctrl toggles it); a dragged rectangle picks everything standing in it (Ctrl adds).
  const applySelectHit = (bounds: RectangleBounds, additive: boolean, subtract = false) => {
    const single = bounds.minX === bounds.maxX && bounds.minZ === bounds.maxZ
    // A click only picks an object; a dragged rectangle also sets the selection area (Ctrl adds to it, Ctrl+Shift takes away).
    if (!single) growArea(nodesInRectangle(bounds, sizeX), subtract ? 'subtract' : additive ? 'add' : 'replace')
    if (subtract) return
    let hits: string[]
    if (single) {
      const item = primaryByNode.get(bounds.minZ * sizeX + bounds.minX)?.primary
      hits = item && isCopyable(item) ? [item.key] : []
    } else {
      hits = keysInRectangle(bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, sizeX, (n) => tileIndex.get(n) ?? [])
    }
    setCopyNote(null)
    // A click on bare ground keeps the selection (Esc or Clear selection ends it), so a missed click does not lose a group that took a while to pick.
    if (single && hits.length === 0) return
    setSelectedKeys((prev) => combineSelection(prev, hits, additive ? (single ? 'toggle' : 'add') : 'replace'))
  }

  // Which layers copy takes (the Select row's copy settings), kept between sessions.
  const [copyLayers, setCopyLayersState] = useState<CopyLayers>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(COPY_LAYERS_KEY) ?? 'null')
      if (saved && typeof saved === 'object') return { ...DEFAULT_COPY_LAYERS, ...Object.fromEntries(Object.entries(saved).filter(([k, v]) => k in DEFAULT_COPY_LAYERS && typeof v === 'boolean')) }
    } catch { /* ignore */ }
    return DEFAULT_COPY_LAYERS
  })
  const setCopyLayers = (next: CopyLayers) => { setCopyLayersState(next); try { localStorage.setItem(COPY_LAYERS_KEY, JSON.stringify(next)) } catch { /* ignore */ } }
  const tileMaps: TileMaps = { sizeX, waterMap, levelsMap, climbsMap, tilesMap, roadsMap, customAreasPainting, riverNodes }

  const copySelection = () => {
    // The selection area's tiles go with the objects for the layers switched on (water and elevation by default: a lake or a hill is copied as it
    // is, and pasted over what is there; terrain, roads, rivers and zone paint when asked for).
    const tiles = areaMask && copiesTiles(copyLayers) ? collectAreaTiles(areaMask, copyLayers, tileMaps) : []
    const clip = copyObjects(copyLayers.objects ? selectedObjects : [], templateLookup, isDecorationSid, tiles)
    if (!clip) { setCopyNote(t('mapGrid.mapGridDialog.copy.nothingToCopy')); return }
    setClipboard(clip)
    setPasteName(null)
    setCopyMode('paste')
    setCopyNote(clip.ground ? t('mapGrid.mapGridDialog.copy.copiedGround', { count: clip.items.length, tiles: clip.ground.length }) : t('mapGrid.mapGridDialog.copy.copied', { count: clip.items.length }))
  }

  const flipClipboard = () => { if (clipboard) setClipboard(flipHorizontal(clipboard, templateLookup)) }
  const turnClipboard = () => { if (clipboard) setClipboard(rotateClockwise(clipboard)) }

  const terrainBlockedForPaste = useCallback((node: number) => terrainBlockedSet.has(node), [terrainBlockedSet])
  // The copied area is centred on the tile under the cursor.
  const pastePlan = useMemo(() => {
    if (copyMode !== 'paste' || !clipboard || !pasteAnchor) return null
    const originX = pasteAnchor.x - Math.floor(clipboard.width / 2)
    const originZ = pasteAnchor.z - Math.floor(clipboard.height / 2)
    // Where the clipboard carries water, the pasted ground decides what is dry; elsewhere the map's own does.
    const pastedWater = clipboard.ground ? new Map(clipboard.ground.filter((g) => g.water !== undefined).map((g) => [(originZ + g.dz) * sizeX + originX + g.dx, g.water !== 0])) : null
    const blocked = (node: number): boolean => pastedWater?.get(node) ?? terrainBlockedForPaste(node)
    return { originX, originZ, placements: planPaste(clipboard, originX, originZ, templateLookup, sizeX, sizeZ, blocked) }
  }, [copyMode, clipboard, pasteAnchor, templateLookup, sizeX, sizeZ, terrainBlockedForPaste])

  const stampPaste = () => {
    if (!pastePlan) return
    const out: { result?: PasteResult } = {}
    try {
      useMapDocumentStore.getState().applyEditsAsOne((apply) => {
        for (const edit of planTileEdits(clipboard?.ground ?? [], pastePlan.originX, pastePlan.originZ, sizeZ, tileMaps)) apply(edit)
        out.result = applyPaste(pastePlan.placements, sizeX, apply, new Set(placedObjects.filter((o) => o.type === 0).map((o) => `${o.sid}@${o.node}`)))
      })
    } catch (e) {
      logError(`Failed to paste: ${e instanceof Error ? e.message : String(e)}`)
      return
    }
    const { result } = out
    if (result) setCopyNote(t('mapGrid.mapGridDialog.copy.pasted', { placed: result.placed, blocked: result.blocked, skipped: result.propsSkipped }))
  }

  // Every other tool off, so only one is ever active: the start of every tool, of Select and of pasting a library prefab.
  const stopAllTools = () => { stopPlacing(); stopPlacingCreature(); setObjectBrowserOpen(false); setSpawnerSelectorOpen(false); stopPainting(); stopLevelPainting(); stopWaterPainting(); stopRoadPainting(); stopRampPainting(); stopInteractablePainting(); stopSquadPainting(); stopResourcePainting(); stopZonePainting(); stopRiverPainting(); stopPlacingZone(); stopObstaclePainting(); stopTreePainting(); stopEraser(); stopBeautifyTool() }
  // Picking an object, creature or zone from a browser (which does not go through stopAllTools) must end Beautify, or Beautify keeps the clicks.
  useEffect(() => { if (placingSid || placingCreatureId || placingZoneSid) stopBeautifyTool() }, [placingSid, placingCreatureId, placingZoneSid]) // eslint-disable-line react-hooks/exhaustive-deps

  const stopCopyMode = () => { setCopyMode('off'); setSelectedKeys(new Set()); setPasteAnchor(null); setCopyNote(null) }

  // A dialog opened elsewhere (the Toolbar's Validate, Publish, New Map...) ends the tool in use, so no tool toaster stays open behind it.
  const closeToolsRef = useRef<() => void>(() => {})
  closeToolsRef.current = () => { stopAllTools(); stopCopyMode() }
  useEffect(() => {
    const onCloseTools = () => closeToolsRef.current()
    window.addEventListener('oe:close-tools', onCloseTools)
    return () => window.removeEventListener('oe:close-tools', onCloseTools)
  }, [])

  // The Fairness tab's "Open Player Areas tool" starts the same tool as its toolbar button.
  const openPlayerAreasToolRef = useRef<() => void>(() => {})
  openPlayerAreasToolRef.current = () => { stopAllTools(); setPaintZone((existingZoneIds[existingZoneIds.length - 1] ?? 0) + 1) }
  useEffect(() => {
    const onOpen = () => openPlayerAreasToolRef.current()
    window.addEventListener('oe:open-player-areas-tool', onOpen)
    return () => window.removeEventListener('oe:open-player-areas-tool', onOpen)
  }, [])

  // Searching selects what it finds (the same selection the Select tool makes), so the hits can be moved or deleted as a batch.
  // Only when the query changes: later edits to the selection (Ctrl+click) are not overridden. Player spawners, portals and zone markers
  // are never part of a selection (isCopyable), so a search for them only highlights.
  useEffect(() => {
    if (!searchQuery.trim()) return
    const keys = searchMatchedItems.filter(isCopyable).map((o) => o.key)
    if (keys.length === 0) { if (copyMode === 'select') setSelectedKeys(new Set()); return }
    if (copyMode !== 'select') {
      stopAllTools()
      setMoveState(null)
      setPortalLinkFrom(null)
      setCopyMode('select')
    }
    setCopyNote(null)
    setSelectedKeys(new Set(keys))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery])

  // Batch delete and nudge of the selection: one undo step each.
  const [batchDeleteConfirming, setBatchDeleteConfirming] = useState(false)
  // Fill area: Finish's layers inside the selection (rmg/fill-area.ts). The result replaces the container in one store write, so it is one undo step.
  const [filling, setFilling] = useState(false)
  // The last Select action that works on a selection or area; the repeat key (T) runs it again on the current one. Kept in memory only.
  const [repeatAction, setRepeatAction] = useState<RepeatAction | null>(null)
  // Beautify: the generator's cosmetic rules inside the selection (rmg/beautify-area.ts); one store write, so one undo step.
  const [beautifying, setBeautifying] = useState(false)
  // The tiles being beautified glow until the new objects have been drawn.
  const [beautifyBusyMask, setBeautifyBusyMask] = useState<Uint8Array | null>(null)
  const [busyCanvasEl, setBusyCanvasEl] = useState<HTMLCanvasElement | null>(null)
  // The stroke being painted glows too, under the brush outline, so the tiles look picked at once.
  const beautifyDarkMask = useMemo(() => {
    if (beautifyBusyMask) return beautifyBusyMask
    if (beautifyStroke.length === 0) return null
    const m = new Uint8Array(sizeX * sizeZ)
    for (const n of beautifyStroke) m[n] = 1
    return m
  }, [beautifyBusyMask, beautifyStroke, sizeX, sizeZ])
  useEffect(() => {
    if (!busyCanvasEl || sizeX <= 0 || sizeZ <= 0) return
    busyCanvasEl.width = sizeX
    busyCanvasEl.height = sizeZ
    const ctx = busyCanvasEl.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, sizeX, sizeZ)
    if (!beautifyDarkMask) return
    const image = ctx.createImageData(sizeX, sizeZ)
    for (let node = 0; node < beautifyDarkMask.length; node++) {
      if (!beautifyDarkMask[node]) continue
      const x = node % sizeX
      const at = ((sizeZ - 1 - (node - x) / sizeX) * sizeX + x) * 4
      image.data[at] = 255; image.data[at + 1] = 205; image.data[at + 2] = 110; image.data[at + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
  }, [busyCanvasEl, sizeX, sizeZ, beautifyDarkMask])
  const [smoothGround, setSmoothGroundState] = useState(() => { try { return localStorage.getItem(SMOOTH_GROUND_KEY) !== '0' } catch { return true } })
  const setSmoothGround = (on: boolean) => { setSmoothGroundState(on); try { localStorage.setItem(SMOOTH_GROUND_KEY, on ? '1' : '0') } catch { /* ignore */ } }
  const beautifyMask = async (mask: Uint8Array, edge: Uint8Array | null, tiles: number) => {
    const current = useMapDocumentStore.getState().container
    if (!catalog || !current || beautifying || filling) return
    setBeautifying(true)
    setBeautifyBusyMask(mask)
    setCopyNote(null)
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    try {
      const out = await beautifyArea(current, catalog, { mask, edge }, { smoothGround }, createSeededRng(Math.floor(Math.random() * 2 ** 31)), (label) => setCopyNote(label))
      useMapDocumentStore.setState({ container: out.container, mapIsDirty: true })
      useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(out.container)))
      const a = out.added
      setCopyNote(t('mapGrid.mapGridDialog.copy.beautifyDone', { objects: a.decorations + a.fauna, tiles: out.tidy.roadTilesFixed + out.roads.tilesChanged + out.tidy.spikesLevelled + a.terrain }))
      logInfo(`Beautify: ${tiles} tiles, scenery amount ${out.decorationDensity.toFixed(2)} (${out.measured ? 'measured from the surroundings' : 'default'}), tidied ${JSON.stringify(out.tidy)}, roads ${JSON.stringify(out.roads)}, ${out.pickupsMoved} pickups freed, ${out.entrancesOpened} objects taken out to open entrances, ${a.terrain} ground tiles repainted`)
    } catch (e) {
      setCopyNote(t('mapGrid.mapGridDialog.copy.beautifyFailed', { message: e instanceof Error ? e.message : String(e) }))
    } finally {
      setBeautifying(false)
      // Two frames later, so the new objects are on screen before the dark goes.
      requestAnimationFrame(() => requestAnimationFrame(() => setBeautifyBusyMask(null)))
    }
  }
  const beautifySelectedArea = () => (areaMask ? beautifyMask(areaMask, areaEdge, areaCount) : Promise.resolve())
  // The Beautify tool: the tiles a stroke, rectangle or bucket picked (already inside the selection, if there is one).
  const beautifyNodes = (nodes: number[]) => {
    if (nodes.length === 0 || !canEditEntities) return Promise.resolve()
    const mask = new Uint8Array(sizeX * sizeZ)
    for (const n of nodes) mask[n] = 1
    return beautifyMask(mask, null, nodes.length)
  }
  const fillSelectedArea = async () => {
    const current = useMapDocumentStore.getState().container
    if (!catalog || !areaMask || !current || filling) return
    setFilling(true)
    setCopyNote(null)
    // Let the busy state paint before the synchronous placement work starts.
    await new Promise((resolve) => window.setTimeout(resolve, 30))
    try {
      const out = await fillArea(current, catalog, { mask: areaMask, edge: areaEdge }, createSeededRng(Math.floor(Math.random() * 2 ** 31)), (label) => setCopyNote(label))
      useMapDocumentStore.setState({ container: out.container, mapIsDirty: true })
      useMapContextStore.getState().setContext(extractMapContext(containerToRawBlocks(out.container)))
      const a = out.added
      setCopyNote(t('mapGrid.mapGridDialog.copy.fillAreaDone', { objects: a.treasures + a.decorations + a.fauna + a.interactables + a.encounters + a.mines + a.regions, roads: a.roads, rivers: a.rivers }))
      logInfo(`Fill area: ${areaCount} tiles, amounts ${out.measured ? 'measured from the surroundings' : 'default'} (${Object.entries(out.densities).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}), ${out.timings.totalMs} ms`)
    } catch (e) {
      setCopyNote(t('mapGrid.mapGridDialog.copy.fillAreaFailed', { message: e instanceof Error ? e.message : String(e) }))
    } finally {
      setFilling(false)
    }
  }
  // Encounter scaler: the selected random-squads when the selection holds any, else every one on the map.
  const [scalerOpen, setScalerOpen] = useState(false)
  const scalerEncounters = useMemo(() => {
    const isEncounter = (o: PlacedObject) => o.type === 0 && o.sid === 'random-squad' && o.randomSquadValue !== undefined
    const fromSelection = copyMode === 'select' ? selectedObjects.filter(isEncounter) : []
    const list = fromSelection.length > 0 ? fromSelection : placedObjects.filter(isEncounter)
    return { fromSelection: fromSelection.length > 0, list: list.map((o) => ({ entityType: o.type, entityId: o.id, value: o.randomSquadValue as number })) }
  }, [copyMode, selectedObjects, placedObjects])
  const scaleEncounters = (entries: { entityType: number; entityId: number; requestedValue: number }[]) => {
    applyEdit({ kind: 'setRandomSquadValues', entries }, 'scale encounters')
    setScalerOpen(false)
  }
  useEffect(() => { setBatchDeleteConfirming(false) }, [selectedKeys, copyMode])
  const deleteSelection = () => {
    if (!canEditEntities || selectedObjects.length === 0) return
    try {
      useMapDocumentStore.getState().applyEditsAsOne((apply) => {
        for (const o of selectedObjects) apply({ kind: 'deleteObject', entityType: o.type, entityId: o.id })
      })
    } catch (e) {
      logError(`Failed to delete the selection: ${e instanceof Error ? e.message : String(e)}`)
      return
    }
    setSelectedKeys(new Set())
    setBatchDeleteConfirming(false)
  }
  const startDeleteSelection = () => { if (settings.confirmBeforeDelete) setBatchDeleteConfirming(true); else deleteSelection() }
  // Where the whole selection would land after moving by (dx, dz); all or nothing: if one object would leave the map, none moves.
  const planSelectionMove = (dx: number, dz: number) => {
    const moves = selectedObjects.map((o) => ({ o, node: (o.z + dz) * sizeX + (o.x + dx), x: o.x + dx }))
    const movingIds = new Set(selectedObjects.filter((o) => o.type === 0 && o.sid === 'random-squad').map((o) => o.id))
    return { moves, ok: moves.every((m) => m.x >= 0 && m.x < sizeX && isNodeInBoundsForMove(m.o, m.node, movingIds)) }
  }
  // Turns the selection a quarter clockwise where it stands (the clipboard's turn, about the selection's own box); all or nothing, one undo step.
  const turnSelection = () => {
    if (!canEditEntities) return
    const plan = rotateObjectsClockwise(selectedObjects, templateLookup, isDecorationSid)
    if (!plan) return
    const movingIds = new Set(plan.filter((p) => p.object.type === 0 && p.object.sid === 'random-squad').map((p) => p.object.id))
    if (plan.some((p) => p.x < 0 || p.x >= sizeX || !isNodeInBoundsForMove(p.object, p.z * sizeX + p.x, movingIds))) return
    try {
      useMapDocumentStore.getState().applyEditsAsOne((apply) => {
        for (const p of plan) {
          if (p.x !== p.object.x || p.z !== p.object.z) apply({ kind: 'moveObject', entityType: p.object.type, entityId: p.object.id, newNode: p.z * sizeX + p.x })
          if (p.object.type === 0 && p.rotation !== (p.object.rotation ?? 0)) apply({ kind: 'rotateObject', entityId: p.object.id, newRotation: p.rotation })
        }
      })
    } catch (e) {
      logError(`Failed to turn the selection: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const nudgeSelection = (dx: number, dz: number) => {
    if (!canEditEntities || selectedObjects.length === 0) return
    const { moves, ok } = planSelectionMove(dx, dz)
    if (!ok) return
    try {
      useMapDocumentStore.getState().applyEditsAsOne((apply) => {
        for (const m of moves) apply({ kind: 'moveObject', entityType: m.o.type, entityId: m.o.id, newNode: m.node })
      })
    } catch (e) {
      logError(`Failed to move the selection: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  useEffect(() => {
    if (!open || !selectionOwnsArrows) return
    const handler = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const step = e.shiftKey ? 5 : 1
      let dx = 0
      let dz = 0
      if (e.key === 'ArrowUp') dz = step
      else if (e.key === 'ArrowDown') dz = -step
      else if (e.key === 'ArrowLeft') dx = -step
      else if (e.key === 'ArrowRight') dx = step
      else return
      e.preventDefault()
      nudgeSelection(dx, dz)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectionOwnsArrows, selectedObjects, sizeX, sizeZ, canEditEntities])

  // Shift and Alt pressed or released mid-drag redraw the rectangle without the mouse having to move. Alt is swallowed because on Windows a
  // lone Alt press otherwise moves focus to the menu bar and the drag loses its keys.
  // Which of Shift (add) / Alt (take away) is held in the Select tool, for the cursor. Alt is swallowed for the same reason as above.
  const [selectMod, setSelectMod] = useState<'add' | 'subtract' | null>(null)
  useEffect(() => {
    if (!open || copyMode !== 'select') { setSelectMod(null); return }
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Alt') e.preventDefault()
      const next = e.altKey ? 'subtract' : e.shiftKey ? 'add' : null
      setSelectMod((prev) => (prev === next ? prev : next))
    }
    window.addEventListener('keydown', handler)
    window.addEventListener('keyup', handler)
    const clear = () => setSelectMod(null)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('keydown', handler)
      window.removeEventListener('keyup', handler)
      window.removeEventListener('blur', clear)
    }
  }, [open, copyMode])
  const rectDragging = rectanglePreview !== null
  useEffect(() => {
    if (!rectDragging) return
    const handler = (e: KeyboardEvent) => {
      // Held keys auto-repeat keydown; every repeat re-rendered the whole dialog, which made Alt-drag crawl.
      if ((e.key !== 'Shift' && e.key !== 'Alt') || e.repeat) {
        if (e.key === 'Alt') e.preventDefault()
        return
      }
      const drag = rectangleDragRef.current
      const pointer = rectPointerRef.current
      if (e.key === 'Alt') e.preventDefault()
      setRectMods((prev) => (prev.shift === e.shiftKey && prev.alt === e.altKey ? prev : { shift: e.shiftKey, alt: e.altKey }))
      if (drag && pointer) setRectanglePreview(computeRectangleBounds(drag.startX, drag.startZ, pointer.x, pointer.z, drag.tool !== 'select' && e.shiftKey, drag.tool !== 'select' && e.altKey, sizeX, sizeZ))
    }
    window.addEventListener('keydown', handler)
    window.addEventListener('keyup', handler)
    return () => {
      window.removeEventListener('keydown', handler)
      window.removeEventListener('keyup', handler)
    }
  }, [rectDragging, sizeX, sizeZ])

  // Ends when another tool starts, so a stale Select cannot swallow that tool's clicks.
  const otherToolActive = !!placingSid || !!placingCreatureId || !!placingZoneSid || paintBiome !== null || levelBrush !== null || waterBrush !== null || roadBrush !== null || rampActive || interactableActive || squadActive || riverActive || obstacleBrushActive || treesActive || eraserActive || beautifyActive || resourceActive || paintZone !== null || !!moveState || !!portalLinkFrom
  useEffect(() => {
    if (copyMode !== 'off' && otherToolActive) stopCopyMode()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copyMode, otherToolActive])

  useEffect(() => {
    if (!open || copyMode === 'off') return
    const handler = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (copyMode === 'paste') { setCopyMode('select'); setPasteAnchor(null) }
      else if (selectedKeys.size > 0) setSelectedKeys(new Set())
      // Nothing picked: Esc leaves the tool. The area stays (it limits painting); Esc with no tool on, or Deselect, clears it.
      else stopCopyMode()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, copyMode, selectedKeys, clipboard, selectedObjects, templateLookup])

  // Outlines of the selected objects and the paste preview, as one layer so each tile needs no element of its own.
  const selectionOutlines = useMemo(() => {
    const boxes: { key: string; minX: number; maxX: number; minZ: number; maxZ: number }[] = []
    for (const obj of selectedObjects) {
      const cells = (obj.type !== 2 ? resolveFootprintCells(obj, catalog).filter((c) => c.value !== 0) : [])
      const xs = cells.map((c) => c.x)
      const zs = cells.map((c) => c.z)
      boxes.push(cells.length === 0
        ? { key: obj.key, minX: obj.x, maxX: obj.x, minZ: obj.z, maxZ: obj.z }
        : { key: obj.key, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) })
    }
    return boxes
  }, [selectedObjects, catalog])

  // While the selection is dragged: where it would land, and whether every object fits there.
  const groupGhost = groupDelta && (groupDelta.dx !== 0 || groupDelta.dz !== 0) ? { ...groupDelta, ok: planSelectionMove(groupDelta.dx, groupDelta.dz).ok } : null

  // Brush-radius parity with Terrain/Level/Obstacles (stagePaintNode's own
  // tilesInRadius expansion) — every tile in the circular brush gets the
  // same sid staged, each still individually bounds/blocked-checked (an
  // object has a real footprint, unlike a terrain value, so a tile the
  // brush covers isn't necessarily paintable).
  const stageObjectPaint = useCallback((node: number, sid: string) => {
    // city-spawner/hero-spawner are real player-start points, never a
    // decorative scatter — always single-tile, brush Size/Disperse ignored.
    const around = isSingleTileSid(sid) ? [node] : limitToArea(tilesInRadius(node % sizeX, Math.floor(node / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
    // From a category every tile draws its own object, once: dragging back over a staged tile must not re-roll it.
    const picks = (categoryPool ? around.filter((n) => !paintObjectStaged.has(n)) : around).map((n): [number, string] => [n, sidForTile(n, sid)])
      .filter(([n, s]) => isNodeInBoundsForPlacement(s, n) && !isNodeBlockedForObjectPaint(n) && placeableInArea(s, n))
    if (picks.length === 0 || (!categoryPool && picks.every(([n]) => paintObjectStaged.get(n) === sid))) return
    setPaintObjectStaged((prev) => {
      const next = new Map(prev)
      for (const [n, s] of picks) next.set(n, s)
      return next
    })
  }, [isNodeInBoundsForPlacement, isNodeBlockedForObjectPaint, paintObjectStaged, brushRadius, brushDisperse, sizeX, sizeZ, categoryPool, sidForTile])

  // Rectangle mode and Bucket fill pass an explicit `nodes` list (freshly
  // computed, not staged via drag) — mirrors commitObstacleStroke(nodes?)'s
  // "Rectangle's whole region is known synchronously, freehand uses the
  // already-staged preview" shape. Unlike Obstacles' sampled additions,
  // `nodes` here isn't pre-filtered for validity (it's just every tile in
  // the rectangle/region), so it needs the same per-node bounds/blocked
  // check stageObjectPaint already does.
  const commitObjectPaintStroke = useCallback((nodes?: number[]) => {
    const sid = placingSid
    const entries: [number, string][] = nodes
      ? (sid ? nodes.map((n): [number, string] => [n, sidForTile(n, sid)]).filter(([n, s]) => isNodeInBoundsForPlacement(s, n) && !isNodeBlockedForObjectPaint(n) && placeableInArea(s, n)) : [])
      : [...paintObjectStaged.entries()].filter(([n, s]) => placeableInArea(s, n))
    if (entries.length === 0) return
    const additions = entries.map(([node, s]) => ({ node, sid: s, rotation: randomInitialRotation(s) }))
    const sidByNode = new Map(entries)
    const deletions = placedObjects
      .filter((o) => o.type === 0 && objectPaintReplaces(sidByNode.get(o.node), o))
      .map((o) => o.id)
    setPaintObjectStaged(new Map())
    applyEdit({ kind: 'paintObjects', additions, deletions }, 'paint objects')
  }, [paintObjectStaged, placedObjects, randomInitialRotation, applyEdit, placingSid, sidForTile, isNodeInBoundsForPlacement, isNodeBlockedForObjectPaint, objectPaintReplaces])

  // ── In-progress-stroke full-fidelity preview (issue #195 Phase 1) —
  // deliberately placed here rather than up near sortedIconEntries, since a
  // useMemo's dependency array is evaluated at THIS render's hook-call time
  // and can't forward-reference moveState/deleteConfirmTarget/
  // paintObjectStaged, all declared earlier in the component body but after
  // sortedIconEntries.

  // Committed objects an in-progress Paint Objects drag stroke will delete
  // on commit — mirrors commitObjectPaintStroke's own `deletions` filter
  // exactly, so the preview can never disagree with what committing produces.
  const stagedPaintObjectDeletionKeys = useMemo(() => {
    const keys = new Set<string>()
    if (paintObjectStaged.size === 0) return keys
    for (const o of placedObjects) {
      if (o.type === 0 && objectPaintReplaces(paintObjectStaged.get(o.node), o)) {
        keys.add(o.key)
      }
    }
    return keys
  }, [paintObjectStaged, placedObjects, objectPaintReplaces])

  // Staged Paint Objects additions, rendered with their real catalog icon
  // instead of a flat swatch. Bounded by paintObjectStaged.size (a brush
  // stroke, never the whole map), so this stays a small additive DOM layer,
  // not the "one DOM node per map tile" pattern this project avoids.
  // Deliberately single-cell even for a multi-tile template — an accepted
  // simplification for a transient preview; the actual saved placement still
  // renders through the normal committed-object pipeline once saved.
  const stagedObjectPaintIcons = useMemo(() => {
    if (!showIcons || paintObjectStaged.size === 0) return []
    const icons: { key: string; left: number; top: number; sid: string }[] = []
    for (const [node, sid] of paintObjectStaged) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      icons.push({ key: `paintobj${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid })
    }
    return icons
  }, [showIcons, paintObjectStaged, sizeX, sizeZ])

  // Same real-icon live-preview treatment for the Obstacles/Trees brushes'
  // staged (not yet committed) additions — user-requested: previously
  // nothing rendered for either until the stroke released.
  const stagedObstacleIcons = useMemo(() => {
    if (!showIcons || obstacleStaged.length === 0) return []
    return obstacleStaged.map(({ node, sid }) => {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      return { key: `obstacle${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid }
    })
  }, [showIcons, obstacleStaged, sizeX, sizeZ])
  const stagedTreeIcons = useMemo(() => {
    if (!showIcons || treeStaged.length === 0) return []
    return treeStaged.map(({ node, sid }) => {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      return { key: `tree${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid }
    })
  }, [showIcons, treeStaged, sizeX, sizeZ])
  const stagedInteractableIcons = useMemo(() => {
    if (!showIcons || interactableStaged.size === 0) return []
    const icons: { key: string; left: number; top: number; sid: string }[] = []
    for (const [node, sid] of interactableStaged) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      icons.push({ key: `interactable${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid })
    }
    return icons
  }, [showIcons, interactableStaged, sizeX, sizeZ])
  // Resources painted with the Resource brush show while the button is still down, like every other brush.
  const stagedResourceIcons = useMemo(() => {
    if (!showIcons || resourceStaged.size === 0) return []
    const icons: { key: string; left: number; top: number; sid: string }[] = []
    for (const [node, sid] of resourceStaged) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      icons.push({ key: `resource${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid })
    }
    return icons
  }, [showIcons, resourceStaged, sizeX, sizeZ])
  const stagedSquadIcons = useMemo(() => {
    if (!showIcons || squadStaged.size === 0) return []
    const icons: { key: string; left: number; top: number; sid: string }[] = []
    for (const node of squadStaged.keys()) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      icons.push({ key: `squad${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid: 'random-squad' })
      if (squadPlaceResourceAbove && z < sizeZ - 1) {
        icons.push({ key: `squadres${node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - (z + 1)) * BASE_CELL_PX, sid: 'random-res' })
      }
    }
    return icons
  }, [showIcons, squadStaged, squadPlaceResourceAbove, sizeX, sizeZ])

  // Staged Move destination — same real-icon treatment as a paint-object
  // addition above, so the preview shows where the object will actually
  // land instead of only an outline box (the source tile fades out instead,
  // via isMoveSource in the icon render loop below).
  const stagedMoveIcon = useMemo(() => {
    if (!showIcons || !moveState) return null
    const x = moveState.node % sizeX
    const z = Math.floor(moveState.node / sizeX)
    return { key: `move${moveState.node}`, left: x * BASE_CELL_PX, top: (sizeZ - 1 - z) * BASE_CELL_PX, sid: moveState.sid }
  }, [showIcons, moveState, sizeX, sizeZ])

  useEffect(() => {
    if (!open || (!placingSid && !placingCreatureId && !placingZoneSid && !objectBrowserOpen && paintBiome === null && levelBrush === null && waterBrush === null && roadBrush === null && !rampActive && !interactableActive && !squadActive && !riverActive && !obstacleBrushActive && !treesActive && !eraserActive && !beautifyActive && paintZone === null && !moveState && !portalLinkFrom)) return
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Defer to a focused text field's own Escape handling (e.g. the
      // object browser's search popover) — otherwise this would close the
      // whole browser out from under a popover that Radix is already
      // closing on its own, the same "Escape does too much" class of bug
      // just fixed for the dialog itself.
      const tag = (document.activeElement as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      // moveState checked first: the doc comment on DraggableDialogContent's
      // onEscapeKeyDown ("Escape is reserved for canceling an in-progress
      // Move/Place") was never actually true for Move — this effect's guard
      // above never included moveState, so Escape silently did nothing while
      // a drag-to-move was staged, with no other way to cancel it short of
      // finding its Save/Cancel buttons (which requires it to be selected).
      if (portalLinkFrom) setPortalLinkFrom(null)
      else if (moveState) cancelMove()
      else if (placingSid) stopPlacingOrClearStaged()
      else if (placingCreatureId) stopPlacingCreature()
      else if (placingZoneSid) stopPlacingZone()
      else if (paintBiome !== null) stopPainting()
      else if (levelBrush !== null) stopLevelPainting()
      else if (waterBrush !== null) stopWaterPainting()
      else if (roadBrush !== null) stopRoadPainting()
      else if (rampActive) stopRampPainting()
      else if (interactableActive) stopInteractablePainting()
      else if (squadActive) stopSquadPainting()
      else if (riverActive) stopRiverPainting()
      else if (obstacleBrushActive) stopObstaclePainting()
      else if (treesActive) stopTreePainting()
      else if (eraserActive) stopEraser()
      else if (beautifyActive) stopBeautifyTool()
      else if (resourceActive) stopResourcePainting()
      else if (paintZone !== null) stopZonePainting()
      else setObjectBrowserOpen(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, placingSid, placingCreatureId, placingZoneSid, objectBrowserOpen, paintBiome, levelBrush, waterBrush, roadBrush, rampActive, interactableActive, squadActive, riverActive, obstacleBrushActive, treesActive, eraserActive, beautifyActive, resourceActive, paintZone, moveState, portalLinkFrom, paintObjectStaged])

  // Ctrl+Z / Cmd+Z undoes the last edit applied to the in-memory .map
  // document (issue #195 follow-up: useMapDocumentStore's own zundo
  // temporal() covers this now — no local staging state to restore). Shift
  // (or Ctrl+Y) redoes. A separate effect from Escape's above since it
  // needs to listen whenever there's history to undo/redo, independent of
  // which (if any) placing/paint/move mode is currently active.
  const gridHistory = (redo: boolean) => runHistory(redo ? 'redo' : 'undo')

  // Delete/Backspace deletes whichever placed object/marker/squad is currently selected.
  const deleteSelected = () => {
    if (!canEditEntities) return false
    if (moveState) return false // an in-progress Move already owns arrow keys/Escape
    if (copyMode === 'select' && selectedKeys.size > 0) { startDeleteSelection(); return }
    const target = selectedItems.find((i) => i.key === inspectedItem?.key) ?? selectedItems[0] ?? null
    if (!target) return false
    // Make sure the confirm row is actually visible if the column was collapsed.
    if (columnClosed && selectedNode !== null) selectNode(selectedNode)
    startDelete(target)
  }

  const pressToolButton = (id: string): boolean => {
    const button = document.querySelector<HTMLButtonElement>(`[data-hotkey-tool="${id}"]`)
    if (!button || button.disabled) return false
    button.click()
    return true
  }

  // The actions the repeat key can run: each acts on the current selection or area, and is only offered when its icon is enabled.
  const canRunAction = (a: RepeatAction): boolean => {
    if (copyMode !== 'select') return false
    if (a === 'fill') return !!catalog && areaCount > 0 && !filling && !beautifying && canEditEntities
    if (a === 'beautify') return !!catalog && areaCount > 0 && !filling && !beautifying && canEditEntities
    if (a === 'copy') return selectedKeys.size > 0 || areaCount > 0
    return selectedKeys.size > 0 && canEditEntities
  }
  const runAction = (a: RepeatAction): boolean => {
    if (!canRunAction(a)) return false
    setRepeatAction(a)
    if (a === 'fill') void fillSelectedArea()
    else if (a === 'beautify') void beautifySelectedArea()
    else if (a === 'copy') copySelection()
    else turnSelection()
    return true
  }

  useHotkeys('mapGrid', {
    gridRepeat: () => (repeatAction ? runAction(repeatAction) : false),
    gridUndo: () => gridHistory(false),
    gridRedo: () => gridHistory(true),
    gridRedoAlt: () => gridHistory(true),
    gridDelete: deleteSelected,
    gridDeleteAlt: deleteSelected,
    gridCopy: () => {
      return runAction('copy')
    },
    gridMinimap: () => updateSettings({ ...settings, showMinimap: !settings.showMinimap }),
    gridDeselect: () => {
      if (!areaMask) return false
      deselectArea()
    },
    gridInvertSelection: () => {
      if (!areaMask) return false
      invertArea()
    },
    gridPaste: () => {
      if (!clipboard || otherToolActive) return false
      setCopyMode('paste')
    },
    gridFlip: () => {
      if (copyMode !== 'paste') return false
      flipClipboard()
    },
    gridRotate: () => {
      if (copyMode === 'paste') { turnClipboard(); return }
      return runAction('turn')
    },
    // Presses the tool's idle toolbar button; a tool that is already running has no such button, so the key then does nothing.
    ...Object.fromEntries(["toolTerrain","toolObjects","toolSpawner","toolHero","toolLandmark","toolEncounter","toolResource","toolLevel","toolRamp","toolWater","toolRiver","toolRoad","toolObstacles","toolTrees","toolWalkables","toolPlayerAreas","toolEraser","toolSelect","toolReach","toolFavorites","toolBlocked"].map((id) => [id, () => pressToolButton(id)])),
  }, open)


  const placingFootprintBounds = useMemo(() => {
    if (!activePlacingSid || hoveredNode === null) return null
    const x = hoveredNode % sizeX
    const z = Math.floor(hoveredNode / sizeX)
    const template = catalog?.mapObjects.find((o) => o.id === activePlacingSid)
    return footprintIconBounds(computeFootprintTiles(template, x, z)) ?? { minX: x, maxX: x, minZ: z, maxZ: z }
  }, [activePlacingSid, hoveredNode, sizeX, catalog])
  const placingValid = activePlacingSid !== null && hoveredNode !== null && isNodeInBoundsForPlacement(activePlacingSid, hoveredNode)

  // The Zones tool's ghost: the chosen shape under the cursor, red where it would not fit on the map.
  const zoneGhost = useMemo(() => {
    if (!placingZoneSid || hoveredNode === null) return null
    const zone = catalog?.zoneTemplates.find((z) => z.id === placingZoneSid)
    const x = hoveredNode % sizeX
    const z = Math.floor(hoveredNode / sizeX)
    const cells = computeFootprintTiles(zone, x, z)
    const bounds = footprintIconBounds(cells) ?? { minX: x, maxX: x, minZ: z, maxZ: z }
    return { bounds, valid: isFootprintInBounds(cells, sizeX, sizeZ) }
  }, [placingZoneSid, hoveredNode, sizeX, sizeZ, catalog])

  // Brush-shape cursor preview (requested follow-up to the brush-radius
  // control) — same gating as the Size stepper's own visibility (Freehand
  // mode, Terrain-non-Bucket/Level/Obstacles/Landmark/Encounter/Resource):
  // shows the actual circular tilesInRadius() shape centered on the hovered
  // tile, not just a plain single-tile square, so the brush's real
  // footprint is visible before every click/drag rather than only after.
  // Bounded by brushRadius (max 5 -> at most ~69 tiles), a tiny cursor-
  // following set, not a per-map-tile render — doesn't reintroduce the
  // one-DOM-node-per-map-tile pattern this codebase avoids. Ramp/Road stay
  // deliberately excluded — always single-tile, no brush shape to preview.
  // Each tool keeps its own Brush/Bucket flag, and switching tools does not reset it. Only the active tool's flag counts, or a bucket left on
  // by another tool hid Size and Disperse for brush tools that have no Brush/Bucket switch to turn it off again.
  const activeToolIsBucket =
    (paintBiome !== null && terrainBucketMode) ||
    (levelBrush !== null && levelBucketMode) ||
    (obstacleBrushActive && obstacleBucketMode) ||
    (treesActive && treeBucketMode) ||
    (beautifyActive && beautifyBucketMode) ||
    (paintZone !== null && zoneBucketMode) ||
    (placingSid !== null && !isSingleTileSid(placingSid) && objectsBucketMode)

  const brushToolActive = interactionMode === 'freehand' && !activeToolIsBucket && (paintBiome !== null || levelBrush !== null || obstacleBrushActive || treesActive || eraserActive || beautifyActive || paintZone !== null || (placingSid !== null && !isSingleTileSid(placingSid)) || interactableActive || squadActive || resourceActive)
  const brushPreviewTiles = useMemo(() => {
    if (!brushToolActive || hoveredNode === null) return []
    const hover = limitToArea(tilesInRadius(hoveredNode % sizeX, Math.floor(hoveredNode / sizeX), brushRadius, sizeX, sizeZ, brushDisperse))
    return beautifyStroke.length > 0 ? [...beautifyStroke, ...hover] : hover
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brushToolActive, hoveredNode, brushRadius, brushDisperse, sizeX, sizeZ, areaMask, beautifyStroke])

  // The brush is drawn as one outline round the whole shape (edges that touch another brush tile are left out) instead of a square per tile.
  const brushOutline = useMemo(() => {
    if (brushPreviewTiles.length === 0) return ''
    const has = new Set(brushPreviewTiles)
    const c = effectiveCellPx
    let d = ''
    for (const node of brushPreviewTiles) {
      const x = node % sizeX
      const z = Math.floor(node / sizeX)
      const left = x * c
      const top = (sizeZ - 1 - z) * c
      if (!has.has(node + sizeX)) d += `M${left} ${top}h${c}`
      if (!has.has(node - sizeX)) d += `M${left} ${top + c}h${c}`
      if (x === 0 || !has.has(node - 1)) d += `M${left} ${top}v${c}`
      if (x === sizeX - 1 || !has.has(node + 1)) d += `M${left + c} ${top}v${c}`
    }
    return d
  }, [brushPreviewTiles, sizeX, sizeZ, effectiveCellPx])
  // Tools that paint one known object show it on the brush tiles instead of empty squares (the Objects brush, and Encounter's random-squad).
  const brushGhostSid = brushToolActive && !beautifying && beautifyStroke.length === 0 ? (squadActive ? 'random-squad' : placingSid !== null && !isSingleTileSid(placingSid) ? placingSid : null) : null
  const brushGhostVisual = useMemo(
    () => (brushGhostSid ? resolveGridCellVisual({ key: 'brush-ghost', type: 0, id: -1, sid: brushGhostSid, x: 0, z: 0, node: 0 }, catalog, undefined, settings.iconImagesEnabled) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [brushGhostSid, catalog, settings.iconImagesEnabled, renderIndex],
  )

  // The settings of whichever brush tool is armed, in one floating panel (PaintToaster) instead of controls spread over the toolbar.
  const vfxIcons: Record<VfxKind, ReactNode> = {
    fog: <CloudFog className="h-4 w-4" />,
    smoke: <Cloud className="h-4 w-4" />,
    fireflies: <Swarm className="h-4 w-4" style={{ color: FIREFLY_COLORS[fireflyIndex].color }} />,
    fire: <Flame className="h-4 w-4" />,
    light: <Lightbulb className="h-4 w-4" />,
    skyLight: <SunMedium className="h-4 w-4" />,
  }
  const vfxLabels: Record<VfxKind, string> = {
    fog: t('mapGrid.mapGridDialog.vfxKindFog'),
    smoke: t('mapGrid.mapGridDialog.vfxKindSmoke'),
    fireflies: t('mapGrid.mapGridDialog.vfxKindFireflies'),
    fire: t('mapGrid.mapGridDialog.vfxKindFire'),
    light: t('mapGrid.mapGridDialog.vfxKindLight'),
    skyLight: t('mapGrid.mapGridDialog.vfxKindSkyLight'),
  }
  const fireflyColorNames = [t('mapGrid.mapGridDialog.vfxColorBlue'), t('mapGrid.mapGridDialog.vfxColorPurple'), t('mapGrid.mapGridDialog.vfxColorRed'), t('mapGrid.mapGridDialog.vfxColorYellow')]
  const vfxPicker = (
    <div className="flex flex-wrap gap-1">
      {VFX_KINDS.map((k) => (
        <TooltipPrimitive.Root key={k} delayDuration={80}>
          <TooltipPrimitive.Trigger asChild>
            <button
              type="button"
              aria-label={vfxLabels[k]}
              aria-pressed={vfxKind === k}
              onClick={(e) => {
                // Radix closes a tooltip on click; the fireflies tooltip names the new colour, so it has to stay.
                e.preventDefault()
                if (k === 'fireflies' && vfxKind === 'fireflies') setFireflyIndex((i) => (i + 1) % FIREFLY_COLORS.length)
                setVfxKind(k)
              }}
              className={`flex h-8 w-8 items-center justify-center rounded border transition-colors ${vfxKind === k ? 'border-border bg-secondary text-secondary-foreground' : 'border-transparent text-foreground/60 hover:bg-accent'}`}
            >
              {vfxIcons[k]}
            </button>
          </TooltipPrimitive.Trigger>
          <TooltipPrimitive.Portal>
            {/* The same black tooltip as ToolButton. */}
            <TooltipPrimitive.Content
              side="top"
              sideOffset={8}
              className="z-[1100] rounded-lg bg-foreground px-2.5 py-1 text-xs font-medium text-background shadow-lg ring-1 ring-black/10 animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0"
            >
              {k === 'fireflies' ? `${vfxLabels[k]} (${fireflyColorNames[fireflyIndex]})` : vfxLabels[k]}
              <TooltipPrimitive.Arrow className="fill-foreground" width={10} height={5} />
            </TooltipPrimitive.Content>
          </TooltipPrimitive.Portal>
        </TooltipPrimitive.Root>
      ))}
    </div>
  )
  const brushSettings = (tool: 'obstacles' | 'trees' | 'flowers' | 'interactable' | 'squad' | 'resource' | 'favorite') => (
    <ToolBrushSettings
      tool={tool}
      mountainChance={obstacleMountainChance}
      onMountainChanceChange={setObstacleMountainChance}
      poolChance={obstaclePoolChance}
      onPoolChanceChange={setObstaclePoolChance}
      biomePurity={tool === 'favorite' ? favoriteBiomePurity : tool === 'obstacles' ? obstacleBiomePurity : tool === 'trees' ? treeBiomePurity : tool === 'flowers' ? flowerBiomePurity : tool === 'squad' ? squadBiomePurity : interactableBiomePurity}
      onBiomePurityChange={tool === 'favorite' ? setFavoriteBiomePurity : tool === 'obstacles' ? setObstacleBiomePurity : tool === 'trees' ? setTreeBiomePurity : tool === 'flowers' ? setFlowerBiomePurity : tool === 'squad' ? setSquadBiomePurity : setInteractableBiomePurity}
      grassChance={flowerGrassChance}
      onGrassChanceChange={setFlowerGrassChance}
      allowHighContrastBiomes={tool === 'favorite' ? favoriteAllowHighContrast : tool === 'obstacles' ? obstacleAllowHighContrast : tool === 'trees' ? treeAllowHighContrast : tool === 'flowers' ? flowerAllowHighContrast : interactableAllowHighContrast}
      onAllowHighContrastBiomesChange={tool === 'favorite' ? setFavoriteAllowHighContrast : tool === 'obstacles' ? setObstacleAllowHighContrast : tool === 'trees' ? setTreeAllowHighContrast : tool === 'flowers' ? setFlowerAllowHighContrast : setInteractableAllowHighContrast}
      squadDifficulties={squadDifficulties}
      onToggleSquadDifficulty={toggleSquadDifficulty}
      squadDifficultyRanges={settings.squadDifficultyRanges}
      squadPlaceResourceAbove={squadPlaceResourceAbove}
      onSquadPlaceResourceAboveChange={setSquadPlaceResourceAbove}
      resourceGuardBelow={resourceGuardBelow}
      onResourceGuardBelowChange={setResourceGuardBelow}
    />
  )
  const paintToaster = (() => {
    const shape = { value: interactionMode, onChange: setInteractionMode }
    const brush = { radius: brushRadius, onRadius: setBrushRadius, disperse: brushDisperse, onDisperse: setBrushDisperse }
    const paintTitles = { brushTitle: t('mapGrid.mapGridDialog.freehandBrushDragToPaint'), bucketTitle: t('mapGrid.mapGridDialog.bucketFillClickToFill') }
    const scatterTitles = { brushTitle: t('mapGrid.mapGridDialog.freehandBrushDragToScatter'), bucketTitle: t('mapGrid.mapGridDialog.bucketFillClickToScatter') }
    if (paintBiome !== null) {
      return (
        <PaintToaster
          title={t('mapGrid.mapGridDialog.terrain')}
          onClose={stopPainting}
          kinds={{ options: PAINT_BIOME_ORDER.map((b) => ({ value: b, label: biomeName(b), swatch: BIOME_BASE_COLORS[b] })), value: paintBiome, onChange: (v) => setPaintBiome(v as BiomeId) }}
          bucket={{ value: terrainBucketMode, onChange: setTerrainBucketMode, ...paintTitles }}
          shape={shape} brush={brush} staged={paintStaged.size}
        />
      )
    }
    if (placingSid && !isSingleTileSid(placingSid)) {
      return (
        <PaintToaster
          title={t('shared.objects')}
          onClose={stopPlacingOrClearStaged}
          bucket={{ value: objectsBucketMode, onChange: setObjectsBucketMode, brushTitle: paintTitles.brushTitle, bucketTitle: t('mapGrid.mapGridDialog.bucketFillClickToStamp') }}
          shape={shape} brush={brush} staged={paintObjectStaged.size}
        >
          {activeCategory ? brushSettings('favorite') : undefined}
        </PaintToaster>
      )
    }
    if (spawnerPlacing) {
      return (
        <PaintToaster
          title={t('shared.spawner')}
          onClose={stopPlacingOrClearStaged}
          kinds={{
            options: [{ value: 'city', label: t('shared.city'), title: t('mapGrid.mapGridDialog.citySpawner') }, { value: 'hero', label: t('common.statsDialog.hero'), title: t('mapGrid.mapGridDialog.heroSpawner') }],
            value: spawnerKind,
            onChange: (v) => { setSpawnerKind(v as 'city' | 'hero'); setPlacingSid(v === 'city' ? 'city-spawner' : 'hero-spawner') },
          }}
          staged={paintObjectStaged.size}
        />
      )
    }
    if (interactableActive) return <PaintToaster title={t('mapGrid.mapGridDialog.landmark')} onClose={stopInteractablePainting} shape={shape} brush={brush}>{brushSettings('interactable')}</PaintToaster>
    if (squadActive) return <PaintToaster title={t('mapGrid.mapGridDialog.encounter')} onClose={stopSquadPainting} shape={shape} brush={brush}>{brushSettings('squad')}</PaintToaster>
    if (resourceActive) return <PaintToaster title={t('mapGrid.mapGridDialog.resource')} onClose={stopResourcePainting} shape={shape} brush={brush}>{brushSettings('resource')}</PaintToaster>
    if (levelBrush !== null) {
      return (
        <PaintToaster
          title={t('mapGrid.mapGridDialog.level')}
          onClose={stopLevelPainting}
          kinds={{
            options: [{ value: -1, label: t('mapGrid.mapGridDialog.lower') }, { value: 0, label: t('mapGrid.mapGridDialog.flat') }, { value: 1, label: t('mapGrid.mapGridDialog.higher') }],
            value: levelBrush,
            onChange: (v) => setLevelBrush(v as -1 | 0 | 1),
          }}
          bucket={{ value: levelBucketMode, onChange: setLevelBucketMode, ...paintTitles }}
          shape={shape} brush={brush} staged={paintLevelStaged.size}
        />
      )
    }
    if (waterBrush !== null) {
      return (
        <PaintToaster
          title={t('common.generateRandomMapDialog.water')}
          onClose={stopWaterPainting}
          kinds={{ list: true, options: WATER_TYPE_ORDER.map((w) => ({ value: w, label: waterTypeName(w), preview: <WaterSwatch waterId={w} /> })), value: waterBrush, onChange: (v) => setWaterBrush(v as typeof waterBrush) }}
        />
      )
    }
    if (roadBrush !== null) {
      return (
        <PaintToaster
          title={t('mapGrid.mapGridDialog.road')}
          onClose={stopRoadPainting}
          kinds={{ options: ([1, 2] as const).map((r) => ({ value: r, label: roadTypeName(r), swatch: ROAD_BASE_COLORS[r] })), value: roadBrush, onChange: (v) => setRoadBrush(v as 1 | 2) }}
          staged={paintRoadStaged.size}
        />
      )
    }
    if (obstacleBrushActive) {
      return (
        <PaintToaster
          title={t('common.templateDetailsDialog.obstacles')}
          onClose={stopObstaclePainting}
          bucket={{ value: obstacleBucketMode, onChange: setObstacleBucketMode, ...scatterTitles }}
          shape={shape} brush={{ ...brush, bucketDisperse: true }}
        >
          {brushSettings('obstacles')}
        </PaintToaster>
      )
    }
    if (treesActive) {
      return (
        <PaintToaster
          title={t(treeKind === 'flowers' ? 'mapGrid.mapGridDialog.walkables' : treeKind === 'vfx' ? 'mapGrid.mapGridDialog.vfx' : 'mapGrid.mapGridDialog.trees')}
          onClose={stopTreePainting}
          bucket={{ value: treeBucketMode, onChange: setTreeBucketMode, ...scatterTitles }}
          shape={shape} brush={brush}
        >
          {treeKind === 'vfx' ? vfxPicker : brushSettings(treeKind)}
        </PaintToaster>
      )
    }
    if (paintZone !== null) {
      const ids = [...new Set([...existingZoneIds, paintZone])].sort((a, b) => a - b)
      return (
        <PaintToaster
          title={t('mapGrid.mapGridDialog.playerAreas')}
          onClose={stopZonePainting}
          kinds={{
            options: [
              ...ids.map((z) => ({ value: z, label: t('mapGrid.mapGridDialog.zoneN', { zone: z }), swatch: colorForZone(z) })),
              { value: 'new', label: `+ ${t('mapGrid.mapGridDialog.newZone')}` },
            ],
            value: paintZone,
            onChange: (v) => setPaintZone(v === 'new' ? (existingZoneIds[existingZoneIds.length - 1] ?? 0) + 1 : Number(v)),
          }}
          bucket={{ value: zoneBucketMode, onChange: setZoneBucketMode, brushTitle: paintTitles.brushTitle, bucketTitle: t('mapGrid.mapGridDialog.bucketFillClickToFill2') }}
          shape={shape} brush={brush} staged={paintZoneStaged.size}
        >
          {canEditEntities && (
            <div className="space-y-1.5 border-t border-border pt-2">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{t('mapGrid.mapGridDialog.autoAreasSection')}</span>
              <Button size="sm" className="h-7 w-full text-xs" disabled={playerCityCount < 2} onClick={runAutoAreas}>{t('mapGrid.mapGridDialog.autoAreasButton')}</Button>
              <p className="text-muted-foreground">
                {playerCityCount < 2 ? t('mapGrid.mapGridDialog.autoAreasNeedCities') : hasAnyAreas ? t('mapGrid.mapGridDialog.autoAreasHintReplace') : t('mapGrid.mapGridDialog.autoAreasHint')}
              </p>
            </div>
          )}
        </PaintToaster>
      )
    }
    if (beautifyActive) {
      return (
        <PaintToaster
          title={t('mapGrid.mapGridDialog.copy.beautify')}
          onClose={stopBeautifyTool}
          bucket={{ value: beautifyBucketMode, onChange: setBeautifyBucketMode, brushTitle: paintTitles.brushTitle, bucketTitle: t('mapGrid.mapGridDialog.copy.beautifyBucketTitle') }}
          shape={shape} brush={brush}
        >
          <label className="flex items-center justify-between gap-2" title={t('mapGrid.mapGridDialog.copy.smoothGroundTitle')}>
            <span>{t('mapGrid.mapGridDialog.copy.smoothGround')}</span>
            <Switch checked={smoothGround} onCheckedChange={setSmoothGround} />
          </label>
          <p className="text-muted-foreground">{t('mapGrid.mapGridDialog.copy.beautifyToolHint')}</p>
          {beautifying && <p className="flex items-center gap-1.5 text-amber-600"><Loader2 className="h-3 w-3 animate-spin" />{copyNote ?? t('mapGrid.mapGridDialog.copy.beautifyBusy')}</p>}
          {!beautifying && copyNote && <p>{copyNote}</p>}
        </PaintToaster>
      )
    }
    if (eraserActive) return <PaintToaster title={t('mapGrid.mapGridDialog.eraser')} onClose={stopEraser} shape={shape} brush={brush} />
    return null
  })()

  const hoveredScreenRow = hoveredNode !== null ? sizeZ - 1 - Math.floor(hoveredNode / sizeX) : null
  const hoveredX = hoveredNode !== null ? hoveredNode % sizeX : null

  const focusRequest = useMapGridStore((s) => s.focusRequest)
  const clearFocusRequest = useMapGridStore((s) => s.clearFocusRequest)

  useEffect(() => {
    if (!focusRequest) return
    // containerSize isn't measured yet on first mount (e.g. Map Grid was
    // closed when the row was clicked) — wait for the ResizeObserver instead
    // of centering against a 0x0 viewport.
    if (containerSize.width === 0 && containerSize.height === 0) return
    centerOnTile(focusRequest.x, focusRequest.z)
    zoomTo100()
    clearFocusRequest()
  }, [focusRequest, containerSize, centerOnTile, zoomTo100, clearFocusRequest])

  // Covered by another view (Quests, Game Database): the last picture is kept as it is, so edits made meanwhile cost no rendering and the grid
  // catches up in one render when it is shown again.
  const view = open ? (
    <>
    {/* Inline view, not a modal Dialog — replaces the main editor Group in
        AppShell's layout slot (issue #195 follow-up: the dialog blocked the
        rest of the editor and needed manual resizing to match the window;
        rendering here instead keeps the toolbar reachable and needs no
        resize chrome of its own). AppShell keeps this component mounted while a
        map is loaded and passes `open` false while another view covers it, so
        the `open`-gated effects/guards throughout this file stand down. */}
    <div className="h-full flex flex-col overflow-hidden rounded-lg bg-[var(--column-center)] dark:bg-background">
        {pendingPick && (
          <div className="flex items-center justify-between gap-2 px-4 py-1.5 bg-primary/10 border-b border-primary/30 shrink-0 text-xs">
            <span>
              {pendingPick.kind === 'node' ? (
                pendingPick.currentValue ? (
                  <Trans i18nKey="mapGrid.mapGridDialog.pickNodeChange" values={{ label: pendingPick.label, node: pendingPick.currentValue }} components={{ s: <strong /> }} />
                ) : (
                  <Trans i18nKey="mapGrid.mapGridDialog.pickNodeSet" values={{ label: pendingPick.label }} components={{ s: <strong /> }} />
                )
              ) : (
                <Trans i18nKey="mapGrid.mapGridDialog.pickObject" values={{ label: pendingPick.label }} components={{ s: <strong /> }} />
              )}
              {pickHint && <span className="text-destructive ml-2">{pickHint}</span>}
            </span>
            <Button variant="ghost" size="sm" className="h-6 shrink-0 text-xs" onClick={cancelPick}>
              {t('shared.cancel')}
            </Button>
          </div>
        )}
        {pendingPick?.kind === 'node' && nodeConfirm !== null && (
          <Dialog open onOpenChange={(o) => { if (!o) setNodeConfirm(null) }}>
            <DialogContent className="max-w-xs">
              <DialogHeader>
                <DialogTitle>{t('mapGrid.mapGridDialog.changeNode')}</DialogTitle>
              </DialogHeader>
              <p className="text-sm text-muted-foreground">
                <Trans i18nKey="mapGrid.mapGridDialog.nodeConfirm" values={{ label: pendingPick.label, node: nodeConfirm, was: pendingPick.currentValue }} components={{ s: <strong /> }} />
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={cancelPick}>{t('shared.cancel')}</Button>
                <Button onClick={() => resolvePick(String(nodeConfirm))}>{t('mapGrid.mapGridDialog.change')}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
        <div className="relative flex flex-col gap-2 px-4 pt-2.5 pb-2 pr-10 border-b border-border shrink-0">
          <Button
            variant="ghost"
            size="icon"
            className="absolute right-2 top-2 h-7 w-7"
            title={t('mapGrid.mapGridDialog.closeMapGrid')}
            onClick={() => onOpenChange(false)}
          >
            <X className="h-4 w-4" />
          </Button>
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold shrink-0">
              {sizeX > 0 && sizeZ > 0 ? t('mapGrid.mapGridDialog.titleSized', { x: sizeX, z: sizeZ }) : t('mapGrid.mapGridDialog.titlePlain')}
            </span>
            {/* Browse/Paint mode toggle (issue #193 Phase 1) — labeled, not
                icon-only (mode-switching UX research: redundant text avoids
                "mode error" confusion an icon-only toggle risks). Hidden
                entirely when the map can't be edited — Paint mode has
                nothing to switch to without write access, and Browse's
                filter pills stay the only/default row exactly as before. */}
            {canEditEntities && (
              <div className="flex items-center rounded p-0.5 shrink-0" data-nodrag>
                <ModeToggleButton
                  icon={<Search />}
                  label={t('common.entityCombobox.browse')}
                  active={gridMode === 'browse'}
                  activeClass="bg-secondary text-secondary-foreground shadow-sm"
                  onClick={() => {
                    // Deactivate every armed tool on the way out — a
                    // click in Browse mode must always mean "select this
                    // tile," never "paint/fill/place here." Real bug fix:
                    // switching modes previously only swapped which row
                    // rendered, leaving e.g. paintBiome still non-null, so
                    // a click after switching back to Browse could still
                    // trigger a full paint/flood-fill action. Uses the raw
                    // setters (not the stopX() wrappers, several of which
                    // are declared later in the component body than this
                    // callback) and deliberately does NOT clear any staged
                    // Map (paintStaged etc.) — only what's "live-armed,"
                    // so in-progress unsaved work survives a peek at
                    // Browse and back.
                    setPaintBiome(null)
                    setLevelBrush(null)
                    setWaterBrush(null)
                    setRoadBrush(null)
                    setRampActive(false)
                    setInteractableActive(false)
                    setSquadActive(false)
                    setResourceActive(false)
                    setRiverActive(false)
                    setObstacleBrushActive(false)
                    setTreesActive(false)
                    setEraserActive(false)
                    setPlacingSid(null)
                    setPlacingCreatureId(null)
                    setPlacingZoneSid(null)
                    setObjectBrowserOpen(false)
                    setSpawnerSelectorOpen(false)
                    setGridMode('browse')
                  }}
                />
                <ModeToggleButton
                  icon={<Paintbrush />}
                  label={t('mapGrid.mapGridDialog.paint')}
                  active={gridMode === 'paint'}
                  activeClass="bg-amber-500 text-white shadow-sm"
                  data-tour="paint-mode"
                  onClick={() => setGridMode('paint')}
                />
              </div>
            )}
            <div className="flex-1" />
            <div className="relative w-64 shrink-0" data-nodrag>
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-[15px] w-[15px] text-muted-foreground pointer-events-none" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('mapGrid.mapGridDialog.searchSidEntitySIDName')}
                className="h-9 pl-8 pr-8 text-xs"
              />
              {searchQuery && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-0 top-1/2 -translate-y-1/2 h-9 w-9"
                  title={t('mapGrid.mapGridDialog.clearSearch')}
                  type="button"
                  // Clears on press, not on release: after selecting an object on the grid the release was lost.
                  onPointerDown={(e) => { e.preventDefault(); setSearchQuery(''); searchInputRef.current?.focus() }}
                  onClick={() => { setSearchQuery(''); searchInputRef.current?.focus() }}
                >
                  <X className="h-3 w-3" />
                </Button>
              )}
              {searchQuery.trim() && (
                <span className="absolute right-1 top-full mt-2 text-[10px] leading-none text-muted-foreground pointer-events-none">
                  {t('mapGrid.mapGridDialog.objectsFound', { size: searchMatchedNodes.size })}
                </span>
              )}
            </div>
            <MapGameSettingsDialog />
            <EncounterScalerDialog
              open={scalerOpen}
              onOpenChange={setScalerOpen}
              encounters={scalerEncounters.list}
              fromSelection={scalerEncounters.fromSelection}
              ranges={settings.squadDifficultyRanges}
              onScale={scaleEncounters}
            />
            <ToolButton
              active={spawnerSelectorOpen}
              icon={<Users />}
              label={t('mapGrid.mapGridDialog.playerSpawners')}
              data-nodrag
              onClick={() => { setObjectBrowserOpen(false); setSpawnerSelectorOpen((prev) => !prev) }}
            />
            <div className="flex items-center gap-1 shrink-0" data-nodrag>
              <span className="text-xs text-muted-foreground tabular-nums w-10 text-right shrink-0">
                {Math.round(transform.scale * 100)}%
              </span>
              <ToolButton icon={<ZoomOut />} label={t('mapGrid.mapGridDialog.zoomOut')}
                onClick={() => zoomAt(containerSize.width / 2, containerSize.height / 2, 0.8)} />
              <ToolButton icon={<ZoomIn />} label={t('mapGrid.mapGridDialog.zoomIn')}
                onClick={() => zoomAt(containerSize.width / 2, containerSize.height / 2, 1.25)} />
              <ToolButton icon={<Percent />} label={t('mapGrid.mapGridDialog.zoomTo100')}
                onClick={zoomTo100} />
              <ToolButton icon={<Maximize2 />} label={t('mapGrid.mapGridDialog.fitToWindow')}
                onClick={fitToViewport} />
              <ToolButton
                active={settings.showMinimap}
                hotkeyId="gridMinimap"
                icon={<MapsSearch />}
                label={t('mapGrid.minimap.title')}
                onClick={() => updateSettings({ ...settings, showMinimap: !settings.showMinimap })}
              />
              <ToolButton
                active={settings.showBlockedTiles}
                hotkeyId="toolBlocked"
                icon={(
                  <span className="relative inline-flex">
                    <Ban />
                    {blockedFiltered && settings.showBlockedTiles && <span className="absolute -right-1.5 -top-1.5 h-1.5 w-1.5 rounded-full bg-amber-500" />}
                  </span>
                )}
                label={blockedFiltered && settings.showBlockedTiles ? t('mapGrid.mapGridDialog.blockedOverlayFiltered') : t('mapGrid.mapGridDialog.toggleBlockedTileOverlay')}
                onClick={() => updateSettings({ ...settings, showBlockedTiles: !settings.showBlockedTiles })}
              />
              <ToolButton
                active={settings.showPlayerAreas}
                icon={<LandPlot />}
                label={t('mapGrid.mapGridSettingsDialog.playerAreasFill')}
                onClick={() => updateSettings({ ...settings, showPlayerAreas: !settings.showPlayerAreas })}
              />
              <ToolButton
                active={reachSettings.enabled}
                icon={<Footprints />}
                hotkeyId="toolReach"
                label={t('mapGrid.reach.title')}
                title={t('mapGrid.reach.buttonTitle')}
                onClick={() => updateReach({ enabled: !reachSettings.enabled })}
              />
              <ToolButton
                active={favoritesOpen}
                icon={<BookBookmark />}
                hotkeyId="toolFavorites"
                label={t('mapGrid.favorites.title')}
                title={t('mapGrid.favorites.buttonTitle')}
                onClick={() => setFavoritesOpen((v) => !v)}
              />
              <div className="w-px h-4 bg-border mx-1" />
              <MapGridSettingsDialog
                settings={settings}
                onChange={updateSettings}
                hasBackgroundImage={!!backgroundImageUrl}
                onLoadBackgroundImage={() => { void handleLoadBackgroundImage() }}
                onRemoveBackgroundImage={handleRemoveBackgroundImage}
              />
            </div>
          </div>

          {gridMode === 'paint' && canEditEntities ? (
            /* Paint-mode tool row (issue #193 Phase 1) — relocated Objects +
               Terrain tools from the old row-1 icon cluster, now labeled
               (not icon-only) and set against an amber-tinted row background
               — redundant signaling alongside the header toggle's own color
               change, so Paint mode is never identifiable by icon shape
               alone (mode-switching UX research: minimizes "mode error"
               risk). Behavior is unchanged from before this phase — same
               state, same handlers, same stage-then-Save convention. */

            //bg-amber-500/10 border-y border-amber-500/20
            <div className={cn(`flex gap-2 -mx-4 px-4 ${TOOLBAR_ROW_H} shrink-0 ${copyMode === 'off' ? 'items-center' : 'items-start pt-2'}`, copyMode !== 'off' && 'border-y border-primary/30 bg-primary/10')} data-nodrag>
              {/* <span className="text-xs font-medium text-amber-700 dark:text-amber-500 shrink-0">Tools:</span> */}

              {copyMode === 'off' && (<>
              {paintBiome !== null ? (
                <ToolButton
                  active
                  icon={<Paintbrush className="h-3.5 w-3.5" />}
                  hotkeyId="toolTerrain" label={t('mapGrid.mapGridDialog.terrain')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopPainting}
                />
              ) : (
                <ToolButton
                  icon={<Paintbrush className="h-3.5 w-3.5" />}
                  hotkeyId="toolTerrain" label={t('mapGrid.mapGridDialog.terrain')}
                  title={t('mapGrid.mapGridDialog.paintTerrain')}
                  onClick={() => { stopAllTools(); setPaintBiome(1) }}
                />
              )}
              

              {placingSid && !isSingleTileSid(placingSid) ? (
                <ToolButton active icon={<Box className="h-3.5 w-3.5" />} label={t('mapGrid.mapGridDialog.placingDragToPaint')} title={t('mapGrid.mapGridDialog.clickToPlaceOneDrag')} onClick={stopPlacingOrClearStaged} />
              ) : (
                <ToolButton
                  icon={<Box className="h-3.5 w-3.5" />}
                  hotkeyId="toolObjects" label={t('shared.objects')}
                  title={t('mapGrid.mapGridDialog.placeANewObject')}
                  onClick={() => { stopAllTools(); setObjectBrowserOpen(true) }}
                />
              )}
              {/* City/Hero spawner tool — own icon next to Objects. Armed, it shows a
                  City/Hero toggle; placement reuses the placingSid flow (single tile). */}
              {spawnerPlacing ? (
                <ToolButton
                  active
                  icon={spawnerKind === 'city' ? <Castle className="h-3.5 w-3.5" /> : <Crown className="h-3.5 w-3.5" />}
                  hotkeyId="toolSpawner" label={t('shared.spawner')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopPlacingOrClearStaged}
                />
              ) : (
                <ToolButton
                  icon={<Castle className="h-3.5 w-3.5" />}
                  hotkeyId="toolSpawner" label={t('shared.spawner')}
                  title={t('mapGrid.mapGridDialog.placeACityOrHero')}
                  onClick={() => { stopAllTools(); setPlacingSid(spawnerKind === 'city' ? 'city-spawner' : 'hero-spawner') }}
                />
              )}
              {/* Hero — a free-standing random hero that belongs to a player
                  which already exists (unlike the hero spawner, it adds no
                  player). One per click: no brush, rectangle or bucket. */}
              {placingSid === 'random-hero' ? (
                <div className="flex items-center gap-1">
                  <ToolButton active icon={<UserRound className="h-3.5 w-3.5" />} label={t('common.statsDialog.hero')} title={t('mapGrid.mapGridDialog.clickATileToPlace3')} onClick={stopPlacingOrClearStaged} />
                </div>
              ) : (
                <ToolButton
                  icon={<UserRound className="h-3.5 w-3.5" />}
                  hotkeyId="toolHero" label={t('common.statsDialog.hero')}
                  title={t('mapGrid.mapGridDialog.placeAHeroThatBelongs')}
                  onClick={() => { stopAllTools(); setPlacingSid('random-hero') }}
                />
              )}
              
              {/* Landmark — places one randomly-picked interactable per
                  tile (mines, shrines, camps, monuments, ...), always
                  exactly one tile per position like Road. Biome-mix/high-
                  contrast settings live in the same gear popover as
                  Obstacles/Trees — see interactable-pool.ts's own doc
                  comment for why city/barracks structures are excluded and
                  most interactables have no biome association at all. */}
              {interactableActive ? (
                <ToolButton
                  active
                  icon={<Landmark className="h-3.5 w-3.5" />}
                  hotkeyId="toolLandmark" label={t('mapGrid.mapGridDialog.landmark')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopInteractablePainting}
                />
              ) : (
                <ToolButton
                  icon={<Landmark className="h-3.5 w-3.5" />}
                  hotkeyId="toolLandmark" label={t('mapGrid.mapGridDialog.landmark')}
                  title={t('mapGrid.mapGridDialog.landmarkDragToPlaceRandom')}
                  onClick={() => { stopAllTools(); setInteractableActive(true) }}
                />
              )}
              
              {/* Encounter (issue #203) — places a random-squad guard
                  encounter, always exactly one tile per position like
                  Landmark/Road. Difficulty/biome-mix/place-resource-above
                  settings live in the same gear popover as Obstacles/Trees/
                  Landmark — see squad-pool.ts's own doc comment for why the
                  biome-mix slider drives propRandomSquads.fraction here. */}
              {squadActive ? (
                <ToolButton
                  active
                  icon={<Swords className="h-3.5 w-3.5" />}
                  hotkeyId="toolEncounter" label={t('mapGrid.mapGridDialog.encounter')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopSquadPainting}
                />
              ) : (
                <ToolButton
                  icon={<Swords className="h-3.5 w-3.5" />}
                  hotkeyId="toolEncounter" label={t('mapGrid.mapGridDialog.encounter')}
                  title={t('mapGrid.mapGridDialog.encounterDragToPlaceRandom')}
                  onClick={() => { stopAllTools(); setSquadActive(true) }}
                />
              )}
              {resourceActive ? (
                <ToolButton
                  active
                  icon={<Gem className="h-3.5 w-3.5" />}
                  hotkeyId="toolResource" label={t('mapGrid.mapGridDialog.resource')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopResourcePainting}
                />
              ) : (
                <ToolButton icon={<Gem className="h-3.5 w-3.5" />} hotkeyId="toolResource" label={t('mapGrid.mapGridDialog.resource')} title={t('mapGrid.mapGridDialog.resourceDragToScatterResource')}
                            onClick={() => { stopAllTools(); setResourceActive(true) }} />
              )}
           
              
              {/* Level brush (issue #193 Phase 2) — same freehand-stroke
                  staging as Terrain, targeting levelsMap instead of
                  tilesMap. Deliberately no ramp/climbsMap authoring — see
                  paintLevelTiles' doc comment in map-write.ts. */}
              {levelBrush !== null ? (
                <ToolButton
                  active
                  icon={<Layers className="h-3.5 w-3.5" />}
                  hotkeyId="toolLevel" label={t('mapGrid.mapGridDialog.level')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopLevelPainting}
                />
              ) : (
                <ToolButton
                  icon={<Layers className="h-3.5 w-3.5" />}
                  hotkeyId="toolLevel" label={t('mapGrid.mapGridDialog.level')}
                  title={t('mapGrid.mapGridDialog.paintElevationLevel')}
                  onClick={() => { stopAllTools(); setLevelBrush(0) }}
                />
              )}
              
              {/* Ramp — toggles climbsMap, restricted to tiles that already
                  border a strictly higher neighbor (isValidRampNode) — a
                  ramp tile has no meaning anywhere else, confirmed by real
                  sample map data (zero exceptions). Direction (up/down/
                  left/right) is never chosen here — it's derived
                  automatically from which neighbor is higher, via the same
                  buildRampDirectionMap the existing arrow rendering
                  already uses, now fed this tool's live-staged data too. */}
              {rampActive ? (
                <div className="flex items-center gap-1">
                  <ToolButton active icon={<TrendingUpDown className="h-3.5 w-3.5" />} label={t('mapGrid.mapGridDialog.ramp')} />
                  <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={stopRampPainting} title={t('mapGrid.mapGridDialog.stopEsc')}>
                    <Cancel className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <ToolButton
                  icon={<TrendingUpDown className="h-3.5 w-3.5" />}
                  hotkeyId="toolRamp" label={t('mapGrid.mapGridDialog.ramp')}
                  title={t('mapGrid.mapGridDialog.rampDragOntoTheLower')}
                  onClick={() => { stopAllTools(); setRampActive(true) }}
                />
              )}
              
              {/* Water flood-fill (issue #193 Phase 2) — click-to-fill, not
                  a freehand stroke — see applyWaterFill's doc comment. Each
                  click applies immediately (issue #195 follow-up), so
                  there's nothing to Cancel — just Stop to exit the tool. */}
              {waterBrush !== null ? (
                <ToolButton
                  active
                  icon={<Droplets className="h-3.5 w-3.5" />}
                  hotkeyId="toolWater" label={t('common.generateRandomMapDialog.water')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopWaterPainting}
                />
              ) : (
                <ToolButton
                  icon={<Droplets className="h-3.5 w-3.5" />}
                  hotkeyId="toolWater" label={t('common.generateRandomMapDialog.water')}
                  title={t('mapGrid.mapGridDialog.floodFillWaterClickA')}
                  onClick={() => { stopAllTools(); setWaterBrush(1) }}
                />
              )}
              
              {/* River — a single-mode tool, ordered-drag path tracing (see
                  riverActive's own doc comment). Can freely cross an existing
                  road tile (or vice versa) — no special handling needed,
                  same as the road/river crossing case confirmed against
                  real map data. */}
              {riverActive ? (
                <div className="flex items-center gap-1">
                  <ToolButton active icon={<Waves className="h-3.5 w-3.5" />} label={t('mapGrid.mapGridDialog.river')} />
                  <Button variant="ghost" size="sm" className="h-6 text-xs" onClick={stopRiverPainting} title={t('mapGrid.mapGridDialog.stopEsc')}>
                    <Cancel className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <ToolButton
                  icon={<Waves className="h-3.5 w-3.5" />}
                  hotkeyId="toolRiver" label={t('mapGrid.mapGridDialog.river')}
                  title={t('mapGrid.mapGridDialog.drawARiverDragTo')}
                  onClick={() => { stopAllTools(); setRiverActive(true) }}
                />
              )}
              
              {/* Road brush — same freehand-stroke staging as Level, targeting
                  roadsMap instead of levelsMap. Can freely paint over an
                  existing river node (or vice versa) — a straight road/river
                  crossing needs no special handling, confirmed against real
                  map data (see paintRoadTiles's doc comment). */}
              {roadBrush !== null ? (
                <ToolButton
                  active
                  icon={<Milestone className="h-3.5 w-3.5" />}
                  hotkeyId="toolRoad" label={t('mapGrid.mapGridDialog.road')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopRoadPainting}
                />
              ) : (
                <ToolButton
                  icon={<Milestone className="h-3.5 w-3.5" />}
                  hotkeyId="toolRoad" label={t('mapGrid.mapGridDialog.road')}
                  title={t('mapGrid.mapGridDialog.paintARoadDirtOr')}
                  onClick={() => { stopAllTools(); setRoadBrush(1) }}
                />
              )}
              {fuzzyObstaclePools && (
                <>
                  
                  {/* Fuzzy obstacle brush (issue #193 Phase 5) — drag (or
                      Rectangle-mode select); every enclosed tile samples a
                      biome-appropriate obstacle/clutter/nothing on release,
                      weighted by distance from the stroke's center, and
                      applies immediately via the same 'paintObjects' edit
                      Objects itself uses (issue #195 follow-up — no staging,
                      nothing to Cancel mid-drag, only Stop to exit the tool). */}
                  {obstacleBrushActive ? (
                    <ToolButton
                      active
                      icon={<Mountain className="h-3.5 w-3.5" />}
                      hotkeyId="toolObstacles" label={t('common.templateDetailsDialog.obstacles')}
                      title={t('mapGrid.mapGridDialog.stopEsc')}
                      onClick={stopObstaclePainting}
                    />
                  ) : (
                    <ToolButton
                      icon={<Mountain className="h-3.5 w-3.5" />}
                      hotkeyId="toolObstacles" label={t('common.templateDetailsDialog.obstacles')}
                      title={t('mapGrid.mapGridDialog.fuzzyObstacleBrushDragTo')}
                      onClick={() => {
                        stopAllTools()
                        setObstacleBrushActive(true)
                      }}
                    />
                  )}
                </>
              )}
              {treePools && (
                <>
                  
                  {/* Trees brush — a dedicated copy of Obstacles above,
                      restricted to tree_/pinetree_ catalog entries only
                      (buildTreePools, fuzzy-obstacle.ts). Same drag/
                      sampling/apply-immediately behavior. */}
                  <ToolButton
                    active={treesActive && treeKind === 'trees'}
                    icon={<Trees className="h-3.5 w-3.5" />}
                    hotkeyId="toolTrees" label={t('mapGrid.mapGridDialog.trees')}
                    title={treesActive && treeKind === 'trees' ? t('mapGrid.mapGridDialog.stopEsc') : t('mapGrid.mapGridDialog.treeBrushDragToScatter')}
                    onClick={() => {
                      if (treesActive && treeKind === 'trees') { stopTreePainting(); return }
                      stopAllTools()
                      setTreeKind('trees')
                      setTreesActive(true)
                    }}
                  />
                  {walkablePools && (
                    <ToolButton
                      active={treesActive && treeKind === 'flowers'}
                      icon={<Flower2 className="h-3.5 w-3.5" />}
                      hotkeyId="toolWalkables" label={t('mapGrid.mapGridDialog.walkables')}
                      title={treesActive && treeKind === 'flowers' ? t('mapGrid.mapGridDialog.stopEsc') : t('mapGrid.mapGridDialog.walkablesBrushDragToScatter')}
                      onClick={() => {
                        if (treesActive && treeKind === 'flowers') { stopTreePainting(); return }
                        stopAllTools()
                        setTreeKind('flowers')
                        setTreesActive(true)
                      }}
                    />
                  )}
                  <ToolButton
                    active={treesActive && treeKind === 'vfx'}
                    icon={<Stars className="h-3.5 w-3.5" />}
                    label={t('mapGrid.mapGridDialog.vfx')}
                    title={treesActive && treeKind === 'vfx' ? t('mapGrid.mapGridDialog.stopEsc') : t('mapGrid.mapGridDialog.vfxBrushDragToPaint')}
                    onClick={() => {
                      if (treesActive && treeKind === 'vfx') { stopTreePainting(); return }
                      stopAllTools()
                      setTreeKind('vfx')
                      setTreesActive(true)
                    }}
                  />
                </>
              )}
              {catalog && catalog.zoneTemplates.length > 0 && (
                <>
                  
                  {/* Zones (issue #193 Phase 3) — thin wrapper on the
                      already-fully-built addMarker write path. */}
                  {placingZoneSid ? (
                    <div className="flex items-center gap-1">
                      <ToolButton active icon={<SquareDashed className="h-3.5 w-3.5" />} label={t('mapGrid.mapGridDialog.zones')} title={t('mapGrid.mapGridDialog.clickATileToPlace')} onClick={stopPlacingZone} />
                      <span className="text-xs text-muted-foreground">{placingZoneSid}</span>
                    </div>
                  ) : (
                    <Popover>
                      <PopoverTrigger asChild>
                        <ToolButton icon={<SquareDashed className="h-3.5 w-3.5" />} label={t('mapGrid.mapGridDialog.zones')} title={t('mapGrid.mapGridDialog.placeAZoneMarker')} onClick={() => {}} />
                      </PopoverTrigger>
                      <PopoverContent align="start" className="w-48 p-1 max-h-64 overflow-y-auto" data-nodrag>
                        {catalog.zoneTemplates.map((z) => (
                          <button
                            key={z.id}
                            className="flex items-center justify-between gap-2 w-full px-2 py-1 text-xs rounded hover:bg-accent"
                            onClick={() => {
                              stopAllTools()
                              setPlacingZoneSid(z.id)
                            }}
                          >
                            <span>{z.id}</span>
                            <span className="text-muted-foreground">{z.sizeX}×{z.sizeZ}</span>
                          </button>
                        ))}
                      </PopoverContent>
                    </Popover>
                  )}
                </>
              )}
              
              {paintZone !== null ? (
                <ToolButton
                  active
                  icon={<LandPlot className="h-3.5 w-3.5" />}
                  hotkeyId="toolPlayerAreas" label={t('mapGrid.mapGridDialog.playerAreas')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopZonePainting}
                />
              ) : (
                <ToolButton icon={<LandPlot className="h-3.5 w-3.5" />} hotkeyId="toolPlayerAreas" label={t('mapGrid.mapGridDialog.playerAreas')} title={t('mapGrid.mapGridDialog.playerAreasPaintColorCoded')}
                            onClick={() => { stopAllTools(); setPaintZone((existingZoneIds[existingZoneIds.length - 1] ?? 0) + 1) }} />
              )}
              
              {/* Eraser (issue #195 follow-up) — deletes non-terrain
                  content (objects/units/zones) under the brush; drag
                  (brush-size, via eraserDragRef) or Rectangle-mode select,
                  same as Obstacles above. Applies immediately on release —
                  see commitEraserStroke's own doc comment. */}
              {eraserActive ? (
                <ToolButton
                  active
                  icon={<Eraser className="h-3.5 w-3.5" />}
                  hotkeyId="toolEraser" label={t('mapGrid.mapGridDialog.eraser')}
                  title={t('mapGrid.mapGridDialog.stopEsc')}
                  onClick={stopEraser}
                />
              ) : (
                <ToolButton
                  icon={<Eraser className="h-3.5 w-3.5" />}
                  hotkeyId="toolEraser" label={t('mapGrid.mapGridDialog.eraser')}
                  title={t('mapGrid.mapGridDialog.eraserDragToDeleteObjects')}
                  onClick={() => {
                    stopAllTools()
                    setEraserActive(true)
                  }}
                />
              )}
              {/* Beautify tool: brush, rectangle or bucket pick the tiles, and the generator's cosmetic rules run on them (rmg/beautify-area.ts). */}
              {catalog && canEditEntities && (
                <ToolButton
                  active={beautifyActive}
                  icon={<Clean className="h-3.5 w-3.5" />}
                  label={t('mapGrid.mapGridDialog.copy.beautify')}
                  title={beautifyActive ? t('mapGrid.mapGridDialog.stopEsc') : t('mapGrid.mapGridDialog.copy.beautifyToolTitle')}
                  onClick={() => {
                    if (beautifyActive) { stopBeautifyTool(); return }
                    stopAllTools()
                    setBeautifyActive(true)
                  }}
                />
              )}
              
              </>)}

              {/* Select / copy / paste of objects (map-grid/clipboard.ts). Select: click, Ctrl+click or drag a rectangle; Ctrl+C copies, then the
                  copied area follows the cursor until Esc; click stamps it (one undo step). M flips it, R turns decoration groups. */}
              {/* Select: its actions are the icons that follow it in this row (SelectionToolRow) while it is on. */}
              {copyMode !== 'off' ? (
                // While the tool is on the Select button becomes a labelled chip that also leaves the tool, so the mode is named and so is the way out.
                // 42px: tuned by hand so the count lines up with the bottom of the Rectangle/Lasso toggle; the Shape group's height (SelectionToolRow Group) is what it follows next to it (SelectionToolRow Group), so the count lines up with the bottom of the Rectangle/Lasso toggle.
                <div className="mt-2 flex h-[42px] shrink-0 flex-col items-start justify-between self-start">
                  <button
                    type="button"
                    onClick={stopCopyMode}
                    title={`${t('mapGrid.mapGridDialog.copy.select')} (Esc)`}
                    className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-primary pl-2.5 pr-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <RectSelect className="h-3.5 w-3.5" />
                    {t('mapGrid.mapGridDialog.copy.select')}
                    {/* Fixed width (5 digits fit) so the chip does not change size as the selection grows; empty while nothing is selected. */}
                    <span className={`w-11 rounded-full px-1.5 text-center text-[10px] leading-4 tabular-nums ${selectedKeys.size > 0 ? 'bg-primary-foreground/25' : ''}`}>{selectedKeys.size > 0 ? selectedKeys.size : ''}</span>
                    <X className="h-3.5 w-3.5 opacity-80" />
                  </button>
                  <span className="pl-1 text-[9px] leading-none text-muted-foreground" title={t('mapGrid.mapGridDialog.copy.summaryTitle')}>
                    {t('mapGrid.mapGridDialog.copy.summaryTiles')} <span className="font-semibold tabular-nums text-foreground">{areaCount}</span>
                  </span>
                </div>
              ) : (
              <ToolButton
                active={false}
                icon={
                  <span className="relative inline-flex">
                    <RectSelect className={`h-3.5 w-3.5 ${areaCount > 0 ? 'text-primary' : ''}`} />
                    {areaCount > 0 && <span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden />}
                    {selectedKeys.size > 0 && (
                      <span className="absolute -right-3 -top-2 min-w-4 rounded-full bg-primary px-1 text-center text-[9px] font-bold leading-4 text-primary-foreground">{selectedKeys.size}</span>
                    )}
                  </span>
                }
                hotkeyId="toolSelect" label={t('mapGrid.mapGridDialog.copy.select')}
                title={t('mapGrid.mapGridDialog.copy.selectTitle')}
                onClick={() => {
                  stopAllTools()
                  setCopyNote(null)
                  setCopyMode('select')
                }}
                />
              )}

              {copyMode !== 'off' && (
                <SelectionToolRow
                  mode={copyMode}
                  selectedCount={selectedKeys.size}
                  canEdit={canEditEntities}
                  hasClipboard={!!clipboard}
                  clipboard={clipboard}
                  pasteName={pasteName}
                  onCancelPaste={() => { setCopyMode('select'); setPasteAnchor(null) }}
                  deleteConfirming={batchDeleteConfirming}
                  shape={selectShape}
                  onShape={setSelectShape}
                  areaCount={areaCount}
                  fuzzyEdge={fuzzyEdge}
                  fuzzyEdgeWidth={fuzzyEdgeWidth}
                  onFuzzyEdge={setFuzzyEdge}
                  onDeselectArea={deselectArea}
                  onInvertArea={invertArea}
                  repeatAction={repeatAction}
                  onFillArea={catalog ? () => { runAction('fill') } : null}
                  onBeautify={catalog ? () => { runAction('beautify') } : null}
                  beautifying={beautifying}
                  smoothGround={smoothGround}
                  copyLayers={copyLayers}
                  onCopyLayers={setCopyLayers}
                  onSmoothGround={setSmoothGround}
                  filling={filling}
                  prefabs={
                    <PrefabLibraryPopover
                      label={t('mapGrid.mapGridDialog.library.title')}
                      clipboard={clipboard}
                      hasSelection={selectedKeys.size > 0 || areaCount > 0}
                      knowsSid={(sid, type) => type === 2 || !!findMapObject(catalog, sid)}
                      onUse={(clip, note, name) => { stopAllTools(); setClipboard(clip); setPasteName(name); setPasteAnchor(null); setCopyNote(note); setCopyMode('paste') }}
                    />
                  }
                  onCopy={() => { runAction('copy') }}
                  onPaste={() => setCopyMode('paste')}
                  onFlip={flipClipboard}
                  onTurn={copyMode === 'paste' ? turnClipboard : () => { runAction('turn') }}
                  onClearSelection={() => setSelectedKeys(new Set())}
                  onDeleteConfirm={deleteSelection}
                  onDeleteCancel={() => setBatchDeleteConfirming(false)}
                  note={copyNote}
                  onDismissNote={() => setCopyNote(null)}
                />
              )}

              {copyMode === 'off' && (<>
              {canEditEntities && scalerEncounters.list.length > 0 && (
                <ToolButton
                  icon={<Percent className="h-3.5 w-3.5" />}
                  label={t('mapGrid.encounterScaler.button')}
                  title={t('mapGrid.encounterScaler.buttonTitle')}
                  onClick={() => setScalerOpen(true)}
                />
              )}

              </>)}
              {/* issue #195 follow-up: every tool here now applies straight
                  to the in-memory .map document — there's no more per-tool
                  or per-dialog "Save to .map" button anywhere in this view.
                  Persisting to disk is exclusively a top-level action (File
                  Menu Save/Ctrl+S/Save As), which also covers the scenario
                  JSON in the same action — see AppShell's dirty-state
                  handling. Cancel/Stop next to each individual tool above
                  still discards just that one tool's own in-progress
                  (not-yet-committed) drag stroke. */}
            </div>
          ) : (
          <div className={`flex items-center gap-1 flex-wrap ${TOOLBAR_ROW_H}`} data-nodrag>
            {GRID_GROUP_ORDER.map((g) => (
              <div key={g} className="flex items-stretch">
                <button
                  onClick={() => toggleGroup(g)}
                  className={`h-6 px-2 text-xs rounded shrink-0 border transition-colors ${
                    g === 'interactables' || g === 'spawners' || g === 'decorations' ? 'rounded-r-none border-r-0' : ''
                  } ${
                    filter[g]
                      ? 'bg-background text-foreground border-border'
                      : 'bg-transparent text-muted-foreground border-transparent hover:text-foreground'
                  }`}
                  title={t('mapGrid.groups.toggle', { group: t(`mapGrid.groups.${g}`) })}
                >
                  <span
                    className="inline-block w-2 h-2 rounded-full mr-1.5 align-middle"
                    style={{ backgroundColor: GROUP_COLORS[g], opacity: filter[g] ? 1 : 0.35 }}
                  />
                  {t(`mapGrid.groups.${g}`)}
                </button>
                {g === 'interactables' && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        className={`h-6 w-5 flex items-center justify-center rounded-r border transition-colors ${
                          filter[g]
                            ? 'bg-background text-foreground border-border'
                            : 'bg-transparent text-muted-foreground border-transparent hover:text-foreground'
                        }`}
                        title={t('shared.interactablesSubCategories')}
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-56 space-y-2" data-nodrag>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {t('shared.subCategories')}
                      </p>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="interactable-subcat-all"
                          checked={INTERACTABLE_SUBCATEGORY_ORDER.every((c) => interactableSubFilter[c])}
                          onCheckedChange={(v) => setAllInteractableSubcategories(Boolean(v))}
                        />
                        <Label htmlFor="interactable-subcat-all" className="text-xs cursor-pointer font-medium">
                          {t('shared.all')}
                        </Label>
                      </div>
                      <div className="border-t border-border pt-2 space-y-2">
                        {INTERACTABLE_SUBCATEGORY_ORDER.map((c) => (
                          <div key={c} className="flex items-center gap-2">
                            <Checkbox
                              id={`interactable-subcat-${c}`}
                              checked={interactableSubFilter[c]}
                              onCheckedChange={() => toggleInteractableSubcategory(c)}
                            />
                            <Label htmlFor={`interactable-subcat-${c}`} className="text-xs cursor-pointer">
                              {interactableSubcategoryName(c)}
                            </Label>
                          </div>
                        ))}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 text-xs w-full"
                        onClick={() => setAllInteractableSubcategories(true)}
                      >
                        {t('shared.reset')}
                      </Button>
                    </PopoverContent>
                  </Popover>
                )}
                {g === 'spawners' && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        className={`h-6 w-5 flex items-center justify-center rounded-r border transition-colors ${
                          filter[g]
                            ? 'bg-background text-foreground border-border'
                            : 'bg-transparent text-muted-foreground border-transparent hover:text-foreground'
                        }`}
                        title={t('shared.spawnersSubCategories')}
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-56 space-y-2" data-nodrag>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {t('shared.subCategories')}
                      </p>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="spawner-subcat-all"
                          checked={SPAWNER_SUBCATEGORY_ORDER.every((c) => spawnerSubFilter[c])}
                          onCheckedChange={(v) => setAllSpawnerSubcategories(Boolean(v))}
                        />
                        <Label htmlFor="spawner-subcat-all" className="text-xs cursor-pointer font-medium">
                          {t('shared.all')}
                        </Label>
                      </div>
                      <div className="border-t border-border pt-2 space-y-2">
                        {SPAWNER_SUBCATEGORY_ORDER.map((c) => (
                          <div key={c} className="flex items-center gap-2">
                            <Checkbox
                              id={`spawner-subcat-${c}`}
                              checked={spawnerSubFilter[c]}
                              onCheckedChange={() => toggleSpawnerSubcategory(c)}
                            />
                            <Label htmlFor={`spawner-subcat-${c}`} className="text-xs cursor-pointer">
                              {spawnerSubcategoryName(c)}
                            </Label>
                          </div>
                        ))}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 text-xs w-full"
                        onClick={() => setAllSpawnerSubcategories(true)}
                      >
                        {t('shared.reset')}
                      </Button>
                    </PopoverContent>
                  </Popover>
                )}
                {g === 'decorations' && (
                  <Popover>
                    <PopoverTrigger asChild>
                      <button
                        className={`h-6 w-5 flex items-center justify-center rounded-r border transition-colors ${
                          filter[g]
                            ? 'bg-background text-foreground border-border'
                            : 'bg-transparent text-muted-foreground border-transparent hover:text-foreground'
                        }`}
                        title={t('shared.decorationsSubCategories')}
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-56 space-y-2" data-nodrag>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                        {t('shared.subCategories')}
                      </p>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="decoration-subcat-all"
                          checked={DECORATION_SUBCATEGORY_ORDER.every((c) => decorationSubFilter[c])}
                          onCheckedChange={(v) => setAllDecorationSubcategories(Boolean(v))}
                        />
                        <Label htmlFor="decoration-subcat-all" className="text-xs cursor-pointer font-medium">
                          {t('shared.all')}
                        </Label>
                      </div>
                      <div className="border-t border-border pt-2 space-y-2">
                        {DECORATION_SUBCATEGORY_ORDER.map((c) => (
                          <div key={c} className="flex items-center gap-2">
                            <Checkbox
                              id={`decoration-subcat-${c}`}
                              checked={decorationSubFilter[c]}
                              onCheckedChange={() => toggleDecorationSubcategory(c)}
                            />
                            <Label htmlFor={`decoration-subcat-${c}`} className="text-xs cursor-pointer">
                              {decorationSubcategoryName(c)}
                            </Label>
                          </div>
                        ))}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 text-xs w-full"
                        onClick={() => setAllDecorationSubcategories(true)}
                      >
                        {t('shared.reset')}
                      </Button>
                    </PopoverContent>
                  </Popover>
                )}
              </div>
            ))}
            <div className="w-px h-4 bg-border mx-1 self-center" />
            <button
              onClick={toggleEntitySidsOnly}
              className={`h-6 px-2 text-xs rounded shrink-0 border transition-colors ${
                entitySidsOnly
                  ? 'bg-background text-foreground border-border'
                  : 'bg-transparent text-muted-foreground border-transparent hover:text-foreground'
              }`}
              title={t('mapGrid.mapGridDialog.showOnlyItemsWithA')}
            >
              {t('mapGrid.mapGridDialog.entitySIDsOnly')}
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0"
              onClick={resetAllFilters}
              title={t('mapGrid.mapGridDialog.resetAllFiltersEveryPill')}
            >
              <FilterReset className="h-3.5 w-3.5" />
            </Button>
          </div>
          )}
        </div>
        <Group orientation="horizontal" className="flex-1 min-h-0">
        <Panel id="map-grid-viewport" defaultSize="100%" minSize="40%">
        <div className="relative h-full overflow-hidden bg-muted/30">
          {!context && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              {t('mapGrid.mapGridDialog.loadAMapFileTo')}
            </div>
          )}

          {context && (sizeX <= 0 || sizeZ <= 0) && (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              {t('mapGrid.mapGridDialog.thisMapHasNoKnown')}
            </div>
          )}

          {context && sizeX > 0 && sizeZ > 0 && (
            <div
              ref={setViewportEl}
              className={`absolute inset-0 touch-none select-none ${
                isPanning || moveState
                  ? 'cursor-move'
                  : placingSid || placingCreatureId || placingZoneSid || paintBiome !== null || levelBrush !== null || waterBrush !== null || roadBrush !== null || rampActive || interactableActive || squadActive || riverActive || obstacleBrushActive || treesActive || eraserActive || beautifyActive || paintZone !== null
                    ? 'cursor-crosshair'
                    : 'cursor-default'
              }`}
              style={isRotateHover ? { cursor: ROTATE_CURSOR_CSS } : copyMode === 'select' && !isPanning && !moveState ? { cursor: selectMod === 'add' ? SELECT_CURSOR_ADD : selectMod === 'subtract' ? SELECT_CURSOR_SUBTRACT : SELECT_CURSOR } : undefined}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={onPointerLeaveViewport}
              onWheel={onWheel}
              onContextMenu={onContextMenuViewport}
            >
              <div className="absolute left-0 z-[1000]">
                  {settings.showGridNumbers && Array.from(
                      { length: visibleRange.zMax - visibleRange.zMin + 1 },
                      (_, i) => visibleRange.zMin + i,
                  ).map((screenRow) => (
                      <div
                          key={screenRow}
                          className={`absolute left-0 flex items-center justify-end pr-1 pointer-events-none ${TILE_NUMBER_CLASS} ${
                              screenRow === hoveredScreenRow ? 'text-foreground font-semibold' : 'text-muted-foreground'
                          }`}
                          style={{
                              top: transform.y + screenRow * effectiveCellPx,
                              height: effectiveCellPx,
                              width: 24,
                          }}
                      >
                          {sizeZ - 1 - screenRow}
                      </div>
                  ))}
              </div>
              <div className="absolute top-0 z-[1000]">
                {settings.showGridNumbers && Array.from(
                    { length: visibleRange.xMax - visibleRange.xMin + 1 },
                    (_, i) => visibleRange.xMin + i,
                ).map((x) => (
                    <div
                        key={x}
                        className={`absolute top-0 flex items-center justify-center pointer-events-none ${TILE_NUMBER_CLASS} ${
                            x === hoveredX ? 'text-foreground font-semibold' : 'text-muted-foreground'
                        }`}
                        style={{
                            left: transform.x + x * effectiveCellPx,
                            width: effectiveCellPx,
                            height: 16,
                        }}
                    >
                        {x}
                    </div>
                ))}
              </div>
              <div
                className="absolute top-0 left-0"
                style={{
                  width: sizeX * BASE_CELL_PX,
                  height: sizeZ * BASE_CELL_PX,
                  transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
                  transformOrigin: '0 0',
                }}
              >
                {/* Optional background reference image — first child so it
                    sits behind every other layer (stacking here is DOM-order
                    only, no z-index), sized to the full map so it shares the
                    same pan/zoom transform as everything else. */}
                {backgroundImageUrl && settings.backgroundImageVisible && (
                  <img
                    src={backgroundImageUrl}
                    alt=""
                    className="absolute top-0 left-0 pointer-events-none"
                    style={{
                      width: sizeX * BASE_CELL_PX,
                      height: sizeZ * BASE_CELL_PX,
                      opacity: settings.backgroundImageOpacity,
                      objectFit: 'fill',
                    }}
                  />
                )}

                {/* Overview swatch layer — always present, cheap regardless of map size.
                    terrainFillColor() paints a fully opaque rgb(...) (blended toward
                    white, not real alpha) — settings.terrainOpacity never makes this
                    canvas itself see-through. A background image sitting behind it
                    needs actual CSS opacity here to ever be visible; only applied
                    while that feature is active so it can't affect anyone else. */}
                <canvas
                  ref={setTextureCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    opacity: backgroundImageUrl && settings.backgroundImageVisible
                      ? 1 - settings.backgroundImageOpacity
                      : 1,
                  }}
                />
                <canvas
                  ref={setCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    imageRendering: 'pixelated',
                    opacity: backgroundImageUrl && settings.backgroundImageVisible
                      ? 1 - settings.backgroundImageOpacity
                      : 1,
                  }}
                />

                {/* Player Areas zone fill — see zoneCanvasEl's own doc
                    comment above for the layering rationale. */}
                <canvas
                  ref={setZoneCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    imageRendering: 'pixelated',
                  }}
                />

                {/* Road/river line features — sub-tile resolution, see
                    lineFeatureCanvasEl's own doc comment above. Stacked
                    right after the base terrain canvas, before the icon
                    layer, so a placed object's icon still draws on top. */}
                <canvas
                  ref={setLineFeatureCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    imageRendering: 'pixelated',
                  }}
                />

                {/* Cliff pieces — see cliffCanvasEl above. After the road/river canvas, before the icon layer. */}
                <canvas
                  ref={setCliffCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{ width: sizeX * BASE_CELL_PX, height: sizeZ * BASE_CELL_PX }}
                />

                {/* Water surface — see waterCanvasEl above. After the cliff canvas, before the icon layer. */}
                <canvas
                  ref={setWaterCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{ width: sizeX * BASE_CELL_PX, height: sizeZ * BASE_CELL_PX }}
                />

                {/* Interactive icon layer — windowed to the visible range, only
                    above the LOD threshold. Single combined, position-sorted
                    list (see sortedIconEntries above) so plain and multi-tile
                    icons paint in one consistent top-left → bottom-right
                    order, instead of two separate passes where one always
                    fully covered the other regardless of actual position. */}
                {showIcons && sortedIconEntries.map((entry) => {
                  const name = entry.pick.primary.displayName || entry.pick.primary.entitySid || entry.pick.primary.sid
                  const visual = resolveGridCellVisual(entry.pick.primary, catalog, settings.squadDifficultyRanges, settings.iconImagesEnabled)
                  const isSingleCell = entry.width === BASE_CELL_PX && entry.height === BASE_CELL_PX
                  const thisIconSize = isSingleCell
                    ? iconSize
                    : Math.max(4, Math.min(entry.width, entry.height))
                  // A hardcoded cursor-pointer here used to win over the
                  // viewport's own mode-aware cursor (move/crosshair)
                  // whenever the pointer sat directly over an icon, since a
                  // more specific element's CSS cursor always wins during hit
                  // -testing. pointer-events-none while a mode is active lets
                  // the viewport's cursor (and its pointer events — the
                  // onClick below already no-ops in every one of these modes
                  // anyway) show through uninterrupted.
                  const modeActive = !!moveState || !!portalLinkFrom || !!placingSid || !!placingCreatureId || !!placingZoneSid || paintBiome !== null || levelBrush !== null || waterBrush !== null || roadBrush !== null || rampActive || interactableActive || squadActive || riverActive || obstacleBrushActive || treesActive || eraserActive || beautifyActive
                  // Staged-edit visual treatment (issue #195 Phase 1) — a
                  // committed icon that a pending edit will remove (Delete,
                  // or a Paint Objects stamp overwriting a decoration) or
                  // relocate (Move, now shown for real at its destination via
                  // stagedMoveIcon below) fades out.
                  const isMoveSource = moveState?.key === entry.pick.primary.key
                  const isDeleting = deleteConfirmTarget?.key === entry.pick.primary.key || stagedPaintObjectDeletionKeys.has(entry.pick.primary.key)
                  // Only objects[] (type 0) ever carries rotation, and only
                  // when its catalog template actually supports it in-game
                  // (catalogSupportsRotation) — every type-0 instance has a
                  // rotations[] entry regardless, but visually rotating an
                  // interactable/artifact/spawn icon would show a facing
                  // change that has no real in-game effect. Same encoding as
                  // formatRotation()/stepRotation() elsewhere: quadrant 0-3 *
                  // 90deg, +10 offset means mirrored. The icon itself is
                  // never actually rotated in the DOM (most catalog icons
                  // are generic glyphs, not directional art, so spinning
                  // them just looked wrong) — instead a small badge shows
                  // the degree value so the rotation is still visible.
                  const rotation = entry.pick.primary.type === 0 && catalogSupportsRotation(entry.pick.primary.sid)
                    ? entry.pick.primary.rotation
                    : undefined
                  const rotationDegrees = rotation !== undefined ? (rotation % 10) * 90 : 0
                  // The image is drawn flipped for a mirrored object only. A turn of 180° or 270° is not shown on the image: the render has its
                  // shadow baked in, and flipping it would throw the shadow to the opposite side of the light.
                  const fogParticle = settings.fogParticles && (isFogSid(entry.pick.primary.sid) || isSmokeSid(entry.pick.primary.sid))
                  const fireflyParticle = settings.fogParticles && (fireflyGlow(entry.pick.primary.sid) !== undefined || isFireSid(entry.pick.primary.sid))
                  const effectParticle = fogParticle || fireflyParticle
                  const flipImage = entry.pick.primary.type === 0 && (entry.pick.primary.rotation ?? 0) >= 10
                  return (
                    <div
                      key={entry.key}
                      className={`absolute flex items-center justify-center rounded-sm select-none ${
                        modeActive ? 'pointer-events-none' : 'hover:bg-accent/60 cursor-pointer'
                      }`}
                      style={{
                        left: entry.left,
                        top: entry.top,
                        width: entry.width,
                        height: entry.height,
                        boxSizing: 'border-box',
                        opacity: isDeleting || isMoveSource ? 0.35 : 1,
                        outline: isDeleting ? '2px dashed rgba(220, 38, 38, 0.9)' : undefined,
                        outlineOffset: isDeleting ? '-2px' : undefined,
                      }}
                      onClick={(e) => { e.stopPropagation(); if (!moveState && !portalLinkFrom && !placingSid && !placingCreatureId && !placingZoneSid && paintBiome === null && levelBrush === null && waterBrush === null && roadBrush === null && !rampActive && !interactableActive && !squadActive && !riverActive && !obstacleBrushActive && !treesActive && !eraserActive && !beautifyActive) { selectNode(entry.clickNode); setSpawnerSelectorOpen(false) } }}
                    >
                      {!effectParticle && visual.kind === 'icon' && <visual.Icon size={thisIconSize} className={`shrink-0 ${visual.colorClassName ?? ''}`} />}
                      {!effectParticle && visual.kind === 'text' && (
                        <span className="text-[9px] font-semibold leading-none shrink-0">{visual.text}</span>
                      )}
                      {!effectParticle && visual.kind === 'render' && (
                        <RenderedObject
                          render={visual.render}
                          name={name}
                          cell={BASE_CELL_PX}
                          fx={isFxSid(entry.pick.primary.sid, catalog)}
                          mirrored={flipImage}
                          mirrorCentreTiles={(() => {
                            const p = entry.pick.primary
                            if (!flipImage) return 0
                            // Flip about the centre of the block tiles; the anchor (select) tile is pivotX columns in from the left edge.
                            const t = catalog?.mapObjects.find((o) => o.id === p.sid)
                            return t?.nodes?.length ? mirrorSpan(t) / 2 - (t.pivotX ?? 0) : 0
                          })()}
                          // Relative to this box: the anchor tile's corner minus the box corner.
                          shiftX={entry.pick.primary.x * BASE_CELL_PX - entry.left}
                          // A faction city standing in for a city spawner sits one tile too high with the spawner's anchor: one tile lower (user-verified).
                          shiftY={(sizeZ - 1 - entry.pick.primary.z + (entry.pick.primary.sid === 'city-spawner' ? 1 : 0)) * BASE_CELL_PX - entry.top}
                        />
                      )}
                      {!effectParticle && visual.kind === 'catalog' && (
                        <>
                          {/* Effects (fog, light, flies) have no render, only their catalog image: half see-through with a sparkle (as RenderedObject does). */}
                          <CatalogIcon
                            iconId={entry.pick.primary.sid}
                            name={name}
                            size={thisIconSize}
                            style={settings.iconImagesEnabled && isFxSid(entry.pick.primary.sid, catalog) ? FX_IMAGE_STYLE : undefined}
                            src={settings.iconImagesEnabled ? undefined : null}
                          />
                          {settings.iconImagesEnabled && isFxSid(entry.pick.primary.sid, catalog) && (
                            <Sparkles
                              size={Math.max(8, thisIconSize * FX_SPARKLE_SIZE)}
                              className="absolute pointer-events-none text-white"
                              style={FX_SPARKLE_STYLE}
                            />
                          )}
                        </>
                      )}
                      {!effectParticle && visual.kind === 'catalogOverride' && (
                        <>
                          <CatalogIcon
                            iconId={visual.iconId}
                            name={visual.name}
                            size={thisIconSize}
                            style={settings.iconImagesEnabled && isFxSid(entry.pick.primary.sid, catalog) ? FX_IMAGE_STYLE : undefined}
                            src={settings.iconImagesEnabled ? undefined : null}
                          />
                          {settings.iconImagesEnabled && isFxSid(entry.pick.primary.sid, catalog) && (
                            <Sparkles
                              size={Math.max(8, thisIconSize * FX_SPARKLE_SIZE)}
                              className="absolute pointer-events-none text-white"
                              style={FX_SPARKLE_STYLE}
                            />
                          )}
                        </>
                      )}
                      {mapBadgeOwner(entry.pick.primary) !== undefined && (
                        <span
                          className="absolute inset-0 flex items-center justify-center font-black leading-none pointer-events-none"
                          style={{
                            fontSize: Math.min(entry.width, entry.height) * 0.7,
                            color: 'white',
                            textShadow: '0 0 3px black, 0 0 3px black, 1px 1px 1px black',
                          }}
                        >
                          {mapBadgeOwner(entry.pick.primary)}
                        </span>
                      )}
                      {settings.objectCountEnabled && entry.pick.count > 1 && (
                        <span className="absolute bottom-0 right-0 text-[9px] leading-none px-0.5 rounded bg-background/90 border border-border">
                          {entry.pick.count}
                        </span>
                      )}
                      {settings.rotationNumberEnabled && rotationDegrees > 0 && (
                        <span
                          className="absolute top-0 right-0 text-[6px] font-bold leading-none pointer-events-none"
                          style={{ color: '#1bff6e', textShadow: '0 0 2px black, 0 0 2px black' }}
                        >
                          {rotationDegrees}
                        </span>
                      )}
                    </div>
                  )
                })}

                {settings.fogParticles && <FogParticles tiles={fogTiles} smokeTiles={smokeTiles} cached={settings.vfxCache} sizeX={sizeX} sizeZ={sizeZ} cellPx={BASE_CELL_PX} />}

                {/* Staged (unsaved) object icons — Paint Objects additions +
                    the Move destination — real catalog icon, dashed outline
                    to mark "pending" (issue #195 Phase 1). Deliberately a
                    thinner render than sortedIconEntries above (no count/
                    owner badge, no multi-tile bounds): these are transient
                    previews of edits that don't exist as PlacedObject rows
                    yet, not committed data going through the same pipeline. */}
                {[...stagedObjectPaintIcons, ...stagedObstacleIcons, ...stagedTreeIcons, ...stagedInteractableIcons, ...stagedResourceIcons, ...stagedSquadIcons, ...(stagedMoveIcon ? [stagedMoveIcon] : [])].map((icon) => {
                  const visual = resolveGridCellVisual(
                    { key: icon.key, type: 0, id: -1, sid: icon.sid, x: 0, z: 0, node: 0 },
                    catalog,
                    undefined,
                    settings.iconImagesEnabled,
                  )
                  return (
                    <div
                      key={icon.key}
                      className="absolute flex items-center justify-center rounded-sm select-none pointer-events-none"
                      style={{
                        left: icon.left,
                        top: icon.top,
                        width: BASE_CELL_PX,
                        height: BASE_CELL_PX,
                        boxSizing: 'border-box',
                        outline: '2px dashed rgba(34, 197, 94, 0.9)',
                        outlineOffset: '-2px',
                      }}
                    >
                      {visual.kind === 'icon' && <visual.Icon size={iconSize} className="shrink-0" />}
                      {visual.kind === 'text' && <span className="text-[9px] font-semibold leading-none shrink-0">{visual.text}</span>}
                      {visual.kind === 'render' && <RenderedObject render={visual.render} name={icon.sid} cell={BASE_CELL_PX} shiftX={0} shiftY={0} fx={isFxSid(icon.sid, catalog)} />}
                      {(visual.kind === 'catalog' || visual.kind === 'catalogOverride') && (
                        <CatalogIcon
                          iconId={visual.kind === 'catalogOverride' ? visual.iconId : icon.sid}
                          name={visual.kind === 'catalogOverride' ? visual.name : icon.sid}
                          size={iconSize}
                          src={settings.iconImagesEnabled ? undefined : null}
                        />
                      )}
                    </div>
                  )
                })}

                <canvas
                  ref={setStagedSwatchCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    imageRendering: 'pixelated',
                  }}
                />

                {/* Ramp/slope direction arrows — purely visual, non-
                    interactive, so a hero-visible ramp tile is legible at a
                    glance instead of just being an unexplained flat/lighter
                    patch in the elevation tint above. */}
                {visibleRampArrows.map(({ node, x, z, direction }) => {
                  const ArrowIcon = RAMP_DIRECTION_ICONS[direction]
                  return (
                    <div
                      key={`ramp${node}`}
                      className="absolute flex items-center justify-center pointer-events-none text-foreground/70"
                      style={{
                        left: x * BASE_CELL_PX,
                        top: (sizeZ - 1 - z) * BASE_CELL_PX,
                        width: BASE_CELL_PX,
                        height: BASE_CELL_PX,
                      }}
                    >
                      <ArrowIcon size={iconSize * 0.6} strokeWidth={2.5} />
                    </div>
                  )
                })}

                {/* Blocked-tile overlay — a separate canvas stacked AFTER the
                    icon layer above, so the red tint paints on top of every
                    tile including occupied ones, not just bare terrain. */}
                {settings.showPortalLinks && portalLines.length > 0 && <PortalLinks lines={portalLines} sizeX={sizeX} sizeZ={sizeZ} cellPx={BASE_CELL_PX} scale={transform.scale} />}
                {reach && reachSettings.enabled && <ReachOverlay data={reach} settings={reachSettings} sizeX={sizeX} sizeZ={sizeZ} cellPx={BASE_CELL_PX} scale={transform.scale} />}
                {areaMask && (
                  <canvas
                    ref={setAreaCanvasEl}
                    className="absolute top-0 left-0 pointer-events-none"
                    style={{ width: sizeX * BASE_CELL_PX, height: sizeZ * BASE_CELL_PX, imageRendering: 'pixelated' }}
                  />
                )}
                {beautifyDarkMask && (
                  <canvas
                    ref={setBusyCanvasEl}
                    className="absolute top-0 left-0 pointer-events-none"
                    style={{ width: sizeX * BASE_CELL_PX, height: sizeZ * BASE_CELL_PX, filter: `blur(${BASE_CELL_PX * 0.55}px)`, mixBlendMode: 'screen', opacity: 0.7 }}
                  />
                )}
                {areaMask && (
                  <svg className="absolute left-0 top-0 pointer-events-none" width={sizeX * BASE_CELL_PX} height={sizeZ * BASE_CELL_PX} style={{ overflow: 'visible' }}>
                    <path d={areaOutlinePath} fill="none" stroke="#fff" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
                    <path className="oe-marching-ants" d={areaOutlinePath} fill="none" stroke="#000" strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
                <canvas
                  ref={setBlockedCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    imageRendering: 'pixelated',
                  }}
                />

                {/* Terrain-paint preview — staged (unsaved) tiles tinted with
                    their target biome, same stacking as the blocked-tile
                    overlay above. */}
                <canvas
                  ref={setPaintCanvasEl}
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * BASE_CELL_PX,
                    height: sizeZ * BASE_CELL_PX,
                    imageRendering: 'pixelated',
                  }}
                />
              </div>

              {/* Fire and fireflies: a viewport-sized canvas outside the zoomed layer, so the dots stay sharp at any zoom. */}
              {settings.fogParticles && <FireflyParticles tiles={fireflyTiles} fireTiles={fireTiles} cached={settings.vfxCache} transform={transform} width={containerSize.width} height={containerSize.height} cellPx={BASE_CELL_PX} />}

              {settings.showFps && <FpsCounter />}

              {/* The handle icon of every particle effect (fog, smoke, fire, fireflies) on top of all particle layers, so thick fire or smoke
                  does not tint it. Same map-pixel coordinates and transform as the icon layer. */}
              {settings.fogParticles && settings.fogSparkle && showIcons && (
                <div
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{ width: sizeX * BASE_CELL_PX, height: sizeZ * BASE_CELL_PX, transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`, transformOrigin: '0 0' }}
                >
                  {sortedIconEntries.filter((entry) => isParticleFxSid(entry.pick.primary.sid)).map((entry) => {
                    const size = entry.width === BASE_CELL_PX && entry.height === BASE_CELL_PX ? iconSize : Math.max(4, Math.min(entry.width, entry.height))
                    return (
                      <div key={entry.key} className="absolute flex items-center justify-center" style={{ left: entry.left, top: entry.top, width: entry.width, height: entry.height }}>
                        <Sparkles size={Math.max(8, size * FX_SPARKLE_SIZE)} className="text-white" style={FX_SPARKLE_STYLE} />
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Grid-line + map-edge overlays live in screen space (outside the
                  scaled content div above), so line/border thickness stays a
                  constant number of physical pixels regardless of zoom instead
                  of scaling with the content. Their extent (map width/height in
                  screen px) is still derived from the transform, so they track
                  pan/zoom exactly. */}
              {settings.showGridLines && (
                <div
                  className="absolute top-0 left-0 pointer-events-none"
                  style={{
                    width: sizeX * effectiveCellPx,
                    height: sizeZ * effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    backgroundImage:
                      'linear-gradient(to right, rgba(0,0,0,0.18) 0 1px, transparent 1px 100%),' +
                      'linear-gradient(to bottom, rgba(0,0,0,0.18) 0 1px, transparent 1px 100%)',
                    backgroundSize: `${effectiveCellPx}px ${effectiveCellPx}px`,
                  }}
                />
              )}
              <div
                className="absolute top-0 left-0 pointer-events-none border-2 border-foreground/50"
                style={{
                  width: sizeX * effectiveCellPx,
                  height: sizeZ * effectiveCellPx,
                  transform: `translate(${transform.x}px, ${transform.y}px)`,
                  boxSizing: 'border-box',
                }}
              />

              {/* Connected-portal highlight (issue #127 item 8) — same screen-space
                  technique as the overlays above, so its border stays a constant
                  physical size instead of scaling with zoom. */}
              {textureLoadProgress && settings.terrainTextureEnabled && (
                <div
                  className="absolute top-2 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-2 rounded-lg bg-popover/95 px-3 py-2 text-xs shadow-lg ring-1 ring-border"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t('mapGrid.mapGridDialog.loadingTerrainTextures', { done: textureLoadProgress.done, total: textureLoadProgress.total })}</span>
                  <div className="h-1.5 w-24 overflow-hidden rounded bg-muted">
                    <div className="h-full bg-primary transition-[width]" style={{ width: `${(textureLoadProgress.done / textureLoadProgress.total) * 100}%` }} />
                  </div>
                </div>
              )}
              {canEditEntities && paintZone === null && playerCityCount >= 2 && !hasAnyAreas && !neverShowAutoAreasBanner && !autoAreasBannerClosed && (
                <div
                  className="absolute top-2 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-3 rounded-lg bg-popover/95 px-3 py-2 text-xs shadow-lg ring-1 ring-amber-500/50"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                >
                  <span>{t('mapGrid.mapGridDialog.autoAreasBanner')}</span>
                  <Button size="sm" className="h-6 text-xs" onClick={() => { applyAutoPlayerAreas() }}>
                    {t('mapGrid.mapGridDialog.autoAreasBannerButton')}
                  </Button>
                  <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                    <Checkbox
                      checked={false}
                      onCheckedChange={() => {
                        try { localStorage.setItem(AUTO_AREAS_BANNER_KEY, '1') } catch { /* not remembered */ }
                        setNeverShowAutoAreasBanner(true)
                      }}
                    />
                    {t('mapGrid.mapGridDialog.dontShowAgain')}
                  </label>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" title={t('ui.close')} onClick={() => setAutoAreasBannerClosed(true)}>
                    <Cancel className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
              {autoAreasConfirmOpen && (
                <Dialog open onOpenChange={(o) => { if (!o) setAutoAreasConfirmOpen(false) }}>
                  <DialogContent className="max-w-xs">
                    <DialogHeader>
                      <DialogTitle>{t('mapGrid.mapGridDialog.autoAreasConfirmTitle')}</DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-muted-foreground">{t('mapGrid.mapGridDialog.autoAreasConfirmBody')}</p>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setAutoAreasConfirmOpen(false)}>{t('shared.cancel')}</Button>
                      <Button onClick={() => { setAutoAreasConfirmOpen(false); applyAutoPlayerAreas() }}>{t('mapGrid.mapGridDialog.autoAreasReplace')}</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              )}
              {paintZone !== null && !settings.showPlayerAreas && !neverShowPlayerAreasBanner && !playerAreasBannerClosed && (
                <div
                  className="absolute top-2 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-3 rounded-lg bg-popover/95 px-3 py-2 text-xs shadow-lg ring-1 ring-amber-500/50"
                  onPointerDown={(e) => e.stopPropagation()}
                  onPointerUp={(e) => e.stopPropagation()}
                >
                  <span>{t('mapGrid.mapGridDialog.playerAreasAreHiddenIn')}</span>
                  <Button size="sm" className="h-6 text-xs" onClick={() => updateSettings({ ...settings, showPlayerAreas: true })}>
                    {t('mapGrid.mapGridDialog.showPlayerAreas')}
                  </Button>
                  <label className="flex items-center gap-1.5 cursor-pointer text-muted-foreground">
                    <Checkbox
                      checked={false}
                      onCheckedChange={() => {
                        try { localStorage.setItem(PLAYER_AREAS_BANNER_KEY, '1') } catch { /* not remembered */ }
                        setNeverShowPlayerAreasBanner(true)
                      }}
                    />
                    {t('mapGrid.mapGridDialog.dontShowAgain')}
                  </label>
                  <Button variant="ghost" size="sm" className="h-6 w-6 p-0" title={t('ui.close')} onClick={() => setPlayerAreasBannerClosed(true)}>
                    <Cancel className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
              {heroShotStatus && <div className="pointer-events-none fixed bottom-3 left-3 z-50 rounded bg-background/90 px-2 py-1 text-xs shadow">{heroShotStatus}</div>}
              {settings.showMinimap && sizeX > 0 && sizeZ > 0 && (
                <MapGridMinimap
                  sizeX={sizeX} sizeZ={sizeZ} tilesMap={tilesMap} waterMap={waterMap} terrainOpacity={settings.terrainOpacity}
                  swatches={minimapSwatches} starts={minimapStarts} roadsMap={roadsMap} riverNodes={riverNodes} transform={transform} containerSize={containerSize}
                  opacity={settings.minimapOpacity} showRoads={settings.minimapShowRoads}
                  onOpacityChange={(v) => updateSettings({ ...settings, minimapOpacity: v })}
                  onShowRoadsChange={(v) => updateSettings({ ...settings, minimapShowRoads: v })}
                  cellPx={BASE_CELL_PX} gridNumbers={settings.showGridNumbers} onCenterWorld={centerOnWorld}
                  onClose={() => updateSettings({ ...settings, showMinimap: false })}
                />
              )}
              {reach && reachSettings.enabled && <ReachMarkers data={reach} settings={reachSettings} sizeX={sizeX} sizeZ={sizeZ} x={transform.x} y={transform.y} cellPx={effectiveCellPx} width={containerSize.width} height={containerSize.height} iconsVisible={showIcons} />}
              {paintToaster}
              {favoritesOpen && (
                <FavoritesToaster
                  catalog={catalog}
                  placingSid={placingSid}
                  placingCategoryId={activeCategory}
                  onPlaceObject={(sid) => { stopPainting(); stopPlacingCreature(); setPlacingCategory(null); setPlacingSid(sid) }}
                  onPlaceCategory={(id) => {
                    const rep = catalog ? favoriteCategoryPool(id, catalog.mapObjects)[0]?.id : undefined
                    if (!rep) return
                    stopPainting(); stopPlacingCreature(); setPlacingSid(rep); setPlacingCategory({ id, rep })
                  }}
                  onClose={() => setFavoritesOpen(false)}
                />
              )}
              {reachSettings.enabled && <ReachToaster data={reach} computing={reachComputing} settings={reachSettings} update={updateReach} onClose={() => updateReach({ enabled: false })} />}
              {portalLinkFrom && (
                <>
                  {allPortals.filter((p) => p.key !== portalLinkFrom.key).map((p) => (
                    <div
                      key={p.key}
                      className="absolute pointer-events-none rounded-sm border-[3px] border-cyan-400 animate-pulse"
                      style={{
                        left: p.x * effectiveCellPx,
                        top: (sizeZ - 1 - p.z) * effectiveCellPx,
                        width: effectiveCellPx,
                        height: effectiveCellPx,
                        transform: `translate(${transform.x}px, ${transform.y}px)`,
                        boxSizing: 'border-box',
                      }}
                    />
                  ))}
                  <div
                    className="absolute top-2 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-2 rounded-lg bg-popover/95 px-3 py-1.5 text-xs shadow-lg ring-1 ring-border"
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                  >
                    <span><Trans i18nKey="mapGrid.mapGridDialog.portalLinkPrompt" values={{ name: portalLinkFrom.entitySid || portalLinkFrom.displayName || portalLinkFrom.sid }} components={{ b: <b /> }} /></span>
                    <Button variant="ghost" size="sm" className="h-6 text-xs" title={t('mapGrid.mapGridDialog.cancelEsc')} onClick={() => setPortalLinkFrom(null)}>
                      <Cancel className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </>
              )}
              {highlightedNode !== null && (
                <div
                  className="absolute pointer-events-none rounded-sm border-[3px] border-yellow-400 animate-pulse"
                  style={{
                    left: (highlightedNode % sizeX) * effectiveCellPx,
                    top: (sizeZ - 1 - Math.floor(highlightedNode / sizeX)) * effectiveCellPx,
                    width: effectiveCellPx,
                    height: effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    boxSizing: 'border-box',
                  }}
                />
              )}
              {/* Selected-tile border — light/neutral so it reads distinctly
                  from the blue move-destination preview below even when both
                  show at once (the origin tile stays "selected" while its
                  move destination is staged elsewhere). */}
              {selectedNode !== null && (
                <div
                  className="absolute pointer-events-none rounded-sm border-[3px] border-yellow-200"
                  style={{
                    left: (selectedNode % sizeX) * effectiveCellPx,
                    top: (sizeZ - 1 - Math.floor(selectedNode / sizeX)) * effectiveCellPx,
                    width: effectiveCellPx,
                    height: effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    boxSizing: 'border-box',
                  }}
                />
              )}
              {/* Move destination preview (issue #167 Phase A) — spans the
                  full footprint of the item being moved, not just one tile,
                  so a multi-tile object's real shape/bounds are visible
                  while picking a destination. */}
              {moveFootprintBounds && (
                <div
                  className="absolute pointer-events-none rounded-sm border-[3px] border-blue-400"
                  style={{
                    left: moveFootprintBounds.minX * effectiveCellPx,
                    top: (sizeZ - 1 - moveFootprintBounds.maxZ) * effectiveCellPx,
                    width: (moveFootprintBounds.maxX - moveFootprintBounds.minX + 1) * effectiveCellPx,
                    height: (moveFootprintBounds.maxZ - moveFootprintBounds.minZ + 1) * effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    boxSizing: 'border-box',
                  }}
                />
              )}
              {/* Place-object ghost preview (issue #167 Phase B) — follows
                  the hovered tile, sized to the picked sid's real footprint;
                  red instead of green wherever the footprint won't fit on
                  the map (isNodeInBoundsForPlacement). */}
              {placingFootprintBounds && (
                <div
                  className={`absolute pointer-events-none rounded-sm border-[3px] ${placingValid ? 'border-emerald-400' : 'border-red-500'}`}
                  style={{
                    left: placingFootprintBounds.minX * effectiveCellPx,
                    top: (sizeZ - 1 - placingFootprintBounds.maxZ) * effectiveCellPx,
                    width: (placingFootprintBounds.maxX - placingFootprintBounds.minX + 1) * effectiveCellPx,
                    height: (placingFootprintBounds.maxZ - placingFootprintBounds.minZ + 1) * effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    boxSizing: 'border-box',
                  }}
                />
              )}
              {zoneGhost && (
                <div
                  className={`absolute pointer-events-none rounded-sm border-[3px] ${zoneGhost.valid ? 'border-emerald-400' : 'border-red-500'}`}
                  style={{
                    left: zoneGhost.bounds.minX * effectiveCellPx,
                    top: (sizeZ - 1 - zoneGhost.bounds.maxZ) * effectiveCellPx,
                    width: (zoneGhost.bounds.maxX - zoneGhost.bounds.minX + 1) * effectiveCellPx,
                    height: (zoneGhost.bounds.maxZ - zoneGhost.bounds.minZ + 1) * effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    boxSizing: 'border-box',
                  }}
                />
              )}
              {/* Rectangle-mode live drag preview (issue #193 Phase 4) —
                  same screen-space overlay technique as Move/Place above,
                  amber to match the Paint-mode row's own accent color. */}
              {rectanglePreview && (
                <>
                  <div
                    className="absolute pointer-events-none rounded-sm border-[3px] border-amber-500"
                    style={{
                      left: rectanglePreview.minX * effectiveCellPx,
                      top: (sizeZ - 1 - rectanglePreview.maxZ) * effectiveCellPx,
                      width: (rectanglePreview.maxX - rectanglePreview.minX + 1) * effectiveCellPx,
                      height: (rectanglePreview.maxZ - rectanglePreview.minZ + 1) * effectiveCellPx,
                      transform: `translate(${transform.x}px, ${transform.y}px)`,
                      boxSizing: 'border-box',
                    }}
                  />
                  {/* The two keys that change a rectangle, shown where the eye is while dragging, lit while held. */}
                  <div
                    className="absolute pointer-events-none flex items-center gap-1 whitespace-nowrap text-[11px]"
                    style={{
                      left: (rectanglePreview.maxX + 1) * effectiveCellPx + 8,
                      top: (sizeZ - rectanglePreview.minZ) * effectiveCellPx + 8,
                      transform: `translate(${transform.x}px, ${transform.y}px)`,
                    }}
                  >
                    <span className="rounded bg-popover/95 px-1.5 py-0.5 font-medium shadow ring-1 ring-border">
                      {rectanglePreview.maxX - rectanglePreview.minX + 1} × {rectanglePreview.maxZ - rectanglePreview.minZ + 1}
                    </span>
                    {copyMode !== 'select' && (<>
                    <span className={`rounded px-1.5 py-0.5 shadow ring-1 ring-border ${rectMods.shift ? 'bg-primary text-primary-foreground' : 'bg-popover/95 text-muted-foreground'}`}>
                      {t('mapGrid.mapGridDialog.rectHint.square')}
                    </span>
                    <span className={`rounded px-1.5 py-0.5 shadow ring-1 ring-border ${rectMods.alt ? 'bg-primary text-primary-foreground' : 'bg-popover/95 text-muted-foreground'}`}>
                      {t('mapGrid.mapGridDialog.rectHint.fromCentre')}
                    </span>
                    </>)}
                  </div>
                </>
              )}
              {lassoPath && lassoPath.length > 1 && (
                <svg
                  className="absolute left-0 top-0 pointer-events-none overflow-visible"
                  width={1}
                  height={1}
                  style={{ transform: `translate(${transform.x}px, ${transform.y}px)` }}
                >
                  {/* A polyline, not a polygon: no stroke is drawn back to the start (the area still closes itself when the drag ends). */}
                  <polyline
                    points={lassoPath.map((q) => `${q.x * effectiveCellPx},${(sizeZ - q.z) * effectiveCellPx}`).join(' ')}
                    className="fill-amber-500/15 stroke-amber-500"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {/* Select / paste layer: outlines of the selected objects, and the copied area (blue where it can land, red where it cannot) following the cursor. */}
              {(selectionOutlines.length > 0 || pastePlan) && (
                <div className="absolute left-0 top-0 pointer-events-none" style={{ transform: `translate(${transform.x}px, ${transform.y}px)` }}>
                  {copyMode !== 'paste' && selectionOutlines.map((b) => (
                    <div
                      key={b.key}
                      className="absolute rounded-sm border-2 border-cyan-400 bg-cyan-400/15"
                      style={{
                        left: b.minX * effectiveCellPx,
                        top: (sizeZ - 1 - b.maxZ) * effectiveCellPx,
                        width: (b.maxX - b.minX + 1) * effectiveCellPx,
                        height: (b.maxZ - b.minZ + 1) * effectiveCellPx,
                        boxSizing: 'border-box',
                      }}
                    />
                  ))}
                  {copyMode !== 'paste' && groupGhost && selectionOutlines.map((b) => (
                    <div
                      key={`ghost${b.key}`}
                      className={`absolute rounded-sm border-2 border-dashed ${groupGhost.ok ? 'border-sky-400 bg-sky-400/25' : 'border-red-500 bg-red-500/30'}`}
                      style={{
                        left: (b.minX + groupGhost.dx) * effectiveCellPx,
                        top: (sizeZ - 1 - (b.maxZ + groupGhost.dz)) * effectiveCellPx,
                        width: (b.maxX - b.minX + 1) * effectiveCellPx,
                        height: (b.maxZ - b.minZ + 1) * effectiveCellPx,
                        boxSizing: 'border-box',
                      }}
                    />
                  ))}
                  {pastePlan && clipboard && (
                    <>
                      <div
                        className="absolute rounded-sm border-2 border-dashed border-sky-400"
                        style={{
                          left: pastePlan.originX * effectiveCellPx,
                          top: (sizeZ - 1 - (pastePlan.originZ + clipboard.height - 1)) * effectiveCellPx,
                          width: clipboard.width * effectiveCellPx,
                          height: clipboard.height * effectiveCellPx,
                          boxSizing: 'border-box',
                        }}
                      />
                      {pastePlan.placements.slice(0, 1500).flatMap((p, i) => p.cells.map((c) => (
                        <div
                          key={`${i}:${c.x}:${c.z}`}
                          className={`absolute ${p.ok ? 'bg-sky-400/40' : 'bg-red-500/50'}`}
                          style={{
                            left: c.x * effectiveCellPx,
                            top: (sizeZ - 1 - c.z) * effectiveCellPx,
                            width: effectiveCellPx,
                            height: effectiveCellPx,
                          }}
                        />
                      )))}
                    </>
                  )}
                </div>
              )}
              {settings.showGridHover && hoveredNode !== null && !brushToolActive && (
                <div
                    className="absolute pointer-events-none rounded-sm border-[2px] border-orange-500/50"
                    style={{
                        left: (hoveredNode % sizeX) * effectiveCellPx,
                        top: (sizeZ - 1 - Math.floor(hoveredNode / sizeX)) * effectiveCellPx,
                        width: effectiveCellPx,
                        height: effectiveCellPx,
                        transform: `translate(${transform.x}px, ${transform.y}px)`,
                        boxSizing: 'border-box',
                    }}
                />
              )}
              {/* Brush-shape cursor preview — one outline square per tile
                  the current brush radius would actually touch, composing
                  the circular shape tilesInRadius() computes (radius 1 is
                  exactly the one-tile square this replaces). */}
              {brushToolActive && !beautifying && brushOutline && (
                <svg
                  className="absolute pointer-events-none overflow-visible"
                  width={1}
                  height={1}
                  style={{ left: 0, top: 0, transform: `translate(${transform.x}px, ${transform.y}px)` }}
                >
                  {brushPreviewTiles.map((node) => (
                    <rect key={node} x={(node % sizeX) * effectiveCellPx} y={(sizeZ - 1 - Math.floor(node / sizeX)) * effectiveCellPx} width={effectiveCellPx} height={effectiveCellPx} className="fill-amber-500/10" shapeRendering="crispEdges" />
                  ))}
                  <path d={brushOutline} className="stroke-amber-500/80 fill-none" strokeWidth={2} strokeLinecap="square" />
                </svg>
              )}
              {brushGhostVisual && brushPreviewTiles.map((node) => (
                <div
                  key={node}
                  className="absolute pointer-events-none flex items-center justify-center opacity-70"
                  style={{
                    left: (node % sizeX) * effectiveCellPx,
                    top: (sizeZ - 1 - Math.floor(node / sizeX)) * effectiveCellPx,
                    width: effectiveCellPx,
                    height: effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                  }}
                >
                  {brushGhostVisual.kind === 'icon' && <brushGhostVisual.Icon size={effectiveCellPx * 0.7} className="shrink-0" />}
                  {brushGhostVisual.kind === 'text' && <span className="text-[9px] font-semibold leading-none shrink-0">{brushGhostVisual.text}</span>}
                  {brushGhostVisual.kind === 'render' && brushGhostSid && <RenderedObject render={brushGhostVisual.render} name={brushGhostSid} cell={effectiveCellPx} shiftX={0} shiftY={0} fx={isFxSid(brushGhostSid, catalog)} />}
                  {(brushGhostVisual.kind === 'catalog' || brushGhostVisual.kind === 'catalogOverride') && brushGhostSid && (
                    <CatalogIcon iconId={brushGhostVisual.kind === 'catalogOverride' ? brushGhostVisual.iconId : brushGhostSid} name={brushGhostVisual.kind === 'catalogOverride' ? brushGhostVisual.name : brushGhostSid} size={effectiveCellPx * 0.7} src={settings.iconImagesEnabled ? undefined : null} />
                  )}
                </div>
              ))}

              {/* Search-match highlight (issue #130) — one outline per matched node, pulsing
                  white to cyan so the matches stand out. */}
              {Array.from(searchMatchedNodes).map((node) => (
                <div
                  key={node}
                  className="absolute pointer-events-none rounded-sm border-[3px] border-cyan-400 search-match-pulse"
                  style={{
                    left: (node % sizeX) * effectiveCellPx,
                    top: (sizeZ - 1 - Math.floor(node / sizeX)) * effectiveCellPx,
                    width: effectiveCellPx,
                    height: effectiveCellPx,
                    transform: `translate(${transform.x}px, ${transform.y}px)`,
                    boxSizing: 'border-box',
                  }}
                />
              ))}
            </div>
          )}

          {/* Single shared hover info panel — not one per cell. Shown for every
              tile in bounds, occupied or not (issue #125), prefixed with the
              tile's terrain so an empty tile is still informative. */}
          {infoNode !== null && (
            <div className="absolute bottom-2 left-2 max-w-xs bg-popover border border-border rounded-md shadow-md p-2 text-xs space-y-1 pointer-events-none">
              <p className="font-semibold">
                {terrainLabel(tilesMap, waterMap, infoNode, sizeX, levelsMap, rampDirectionMap.get(infoNode))}
                {infoItems.length > 0 && ` — ${infoItems.length} item${infoItems.length > 1 ? 's' : ''}`}
              </p>
              {infoItems.map((it, i) => {
                // An encounter shows how tough it is: a random squad has its requested value, a fixed one the sum of its units.
                const squadValue = it.sid === 'random-squad' && it.randomSquadValue !== undefined ? it.randomSquadValue : it.guardUnitProps ? squadValueFromUnits(it.guardUnitProps, catalog) : 0
                return (
                  <p key={i} className="text-muted-foreground truncate">
                    {it.displayName || it.entitySid || it.sid}
                    {it.type === 2 && t('mapGrid.mapGridDialog.unit')}
                    {it.type === 1 && t('mapGrid.mapGridDialog.zoneMarker')}
                    {squadValue > 0 && ` · ${randomSquadDifficultyLabel(squadValue, settings.squadDifficultyRanges)} (${squadValue})`}
                  </p>
                )
              })}
            </div>
          )}
        </div>
        </Panel>

        <Separator className="w-3 cursor-col-resize rounded-lg bg-transparent hover:bg-black/20 transition-colors duration-150 border-0 focus-visible:outline-none" />

        <Panel
          panelRef={setCellColumnPanel}
          id="map-grid-cell-column"
          defaultSize="0%"
          minSize="20%"
          maxSize="50%"
          collapsedSize="0%"
          collapsible
        >
          <div className="group flex h-full flex-col overflow-hidden border-l border-border bg-card">
            {objectBrowserOpen && !undocked ? (
              <ObjectBrowserPanel
                catalog={catalog}
                placingSid={placingSid}
                onPick={(sid) => { stopPainting(); stopPlacingCreature(); setPlacingSid(sid) }}
                placingCreatureId={placingCreatureId}
                onPickCreature={(id) => { stopPainting(); stopPlacing(); setPlacingCreatureId(id) }}
                onClose={() => setObjectBrowserOpen(false)}
              />
            ) : spawnerSelectorOpen && !undocked ? (
              <SpawnerSelectorPanel
                spawners={allSpawners}
                catalog={catalog}
                selectedNode={selectedNode}
                onSelect={selectSpawner}
                onClose={() => setSpawnerSelectorOpen(false)}
              />
            ) : (
            <>
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-border shrink-0">
              <span className="text-xs font-semibold text-muted-foreground pl-1">{t('mapGrid.mapGridDialog.tileInfo')}</span>
              <div className="flex items-center gap-0.5">
                <UndockButton panelId="mapGridCell" onUndock={() => onUndock?.()} disabled={undocked} />
                <Button variant="ghost" size="icon" className="h-6 w-6" title={t('ui.close')} onClick={closeColumn}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex-1 min-h-0">
              {undocked ? (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground gap-2 p-4 text-center">
                  <SquareArrowOutUpRight className="h-4 w-4 opacity-40 shrink-0" />
                  {t('mapGrid.mapGridDialog.openInASeparateWindow')}
                </div>
              ) : selectedNode !== null ? (
                <MapGridCellContent
                  items={selectedItems}
                  onMoveInStack={canEditEntities ? handleMoveInStack : undefined}
                  onFocusItem={focusItem}
                  terrainLabel={terrainLabel(tilesMap, waterMap, selectedNode, sizeX, levelsMap, rampDirectionMap.get(selectedNode))}
                  catalog={catalog}
                  existingSids={existingSids}
                  onRename={canEditEntities ? setRenameTarget : undefined}
                  onSetDisplayName={canEditEntities ? setDisplayNameTarget : undefined}
                  onEditFullHero={canEditEntities ? setHeroEditorTarget : undefined}
                  onSetNoCombineGeometry={canEditEntities ? handleSetNoCombineGeometry : undefined}
                  onAssignEntitySid={canEditEntities ? handleAssignEntitySid : undefined}
                  onSetSpawnerPlayerType={canEditEntities ? handleSetSpawnerPlayerType : undefined}
                  onSetSpawnerLocked={canEditEntities ? handleSetSpawnerLocked : undefined}
                  playersCount={context?.playersCount ?? 0}
                  onSetSpawnerOwner={canEditEntities ? handleSetSpawnerOwner : undefined}
                  onSetCityFaction={canEditEntities ? handleSetCityFaction : undefined}
                  onSetCitySpawnHero={canEditEntities ? handleSetCitySpawnHero : undefined}
                  onSetHeroSid={canEditEntities ? handleSetHeroSid : undefined}
                  onSetObjectOwner={canEditEntities ? handleSetObjectOwner : undefined}
                  onSetObjectHero={canEditEntities ? handleSetObjectHero : undefined}
                  onSetRandomCityFaction={canEditEntities ? handleSetRandomCityFaction : undefined}
                  onSetObjectActions={canEditEntities ? handleSetObjectActions : undefined}
                  onSetMarkerState={canEditEntities ? handleSetMarkerState : undefined}
                  onSetZoneTemplate={canEditEntities ? handleSetZoneTemplate : undefined}
                  zoneFits={zoneFits}
                  allPortals={allPortals}
                  portalSids={portalSids}
                  onStartPortalLink={canEditEntities ? setPortalLinkFrom : undefined}
                  onUnlinkPortal={canEditEntities ? handleUnlinkPortal : undefined}
                  onSetPortalTarget={canEditEntities ? handleSetPortalTarget : undefined}
                  highlightedNode={highlightedNode}
                  onSetHighlightedNode={setHighlightedNode}
                  onJumpToPortal={selectSpawner}
                  onSetGuardSquad={canEditEntities ? handleSetGuardSquad : undefined}
                  onSetCityGarrison={canEditEntities ? handleSetCityGarrison : undefined}
                  onSetRandomSquadValue={canEditEntities ? handleSetRandomSquadValue : undefined}
                  onSetRandomSquadFraction={canEditEntities ? handleSetRandomSquadFraction : undefined}
                  onSetRandomHire={canEditEntities ? handleSetRandomHire : undefined}
                  squadDifficultyRanges={settings.squadDifficultyRanges}
                  onSetRewardParams={canEditEntities ? handleSetRewardParams : undefined}
                  moveTarget={moveTarget}
                  onStartMove={canEditEntities ? startMove : undefined}
                  onCancelMove={canEditEntities ? cancelMove : undefined}
                  onStepRotate={canEditEntities ? stepRotate : undefined}
                  onSetMirrored={canEditEntities ? setMirrored : undefined}
                  deleteTarget={deleteTarget}
                  deleteUsageWarnings={deleteUsageWarnings}
                  onStartDelete={canEditEntities ? startDelete : undefined}
                  onConfirmDelete={canEditEntities ? confirmDelete : undefined}
                  onCancelDelete={canEditEntities ? cancelDelete : undefined}
                  onSelectionChange={setInspectedItem}
                  onCreateRule={canEditEntities ? handleCreateRule : undefined}
                />
              ) : null}
            </div>
            </>
            )}
          </div>
        </Panel>
        </Group>
    </div>

    <RenameEntitySidDialog
      open={renameTarget !== null}
      onOpenChange={(o) => { if (!o) setRenameTarget(null) }}
      entity={renameTarget}
      existingSids={existingSids}
      usageDescriptions={
        renameTarget ? (entityUsageListMap.get(renameTarget.sid) ?? []).map(describeEntityUsage) : []
      }
    />

    <SetDisplayNameDialog
      open={displayNameTarget !== null}
      onOpenChange={(o) => { if (!o) setDisplayNameTarget(null) }}
      entity={displayNameTarget}
      existingSids={existingSidsAndLocTokens}
    />

    <HeroEditorDialog
      open={heroEditorTarget !== null}
      onOpenChange={(o) => { if (!o) setHeroEditorTarget(null) }}
      entity={heroEditorTarget}
      existingSids={existingSidsAndLocTokens}
    />
    </>
  ) : lastViewRef.current
  lastViewRef.current = view
  return <MapGridActiveContext.Provider value={open}>{view}</MapGridActiveContext.Provider>
}
