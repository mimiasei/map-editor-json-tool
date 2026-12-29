// ─── Map Grid — display settings popover (issue #125, revised in #127) ──────
// Consolidates the tunable display knobs that previously would have needed
// one toolbar control each. Persisted as one object rather than one
// localStorage key per setting.
//
// The popover is tabbed (Display, Overlays, Quality, Editing, Advanced) with a search box that looks across all tabs.

import { useState, type ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import ToolButton from '@/components/map-grid/ToolButton'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { DEFAULT_TERRAIN_BLEND } from '@/lib/map-grid/terrain-colors'
import {
  DRAW_QUALITY_LIMITS, DRAW_QUALITY_PRESETS, estimateCanvasMegabytes, layerPxPerTile, resolveDrawQuality,
  type CanvasLayerQuality, type DrawQuality, type DrawQualityChoice,
} from '@/lib/map-grid/draw-quality'
import { useMapContextStore } from '@/store/useMapContextStore'
import { biomeTexturesAvailable } from '@/lib/map-grid/terrain-textures'
import { DEFAULT_SQUAD_DIFFICULTY_RANGES, DEFAULT_SQUAD_RANDOM_WEIGHTS, squadDifficultyName, type DifficultyRange, type DifficultyWeight } from '@/lib/map-grid/squad-pool'
import { Settings, Search, Undo2, X } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { DISPLAY_PRESETS, DISPLAY_PRESET_IDS, matchingDisplayPreset } from '@/lib/map-grid/display-presets'
import LabelWithTooltip from '@/components/map-grid/LabelWithTooltip'
import { useTranslation } from 'react-i18next'

export interface MapGridSettings {
  /** 0-1, blended against white for the terrain fill (see terrainFillColor). */
  terrainOpacity: number
  /** The game's ground textures under the terrain colours (strength: TERRAIN_TEXTURE_STRENGTH). Needs the textures extracted,
   *  see biomeTexturesAvailable(). */
  terrainTextureEnabled: boolean
  /** When false, every cell forces its letter-badge fallback instead of a real icon. */
  iconImagesEnabled: boolean
  /** All VFX (fog, smoke, fireflies) drawn as moving particles; off, they are the catalog's flat pictures. Named for the fog it began with: renaming would drop saved choices. */
  fogParticles: boolean
  /** A small frames-per-second readout in the Map Grid's top-left corner. */
  showFps: boolean
  /** Smoke and fire drawn from short pre-rendered loops: much lighter, but each repeats every few seconds. */
  vfxCache: boolean
  /** The small stars icon (the handle) drawn on every particle effect: fog, smoke, fire and fireflies. */
  fogSparkle: boolean
  /** When false, a rotated object's small green degree badge is hidden. */
  rotationNumberEnabled: boolean
  /** When false, the small badge with the number of objects on a tile is hidden. */
  objectCountEnabled: boolean
  /** When true, a ground texture fades into the neighbouring biome's along land-to-land borders. */
  biomeEdgeFade: boolean
  /** Objects keep their icons however far the map is zoomed out; off, they turn into plain blocks below the draw quality's icon size. */
  alwaysShowObjects: boolean
  /** How finely each layer is drawn: a preset, or 'custom' with the numbers in drawQualityCustom (draw-quality.ts). */
  drawQuality: DrawQualityChoice
  drawQualityCustom: DrawQuality
  /** 1px lines between every cell, on/off — always the same fixed thickness. */
  showGridLines: boolean
    /** Turns on/off the tile row and column number next to the map itself */
  showGridNumbers: boolean
    /** Turns on/off the tile hover border */
  showGridHover: boolean
  /** A line between the two portals of every linked pair: solid for two-way, dotted with arrows (active to inactive) for one-way (PortalLinks). */
  showPortalLinks: boolean
  /** Translucent red fill over every tile a hero can't walk onto — object
   *  footprints, unrampted elevation walls, and water (see passability.ts).
   *  Toggled from the header icon row now, not this popover — kept here only
   *  for persistence. */
  showBlockedTiles: boolean
  /** The minimap in the top-left corner of the map view (MapGridMinimap). */
  showMinimap: boolean
  /** 0.3-1: how see-through the minimap panel is. */
  minimapOpacity: number
  /** Roads and rivers as one-tile lines in the minimap; off keeps the picture to terrain, objects and players. */
  minimapShowRoads: boolean
  /** Translucent darker/lighter fill over every level -1 / level 1 tile (see
   *  elevation-shading.ts) — a flat elevation-relief tint, independent of the
   *  blocked-tile overlay's wall-vs-interior distinction. */
  showElevationShading: boolean
  /** The game's own cliff pieces along the edges of raised ground (cliff-autotile.ts); needs the "cliffs" render job. */
  showCliffs: boolean
  /** Roads and rivers filled with the game's own textures instead of flat colours (needs the extracted textures). */
  lineFeatureTextures: boolean
  /** Water as a translucent teal plane over the cliff walls, with the game's ripple shading and glints (water-surface.ts), also on rivers. */
  waterSurface: boolean
  /** Translucent per-zone color fill over every painted "Player Areas" tile
   *  (see zone-colors.ts) — an escape hatch to hide the overlay, same
   *  rationale as showBlockedTiles above. */
  showPlayerAreas: boolean
  /** A thin darker strip along the long edges of a road/river band (the
   *  edges parallel to its direction of travel, not the short end caps) —
   *  purely cosmetic, on the line-feature canvas in MapGridDialog.tsx. */
  lineFeatureShading: boolean
  /** Advanced — Encounter tool's per-difficulty requestedValue min/max
   *  (including Random's own flat span, kept for the Browse-mode quick-pick
   *  buttons which roll it directly). See squad-pool.ts's own doc comment
   *  for why every consumer takes this as a parameter instead of importing
   *  the DEFAULT_* constant directly. */
  squadDifficultyRanges: DifficultyRange[]
  /** Advanced — how often Encounter's Random difficulty picks each named
   *  bucket (weighted, not a flat roll — see pickSquadRange). */
  squadRandomWeights: DifficultyWeight[]
  /** Advanced — Terrain bucket-fill (issue #205) treats any blocked tile
   *  (object footprint, unrampted elevation wall, water — see
   *  buildBlockedTileSet) as a boundary in addition to the biome match,
   *  so the flood-fill stops at a mountain/building instead of painting
   *  underneath it. Off by default to preserve prior bucket-fill behavior. */
  bucketFillObjectsAsBoundary: boolean
  /** On/off for the optional user-loaded background reference image (see
   *  MapGridDialog's backgroundImage state). The loaded image itself is
   *  never persisted here — only this toggle and its opacity below — an
   *  image can be several MB as a data/object URL, a poor fit for the
   *  shared localStorage blob every other setting here lives in. */
  backgroundImageVisible: boolean
  /** 0-1 opacity of the background reference image, independent of
   *  terrainOpacity above — the two are meant to be tuned separately
   *  (e.g. full terrain opacity with a faint reference image, or vice
   *  versa). */
  backgroundImageOpacity: number
  /** Ask for confirmation before deleting a single placed object. Clear All
   *  always asks, regardless of this. */
  confirmBeforeDelete: boolean
}

/** How strongly the ground textures show over the flat terrain colours (0-1). 1 = the texture alone: the colour layer is drawn fully transparent. */
export const TERRAIN_TEXTURE_STRENGTH = 1

export const DEFAULT_MAP_GRID_SETTINGS: MapGridSettings = {
  terrainOpacity: DEFAULT_TERRAIN_BLEND,
  terrainTextureEnabled: true,
  iconImagesEnabled: true,
  fogParticles: true,
  showFps: false,
  vfxCache: false,
  fogSparkle: true,
  rotationNumberEnabled: false,
  objectCountEnabled: false,
  biomeEdgeFade: true,
  alwaysShowObjects: false,
  drawQuality: 'high',
  drawQualityCustom: DRAW_QUALITY_PRESETS.high,
  showGridLines: false,
  showGridNumbers: false,
  showGridHover: true,
  showPortalLinks: false,
  showBlockedTiles: false,
  showMinimap: true,
  minimapOpacity: 1,
  minimapShowRoads: false,
  showElevationShading: true,
  showCliffs: true,
  lineFeatureTextures: true,
  waterSurface: true,
  showPlayerAreas: true,
  lineFeatureShading: true,
  squadDifficultyRanges: DEFAULT_SQUAD_DIFFICULTY_RANGES,
  squadRandomWeights: DEFAULT_SQUAD_RANDOM_WEIGHTS,
  bucketFillObjectsAsBoundary: false,
  backgroundImageVisible: true,
  backgroundImageOpacity: 0.5,
  confirmBeforeDelete: true,
}

const SETTINGS_STORAGE_KEY = 'oe-map-grid-settings'

/** Earlier default difficulty ranges: up to v0.9.5-3, and the interim ones of v0.9.5-4. Any setting change saves the whole settings blob, so
 *  these can sit in storage as if the user had chosen them, and the raised defaults would never reach them. Ranges still equal to one of
 *  these were never edited and are replaced. */
const PREVIOUS_DEFAULT_SQUAD_RANGES = [
  [[500, 15000], [400, 2000], [2001, 4000], [4001, 6000], [6001, 8000], [8001, 16000]],
  [[875, 26250], [700, 3500], [3501, 7000], [7001, 10500], [10501, 14000], [14001, 28000]],
].map((bounds) => JSON.stringify(['Random', 'Easy', 'Normal', 'Difficult', 'Impossible', 'Lethal'].map((label, i) => ({ label, min: bounds[i][0], max: bounds[i][1] }))))

export function loadMapGridSettings(): MapGridSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)
    if (raw) {
      const saved = JSON.parse(raw)
      if (PREVIOUS_DEFAULT_SQUAD_RANGES.includes(JSON.stringify(saved.squadDifficultyRanges))) delete saved.squadDifficultyRanges
      return { ...DEFAULT_MAP_GRID_SETTINGS, ...saved }
    }
  } catch { /* ignore */ }
  return DEFAULT_MAP_GRID_SETTINGS
}

export function saveMapGridSettings(settings: MapGridSettings): void {
  try { localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings)) } catch { /* ignore */ }
}

interface Props {
  settings: MapGridSettings
  onChange: (next: MapGridSettings) => void
  /** Whether a background reference image is currently loaded (session-only
   *  state owned by MapGridDialog, not part of `settings` — see that field's
   *  own doc comment above). */
  hasBackgroundImage: boolean
  onLoadBackgroundImage: () => void
  onRemoveBackgroundImage: () => void
}

type TabId = 'display' | 'overlays' | 'quality' | 'editing' | 'advanced'
const TAB_IDS: TabId[] = ['display', 'overlays', 'quality', 'editing', 'advanced']

/** One switch/slider/control line. `searchText` is what the search box matches against; rows without a `tab` never appear. */
interface SettingItem {
  id: string
  tab: TabId
  group: string
  label: string
  desc?: string
  indent?: boolean
  /** Hidden while another setting makes it meaningless (e.g. opacity while ground textures are on). */
  hidden?: boolean
  control: ReactNode
  /** Rows that need more than a switch (sliders under the label). */
  below?: ReactNode
}

function SettingRow({ item }: { item: SettingItem }) {
  return (
    <div className={cn('px-3 py-2.5', item.indent && 'pl-7')}>
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <Label htmlFor={item.id} className="cursor-pointer text-[13px] font-medium leading-tight">{item.label}</Label>
          {item.desc && <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{item.desc}</p>}
        </div>
        {item.control}
      </div>
      {item.below && <div className="mt-2">{item.below}</div>}
    </div>
  )
}

function GroupCard({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      {title && <h3 className="px-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>}
      <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">{children}</div>
    </section>
  )
}

function SliderLine({ label, value, children, small }: { label: string; value: string; children: ReactNode; small?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <Label className={small ? 'text-[11px] text-muted-foreground' : 'text-xs font-medium'}>{label}</Label>
        <span className="text-xs tabular-nums text-muted-foreground">{value}</span>
      </div>
      {children}
    </div>
  )
}

export default function MapGridSettingsDialog({
  settings, onChange, hasBackgroundImage, onLoadBackgroundImage, onRemoveBackgroundImage,
}: Props) {
  const { t } = useTranslation()
  const update = (patch: Partial<MapGridSettings>) => onChange({ ...settings, ...patch })
  // Not persisted: which tab and search text the user left open is session UI state, like any popover's open/closed state.
  const [tab, setTab] = useState<TabId>('display')
  const [query, setQuery] = useState('')
  // The sub-tab last picked in each tab; a tab without an entry opens on its first section.
  const [subTab, setSubTab] = useState<Partial<Record<TabId, string>>>({})
  // Select primitives: an object built inside the selector is a new reference every call and loops the render.
  const mapSizeX = useMapContextStore((s) => s.context?.sizeX)
  const mapSizeZ = useMapContextStore((s) => s.context?.sizeZ)
  const mapSize = mapSizeX && mapSizeZ ? { x: mapSizeX, z: mapSizeZ } : null
  const quality = resolveDrawQuality(settings.drawQuality, settings.drawQualityCustom)
  const setQualityChoice = (choice: DrawQualityChoice) => {
    // Picking Custom starts from the numbers of the preset in use.
    update(choice === 'custom' ? { drawQuality: choice, drawQualityCustom: quality } : { drawQuality: choice })
  }
  const updateCustom = (patch: Partial<DrawQuality>) => update({ drawQuality: 'custom', drawQualityCustom: { ...quality, ...patch } })
  const layerRows: { key: 'terrain' | 'cliffs' | 'lines'; label: string }[] = [
    { key: 'terrain', label: t('mapGrid.mapGridSettingsDialog.layers.terrain') },
    { key: 'cliffs', label: t('mapGrid.mapGridSettingsDialog.layers.cliffs') },
    { key: 'lines', label: t('mapGrid.mapGridSettingsDialog.layers.lines') },
  ]
  // Keys built from ids are not in the typed key union, so go through an untyped call.
  const tr = t as unknown as (key: string, opts?: Record<string, unknown>) => string
  const ui = (k: string, opts?: Record<string, unknown>) => tr(`mapGrid.mapGridSettingsDialog.ui.${k}`, opts)
  const tip = (k: string) => tr(`mapGrid.mapGridSettingsDialog.tip.${k}`)
  const s = (key: string, label: string, desc: string | undefined, checked: boolean, set: (v: boolean) => void,
    tab: TabId, group: string, extra: Partial<SettingItem> & { disabled?: boolean } = {}): SettingItem => {
    const { disabled, ...rest } = extra
    return {
      id: `grid-${key}`, tab, group, label, desc, ...rest,
      control: <Switch id={`grid-${key}`} checked={checked} disabled={disabled} onCheckedChange={set} />,
    }
  }

  const texturesUsable = settings.terrainTextureEnabled && biomeTexturesAvailable()
  const gGround = ui('group.ground'), gObjects = ui('group.objects'), gTerrain = ui('group.terrainFeatures'), gEffects = ui('group.effects')
  const gGrid = ui('group.grid'), gInfo = ui('group.mapInfo'), gEditing = ui('group.editing')
  const items: SettingItem[] = [
    s('terrain-texture', t('mapGrid.mapGridSettingsDialog.terrainTexture'),
      biomeTexturesAvailable() ? tip('terrainTexture') : t('mapGrid.mapGridSettingsDialog.extractTheGameImagesDesktop'),
      settings.terrainTextureEnabled, (v) => update({ terrainTextureEnabled: v }), 'display', gGround, { disabled: !biomeTexturesAvailable() }),
    s('biome-fade', t('mapGrid.mapGridSettingsDialog.fadeBetweenBiomes'), tip('fadeBetweenBiomes'),
      settings.biomeEdgeFade, (v) => update({ biomeEdgeFade: v }), 'display', gGround, { indent: true, hidden: !texturesUsable }),
    {
      id: 'grid-terrain-opacity', tab: 'display', group: gGround, label: t('mapGrid.mapGridSettingsDialog.terrainOpacity'), desc: tip('terrainOpacity'), hidden: texturesUsable,
      control: <span className="text-xs tabular-nums text-muted-foreground">{Math.round(settings.terrainOpacity * 100)}%</span>,
      below: <Slider min={0} max={1} step={0.01} value={[settings.terrainOpacity]} onValueChange={([v]) => update({ terrainOpacity: v })} />,
    },
    s('icon-images', t('mapGrid.mapGridSettingsDialog.iconImages'), tip('iconImages'), settings.iconImagesEnabled, (v) => update({ iconImagesEnabled: v }), 'display', gObjects),
    s('always-objects', t('mapGrid.mapGridSettingsDialog.alwaysShowObjects'), t('mapGrid.mapGridSettingsDialog.alwaysShowObjectsHint'), settings.alwaysShowObjects, (v) => update({ alwaysShowObjects: v }), 'display', gObjects),
    s('rotation-numbers', t('mapGrid.mapGridSettingsDialog.rotationNumbers'), tip('rotationNumbers'), settings.rotationNumberEnabled, (v) => update({ rotationNumberEnabled: v }), 'display', gObjects),
    s('object-count', t('mapGrid.mapGridSettingsDialog.objectCountPerTile'), tip('objectCount'), settings.objectCountEnabled, (v) => update({ objectCountEnabled: v }), 'display', gObjects),
    s('show-cliffs', t('mapGrid.mapGridSettingsDialog.cliffEdges'), tip('cliffEdges'), settings.showCliffs,
      // Without cliff edges the elevation would not show at all, so turning one off brings the other back.
      // Only the switch being flipped triggers it: both can be on together when the user turns the other one on by hand.
      (v) => update(v ? { showCliffs: true } : { showCliffs: false, showElevationShading: true }), 'display', gTerrain),
    s('show-elevation', t('mapGrid.mapGridSettingsDialog.elevationShading'), tip('elevationShading'), settings.showElevationShading,
      (v) => update(v ? { showElevationShading: true } : { showElevationShading: false, showCliffs: true }), 'display', gTerrain),
    s('water-surface', t('mapGrid.mapGridSettingsDialog.waterRipplesAndSurface'), tip('waterSurface'), settings.waterSurface, (v) => update({ waterSurface: v }), 'display', gTerrain),
    s('line-feature-textures', t('mapGrid.mapGridSettingsDialog.texturedRoadsAndRivers'), tip('texturedLines'), settings.lineFeatureTextures, (v) => update({ lineFeatureTextures: v }), 'display', gTerrain),
    s('line-feature-shading', t('mapGrid.mapGridSettingsDialog.roadRiverEdgeShading'), tip('lineShading'), settings.lineFeatureShading, (v) => update({ lineFeatureShading: v }), 'display', gTerrain,
      { indent: true, hidden: settings.lineFeatureTextures }),
    s('fog-particles', t('mapGrid.mapGridSettingsDialog.fogParticles'), tip('fogParticles'), settings.fogParticles, (v) => update({ fogParticles: v }), 'display', gEffects),
    s('vfx-cache', t('mapGrid.mapGridSettingsDialog.vfxCache'), tip('vfxCache'), settings.vfxCache, (v) => update({ vfxCache: v }), 'display', gEffects, { indent: true, hidden: !settings.fogParticles }),
    s('fog-sparkle', t('mapGrid.mapGridDialog.vfxFogStars'), tip('handleIcon'), settings.fogSparkle, (v) => update({ fogSparkle: v }), 'display', gEffects, { indent: true, hidden: !settings.fogParticles }),

    s('show-lines', t('mapGrid.mapGridSettingsDialog.gridLines'), tip('gridLines'), settings.showGridLines, (v) => update({ showGridLines: v }), 'overlays', gGrid),
    s('show-numbers', t('mapGrid.mapGridSettingsDialog.gridNumbers'), tip('gridNumbers'), settings.showGridNumbers, (v) => update({ showGridNumbers: v }), 'overlays', gGrid),
    s('show-hover', t('mapGrid.mapGridSettingsDialog.gridHoverBorder'), tip('gridHover'), settings.showGridHover, (v) => update({ showGridHover: v }), 'overlays', gGrid),
    s('show-portal-links', t('mapGrid.mapGridSettingsDialog.portalLinks'), tip('portalLinks'), settings.showPortalLinks, (v) => update({ showPortalLinks: v }), 'overlays', gInfo),
    s('show-fps', t('mapGrid.mapGridSettingsDialog.showFps'), tip('showFps'), settings.showFps, (v) => update({ showFps: v }), 'overlays', gInfo),

    s('confirm-delete', t('mapGrid.mapGridSettingsDialog.confirmBeforeDeleting'), tip('confirmDelete'), settings.confirmBeforeDelete, (v) => update({ confirmBeforeDelete: v }), 'editing', gEditing),
    s('bucket-objects-boundary', t('mapGrid.mapGridSettingsDialog.terrainBucketFillStopsAt'), tip('bucketBoundary'), settings.bucketFillObjectsAsBoundary, (v) => update({ bucketFillObjectsAsBoundary: v }), 'editing', gEditing),
  ]

  const updateRange = (label: string, patch: Partial<Pick<DifficultyRange, 'min' | 'max'>>) => {
    update({ squadDifficultyRanges: settings.squadDifficultyRanges.map((r) => (r.label === label ? { ...r, ...patch } : r)) })
  }
  const updateWeight = (label: string, weight: number) => {
    update({ squadRandomWeights: settings.squadRandomWeights.map((w) => (w.label === label ? { ...w, weight } : w)) })
  }
  const totalWeight = settings.squadRandomWeights.reduce((sum, w) => sum + w.weight, 0)

  const q = query.trim().toLowerCase()
  const searching = q.length > 0
  const shown = items.filter((i) => !i.hidden && (searching ? `${i.label} ${i.desc ?? ''}`.toLowerCase().includes(q) : i.tab === tab))
  // Rows in one group are kept together, in the order the groups first appear.
  const groups = [...new Set(shown.map((i) => i.group))].map((g) => ({ title: g, rows: shown.filter((i) => i.group === g) }))
  const blockMatches = (text: string) => !searching || text.toLowerCase().includes(q)
  const showBlock = (id: TabId, text: string) => (searching ? blockMatches(text) : tab === id)

  const memory = mapSize ? estimateCanvasMegabytes(quality, mapSize.x, mapSize.z) : null
  const qualityTitle = t('mapGrid.mapGridSettingsDialog.drawingQuality')
  const bgTitle = t('mapGrid.mapGridSettingsDialog.backgroundImage')
  const weightsTitle = t('mapGrid.mapGridSettingsDialog.encounterRandomWeights')
  const rangesTitle = t('mapGrid.mapGridSettingsDialog.encounterValueRanges')
  const presetsTitle = ui('group.presets')
  const activePreset = matchingDisplayPreset(settings)

  // Every section of the tab on show (every tab while searching). Several in one tab become the sub-tabs under the main tabs.
  const sections: { key: string; title: string; render: (showTitle: boolean) => ReactNode }[] = [
    // First in Display: one pick sets all the drawing settings that cost frames (display-presets.ts).
    ...(showBlock('display', presetsTitle) ? [{
      key: 'presets', title: presetsTitle,
      render: (showTitle: boolean) => (
        <GroupCard title={showTitle ? presetsTitle : undefined}>
          <div className="space-y-2.5 p-3">
            <div role="radiogroup" aria-label={presetsTitle} className="flex gap-0.5 rounded-lg bg-muted p-[3px]">
              {DISPLAY_PRESET_IDS.map((id) => (
                <button
                  key={id} type="button" role="radio" aria-checked={activePreset === id}
                  className={cn(
                    'flex-1 rounded-md px-1 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground',
                    activePreset === id && 'bg-background font-semibold text-foreground shadow-sm',
                  )}
                  onClick={() => update(DISPLAY_PRESETS[id])}
                >
                  {tr(`mapGrid.mapGridSettingsDialog.${id}`)}
                </button>
              ))}
            </div>
            <p className="text-xs">{activePreset ? ui(`presetDesc.${activePreset}`) : ui('presetCustom')}</p>
            <p className="text-[11px] text-muted-foreground">{ui('presetsHint')}</p>
          </div>
        </GroupCard>
      ),
    }] : []),
    ...groups.map((g) => ({
      key: g.title, title: g.title,
      render: (showTitle: boolean) => (
        <GroupCard title={showTitle ? g.title : undefined}>
          {g.rows.map((i) => <SettingRow key={i.id} item={i} />)}
        </GroupCard>
      ),
    })),
    ...(showBlock('overlays', bgTitle) ? [{
      key: 'background', title: bgTitle,
      render: (showTitle: boolean) => (
        <GroupCard title={showTitle ? bgTitle : undefined}>
          <div className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <LabelWithTooltip tooltip={tip('backgroundImage')}>{bgTitle}</LabelWithTooltip>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{hasBackgroundImage ? ui('bgLoaded') : ui('bgNone')}</p>
            </div>
            <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={onLoadBackgroundImage}>
              {hasBackgroundImage ? ui('replace') : t('mapGrid.mapGridSettingsDialog.load')}
            </Button>
            {hasBackgroundImage && (
              <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs" onClick={onRemoveBackgroundImage}>
                {t('mapGrid.mapGridSettingsDialog.remove')}
              </Button>
            )}
          </div>
          {hasBackgroundImage && (
            <>
              <SettingRow item={{
                id: 'grid-bg-image-visible', tab: 'overlays', group: bgTitle, label: t('mapGrid.mapGridSettingsDialog.showBackgroundImage'),
                control: <Switch id="grid-bg-image-visible" checked={settings.backgroundImageVisible} onCheckedChange={(v) => update({ backgroundImageVisible: v })} />,
              }} />
              <div className="px-3 py-2.5">
                <SliderLine label={t('mapGrid.mapGridSettingsDialog.backgroundImageOpacity')} value={`${Math.round(settings.backgroundImageOpacity * 100)}%`}>
                  <Slider min={0} max={1} step={0.01} value={[settings.backgroundImageOpacity]} onValueChange={([v]) => update({ backgroundImageOpacity: v })} />
                </SliderLine>
              </div>
            </>
          )}
        </GroupCard>
      ),
    }] : []),
    ...(showBlock('quality', qualityTitle) ? [{
      key: 'quality', title: qualityTitle,
      // The one section of its tab, so its heading (with the tooltip) always shows.
      render: () => (
        <>
          <section className="space-y-1.5">
            <h3 className="px-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              <LabelWithTooltip tooltip={tip('drawingQuality')}>{qualityTitle}</LabelWithTooltip>
            </h3>
            <div className="space-y-2.5 rounded-lg border border-border bg-card p-3">
              <div role="radiogroup" aria-label={qualityTitle} className="flex gap-0.5 rounded-lg bg-muted p-[3px]">
                {(['low', 'medium', 'high', 'ultra', 'custom'] as const).map((id) => (
                  <button
                    key={id} type="button" role="radio" aria-checked={settings.drawQuality === id}
                    className={cn(
                      'flex-1 rounded-md px-1 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground',
                      settings.drawQuality === id && 'bg-background font-semibold text-foreground shadow-sm',
                    )}
                    onClick={() => setQualityChoice(id)}
                  >
                    {tr(`mapGrid.mapGridSettingsDialog.${id}`)}
                  </button>
                ))}
              </div>
              {memory !== null && (
                <p className="text-xs text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.canvasMemory', { mb: memory })}</p>
              )}
            </div>
          </section>

          {settings.drawQuality === 'custom' && (
            <GroupCard title={ui('group.perLayer')}>
              {layerRows.map(({ key, label }) => (
                <div key={key} className="space-y-2 px-3 py-2.5">
                  <SliderLine label={label} value={mapSize
                    ? t('mapGrid.mapGridSettingsDialog.pxPerTileNow', { px: quality[key].pxPerTile, now: layerPxPerTile(quality[key], mapSize.x, mapSize.z) })
                    : t('mapGrid.mapGridSettingsDialog.pxPerTile', { px: quality[key].pxPerTile })}>
                    <Slider
                      min={DRAW_QUALITY_LIMITS.pxPerTile.min} max={DRAW_QUALITY_LIMITS.pxPerTile.max} step={4}
                      value={[quality[key].pxPerTile]}
                      onValueChange={([v]) => updateCustom({ [key]: { ...quality[key], pxPerTile: v } as CanvasLayerQuality })}
                    />
                  </SliderLine>
                  <SliderLine small label={t('mapGrid.mapGridSettingsDialog.largestCanvasSide')} value={t('mapGrid.mapGridSettingsDialog.px', { n: quality[key].maxSide })}>
                    <Slider
                      min={DRAW_QUALITY_LIMITS.maxSide.min} max={DRAW_QUALITY_LIMITS.maxSide.max} step={512}
                      value={[quality[key].maxSide]}
                      onValueChange={([v]) => updateCustom({ [key]: { ...quality[key], maxSide: v } as CanvasLayerQuality })}
                    />
                  </SliderLine>
                </div>
              ))}
              <div className="px-3 py-2.5">
                <SliderLine label={t('mapGrid.mapGridSettingsDialog.objectIconsFrom')} value={t('mapGrid.mapGridSettingsDialog.pxPerTileOnScreen', { iconFromPx: quality.objects.iconFromPx })}>
                  <Slider
                    min={DRAW_QUALITY_LIMITS.iconFromPx.min} max={DRAW_QUALITY_LIMITS.iconFromPx.max} step={2}
                    value={[quality.objects.iconFromPx]}
                    onValueChange={([v]) => updateCustom({ objects: { ...quality.objects, iconFromPx: v } })}
                  />
                </SliderLine>
              </div>
            </GroupCard>
          )}
        </>
      ),
    }] : []),
    ...(showBlock('advanced', weightsTitle) ? [{
      key: 'weights', title: weightsTitle,
      render: (showTitle: boolean) => (
        <GroupCard title={showTitle ? weightsTitle : undefined}>
          <p className="px-3 pt-2.5 text-[11px] text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.howOftenTheEncounterTools')}</p>
          {settings.squadRandomWeights.map((w) => (
            <div key={w.label} className="flex items-center gap-2 px-3 py-1.5">
              <Label className="w-24 shrink-0 text-xs font-medium">{squadDifficultyName(w.label)}</Label>
              <Input
                type="number" min={0} value={w.weight}
                onChange={(e) => updateWeight(w.label, Math.max(0, Number(e.target.value) || 0))}
                className="h-7 w-20 text-xs"
              />
              <span className="ml-auto w-10 text-right text-xs tabular-nums text-muted-foreground">
                {totalWeight > 0 ? `${Math.round((w.weight / totalWeight) * 100)}%` : '—'}
              </span>
            </div>
          ))}
        </GroupCard>
      ),
    }] : []),
    ...(showBlock('advanced', rangesTitle) ? [{
      key: 'ranges', title: rangesTitle,
      render: (showTitle: boolean) => (
        <GroupCard title={showTitle ? rangesTitle : undefined}>
          <p className="px-3 pt-2.5 text-[11px] text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.totalArmyValueRolledFor')}</p>
          {settings.squadDifficultyRanges.map((r) => (
            <div key={r.label} className="flex items-center gap-2 px-3 py-1.5">
              <Label className="w-20 shrink-0 text-xs font-medium">{squadDifficultyName(r.label)}</Label>
              <Input
                type="number" min={0} value={r.min} title={t('mapGrid.mapGridSettingsDialog.min')}
                onChange={(e) => updateRange(r.label, { min: Math.max(0, Number(e.target.value) || 0) })}
                className="h-7 min-w-0 flex-1 text-xs"
              />
              <span className="text-xs text-muted-foreground">–</span>
              <Input
                type="number" min={0} value={r.max} title={t('mapGrid.mapGridSettingsDialog.max')}
                onChange={(e) => updateRange(r.label, { max: Math.max(0, Number(e.target.value) || 0) })}
                className="h-7 min-w-0 flex-1 text-xs"
              />
            </div>
          ))}
          <div className="px-3 py-2">
            <Button
              variant="ghost" size="sm" className="h-7 w-full text-xs"
              onClick={() => update({ squadDifficultyRanges: DEFAULT_SQUAD_DIFFICULTY_RANGES, squadRandomWeights: DEFAULT_SQUAD_RANDOM_WEIGHTS })}
            >
              {t('mapGrid.mapGridSettingsDialog.resetToDefaults')}
            </Button>
          </div>
        </GroupCard>
      ),
    }] : []),
  ]
  const nothingFound = searching && sections.length === 0
  const hasSubTabs = !searching && sections.length > 1
  const activeKey = (sections.find((x) => x.key === subTab[tab]) ?? sections[0])?.key
  const visible = hasSubTabs ? sections.filter((x) => x.key === activeKey) : sections

  return (
    <Popover onOpenChange={(open) => { if (!open) setQuery('') }}>
      <PopoverTrigger asChild>
        <ToolButton icon={<Settings />} label={t('mapGrid.mapGridSettingsDialog.mapGridSettings')} />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="z-[1100] flex w-[380px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden p-0 max-h-[min(80vh,var(--radix-popover-content-available-height))]"
        data-nodrag
      >
        <div className="space-y-3 border-b border-border bg-popover px-4 pb-3 pt-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold">{t('mapGrid.mapGridSettingsDialog.mapGridSettings')}</h2>
            <Button
              variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-xs"
              title={ui('resetAllHint')}
              onClick={() => onChange({ ...DEFAULT_MAP_GRID_SETTINGS })}
            >
              <Undo2 className="h-3 w-3" />{ui('resetAll')}
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={ui('search')}
              aria-label={ui('search')}
              className="h-8 pl-8 pr-8 text-xs"
            />
            {searching && (
              <button
                type="button" aria-label={ui('clearSearch')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                onClick={() => setQuery('')}
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          {/* While searching, results come from every tab, so the tab bar is dimmed instead of hidden to keep the layout steady. */}
          <div role="tablist" className={cn('flex gap-0.5 rounded-lg bg-muted p-[3px] transition-opacity', searching && 'pointer-events-none opacity-40')}>
            {TAB_IDS.map((id) => (
              <button
                key={id} type="button" role="tab" aria-selected={tab === id}
                className={cn(
                  'flex-1 rounded-md px-1 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground',
                  tab === id && 'bg-background font-semibold text-foreground shadow-sm',
                )}
                onClick={() => setTab(id)}
              >
                {id === 'advanced' ? t('common.generateRandomMapDialog.advanced') : ui(`tab.${id}`)}
              </button>
            ))}
          </div>
          {/* The sections of the open tab. A tab with one section has no sub-tabs. */}
          {hasSubTabs && (
            <div role="tablist" className="flex gap-0.5 rounded-lg bg-muted p-[3px]">
              {sections.map((x) => (
                <button
                  key={x.key} type="button" role="tab" aria-selected={activeKey === x.key}
                  className={cn(
                    'min-w-0 flex-1 rounded-md px-1 py-1.5 text-xs font-medium leading-tight text-muted-foreground transition-colors hover:text-foreground',
                    activeKey === x.key && 'bg-background font-semibold text-foreground shadow-sm',
                  )}
                  onClick={() => setSubTab((prev) => ({ ...prev, [tab]: x.key }))}
                >
                  {x.title}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-muted/40 p-4">
          {visible.map((x) => <div key={x.key} className="space-y-4">{x.render(!hasSubTabs)}</div>)}

          {nothingFound && (
            <p className="py-8 text-center text-xs text-muted-foreground">{ui('noResults', { q: query.trim() })}</p>
          )}
        </div>

        <p className="border-t border-border bg-popover px-4 py-2.5 text-[11px] text-muted-foreground">{ui('footer')}</p>
      </PopoverContent>
    </Popover>
  )
}
