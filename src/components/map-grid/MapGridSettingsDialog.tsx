// ─── Map Grid — display settings popover (issue #125, revised in #127) ──────
// Consolidates the tunable display knobs that previously would have needed
// one toolbar control each. Persisted as one object rather than one
// localStorage key per setting.
//
// The 1px lines between every cell are a plain on/off switch (showGridLines).

import { useState } from 'react'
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
import { Settings, ChevronDown } from '@/components/ui/icons'
import LabelWithTooltip from '@/components/map-grid/LabelWithTooltip'
import { useTranslation } from 'react-i18next'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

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
  rotationNumberEnabled: true,
  objectCountEnabled: true,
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

export default function MapGridSettingsDialog({
  settings, onChange, hasBackgroundImage, onLoadBackgroundImage, onRemoveBackgroundImage,
}: Props) {
  const { t } = useTranslation()
  const update = (patch: Partial<MapGridSettings>) => onChange({ ...settings, ...patch })
  // Not persisted — purely a "did the user open this section" UI state,
  // same as every other popover's own open/closed state.
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [customQualityOpen, setCustomQualityOpen] = useState(true)
  // Select primitives: an object built inside the selector is a new reference every call and loops the render.
  const mapSizeX = useMapContextStore((s) => s.context?.sizeX)
  const mapSizeZ = useMapContextStore((s) => s.context?.sizeZ)
  const mapSize = mapSizeX && mapSizeZ ? { x: mapSizeX, z: mapSizeZ } : null
  const quality = resolveDrawQuality(settings.drawQuality, settings.drawQualityCustom)
  const setQualityChoice = (choice: DrawQualityChoice) => {
    // Picking Custom starts from the numbers of the preset in use, with the sliders shown.
    if (choice === 'custom') setCustomQualityOpen(true)
    update(choice === 'custom' ? { drawQuality: choice, drawQualityCustom: quality } : { drawQuality: choice })
  }
  const updateCustom = (patch: Partial<DrawQuality>) => update({ drawQuality: 'custom', drawQualityCustom: { ...quality, ...patch } })
  const layerRows: { key: 'terrain' | 'cliffs' | 'lines'; label: string }[] = [
    { key: 'terrain', label: t('mapGrid.mapGridSettingsDialog.layers.terrain') },
    { key: 'cliffs', label: t('mapGrid.mapGridSettingsDialog.layers.cliffs') },
    { key: 'lines', label: t('mapGrid.mapGridSettingsDialog.layers.lines') },
  ]

  const updateRange = (label: string, patch: Partial<Pick<DifficultyRange, 'min' | 'max'>>) => {
    update({
      squadDifficultyRanges: settings.squadDifficultyRanges.map((r) => (r.label === label ? { ...r, ...patch } : r)),
    })
  }
  const updateWeight = (label: string, weight: number) => {
    update({
      squadRandomWeights: settings.squadRandomWeights.map((w) => (w.label === label ? { ...w, weight } : w)),
    })
  }
  const totalWeight = settings.squadRandomWeights.reduce((sum, w) => sum + w.weight, 0)

  return (
    <Popover>
      <PopoverTrigger asChild>
        <ToolButton icon={<Settings />} label={t('mapGrid.mapGridSettingsDialog.mapGridSettings')} />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className={`z-[1100] ${advancedOpen ? 'w-80' : 'w-64'} space-y-4 transition-[width] max-h-[min(80vh,var(--radix-popover-content-available-height))] overflow-y-auto`}
        data-nodrag
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <LabelWithTooltip htmlFor="grid-terrain-texture" tooltip={t('mapGrid.mapGridSettingsDialog.tip.terrainTexture')}>{t('mapGrid.mapGridSettingsDialog.terrainTexture')}</LabelWithTooltip>
            <Switch
              id="grid-terrain-texture"
              checked={settings.terrainTextureEnabled}
              onCheckedChange={(v) => update({ terrainTextureEnabled: v })}
              disabled={!biomeTexturesAvailable()}
            />
          </div>
          {!biomeTexturesAvailable() && (
            <p className="text-[10px] text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.extractTheGameImagesDesktop')}</p>
          )}
        </div>

        {!(settings.terrainTextureEnabled && biomeTexturesAvailable()) && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <LabelWithTooltip tooltip={t('mapGrid.mapGridSettingsDialog.tip.terrainOpacity')}>{t('mapGrid.mapGridSettingsDialog.terrainOpacity')}</LabelWithTooltip>
              <span className="text-xs text-muted-foreground">{Math.round(settings.terrainOpacity * 100)}%</span>
            </div>
            <Slider
              min={0} max={1} step={0.01}
              value={[settings.terrainOpacity]}
              onValueChange={([v]) => update({ terrainOpacity: v })}
            />
          </div>
        )}

        {/* Only drawn on the ground textures, so it has nothing to do while they are off. */}
        {settings.terrainTextureEnabled && biomeTexturesAvailable() && (
          <div className="flex items-center justify-between">
            <LabelWithTooltip htmlFor="grid-biome-fade" tooltip={t('mapGrid.mapGridSettingsDialog.tip.fadeBetweenBiomes')}>{t('mapGrid.mapGridSettingsDialog.fadeBetweenBiomes')}</LabelWithTooltip>
            <Switch
              id="grid-biome-fade"
              checked={settings.biomeEdgeFade}
              onCheckedChange={(v) => update({ biomeEdgeFade: v })}
            />
          </div>
        )}

        <div className="space-y-0.5">
          <div className="flex items-center justify-between">
            <LabelWithTooltip htmlFor="grid-always-objects" tooltip={t('mapGrid.mapGridSettingsDialog.alwaysShowObjectsHint')}>{t('mapGrid.mapGridSettingsDialog.alwaysShowObjects')}</LabelWithTooltip>
            <Switch
              id="grid-always-objects"
              checked={settings.alwaysShowObjects}
              onCheckedChange={(v) => update({ alwaysShowObjects: v })}
            />
          </div>
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-icon-images" tooltip={t('mapGrid.mapGridSettingsDialog.tip.iconImages')}>{t('mapGrid.mapGridSettingsDialog.iconImages')}</LabelWithTooltip>
          <Switch
            id="grid-icon-images"
            checked={settings.iconImagesEnabled}
            onCheckedChange={(v) => update({ iconImagesEnabled: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-fog-particles" tooltip={t('mapGrid.mapGridSettingsDialog.tip.fogParticles')}>{t('mapGrid.mapGridSettingsDialog.fogParticles')}</LabelWithTooltip>
          <Switch
            id="grid-fog-particles"
            checked={settings.fogParticles}
            onCheckedChange={(v) => update({ fogParticles: v })}
          />
        </div>

        {settings.fogParticles && (
          <div className="flex items-center justify-between">
            <LabelWithTooltip htmlFor="grid-vfx-cache" tooltip={t('mapGrid.mapGridSettingsDialog.tip.vfxCache')}>{t('mapGrid.mapGridSettingsDialog.vfxCache')}</LabelWithTooltip>
            <Switch
              id="grid-vfx-cache"
              checked={settings.vfxCache}
              onCheckedChange={(v) => update({ vfxCache: v })}
            />
          </div>
        )}

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-fps" tooltip={t('mapGrid.mapGridSettingsDialog.tip.showFps')}>{t('mapGrid.mapGridSettingsDialog.showFps')}</LabelWithTooltip>
          <Switch
            id="grid-show-fps"
            checked={settings.showFps}
            onCheckedChange={(v) => update({ showFps: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-rotation-numbers" tooltip={t('mapGrid.mapGridSettingsDialog.tip.rotationNumbers')}>{t('mapGrid.mapGridSettingsDialog.rotationNumbers')}</LabelWithTooltip>
          <Switch
            id="grid-rotation-numbers"
            checked={settings.rotationNumberEnabled}
            onCheckedChange={(v) => update({ rotationNumberEnabled: v })}
          />
        </div>

        <div className="space-y-2 rounded-md border border-border p-2">
          <div className="flex items-center justify-between">
            <LabelWithTooltip tooltip={t('mapGrid.mapGridSettingsDialog.tip.drawingQuality')}>{t('mapGrid.mapGridSettingsDialog.drawingQuality')}</LabelWithTooltip>
            <div className="flex items-center gap-1">
              {settings.drawQuality === 'custom' && (
                <button
                  type="button"
                  className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                  title={customQualityOpen ? t('mapGrid.mapGridSettingsDialog.hideTheCustomSliders') : t('mapGrid.mapGridSettingsDialog.showTheCustomSliders')}
                  aria-label={customQualityOpen ? t('mapGrid.mapGridSettingsDialog.hideTheCustomSliders') : t('mapGrid.mapGridSettingsDialog.showTheCustomSliders')}
                  aria-expanded={customQualityOpen}
                  onClick={() => setCustomQualityOpen((v) => !v)}
                >
                  <ChevronDown className={`h-3.5 w-3.5 transition-transform ${customQualityOpen ? 'rotate-180' : ''}`} />
                </button>
              )}
              <Select value={settings.drawQuality} onValueChange={(v) => setQualityChoice(v as DrawQualityChoice)}>
                <SelectTrigger className="h-6 w-auto gap-2 px-2 py-0 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent className="z-[1200]">
                  <SelectItem value="low">{t('mapGrid.mapGridSettingsDialog.low')}</SelectItem>
                  <SelectItem value="medium">{t('mapGrid.mapGridSettingsDialog.medium')}</SelectItem>
                  <SelectItem value="high">{t('mapGrid.mapGridSettingsDialog.high')}</SelectItem>
                  <SelectItem value="ultra">{t('mapGrid.mapGridSettingsDialog.ultra')}</SelectItem>
                  <SelectItem value="custom">{t('mapGrid.mapGridSettingsDialog.custom')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {mapSize && t('mapGrid.mapGridSettingsDialog.canvasMemory', { mb: estimateCanvasMegabytes(quality, mapSize.x, mapSize.z) })}
          </p>
          {settings.drawQuality === 'custom' && customQualityOpen && (
            <div className="space-y-2">
              {layerRows.map(({ key, label }) => (
                <div key={key} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs">{label}</Label>
                    <span className="text-xs text-muted-foreground">
                      {mapSize ? t('mapGrid.mapGridSettingsDialog.pxPerTileNow', { px: quality[key].pxPerTile, now: layerPxPerTile(quality[key], mapSize.x, mapSize.z) }) : t('mapGrid.mapGridSettingsDialog.pxPerTile', { px: quality[key].pxPerTile })}
                    </span>
                  </div>
                  <Slider
                    min={DRAW_QUALITY_LIMITS.pxPerTile.min} max={DRAW_QUALITY_LIMITS.pxPerTile.max} step={4}
                    value={[quality[key].pxPerTile]}
                    onValueChange={([v]) => updateCustom({ [key]: { ...quality[key], pxPerTile: v } as CanvasLayerQuality })}
                  />
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.largestCanvasSide')}</Label>
                    <span className="text-[11px] text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.px', { n: quality[key].maxSide })}</span>
                  </div>
                  <Slider
                    min={DRAW_QUALITY_LIMITS.maxSide.min} max={DRAW_QUALITY_LIMITS.maxSide.max} step={512}
                    value={[quality[key].maxSide]}
                    onValueChange={([v]) => updateCustom({ [key]: { ...quality[key], maxSide: v } as CanvasLayerQuality })}
                  />
                </div>
              ))}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">{t('mapGrid.mapGridSettingsDialog.objectIconsFrom')}</Label>
                  <span className="text-xs text-muted-foreground">{t('mapGrid.mapGridSettingsDialog.pxPerTileOnScreen', { iconFromPx: quality.objects.iconFromPx })}</span>
                </div>
                <Slider
                  min={DRAW_QUALITY_LIMITS.iconFromPx.min} max={DRAW_QUALITY_LIMITS.iconFromPx.max} step={2}
                  value={[quality.objects.iconFromPx]}
                  onValueChange={([v]) => updateCustom({ objects: { ...quality.objects, iconFromPx: v } })}
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-object-count" tooltip={t('mapGrid.mapGridSettingsDialog.tip.objectCount')}>{t('mapGrid.mapGridSettingsDialog.objectCountPerTile')}</LabelWithTooltip>
          <Switch
            id="grid-object-count"
            checked={settings.objectCountEnabled}
            onCheckedChange={(v) => update({ objectCountEnabled: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-lines" tooltip={t('mapGrid.mapGridSettingsDialog.tip.gridLines')}>{t('mapGrid.mapGridSettingsDialog.gridLines')}</LabelWithTooltip>
          <Switch
            id="grid-show-lines"
            checked={settings.showGridLines}
            onCheckedChange={(v) => update({ showGridLines: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-numbers" tooltip={t('mapGrid.mapGridSettingsDialog.tip.gridNumbers')}>{t('mapGrid.mapGridSettingsDialog.gridNumbers')}</LabelWithTooltip>
          <Switch
              id="grid-show-numbers"
              checked={settings.showGridNumbers}
              onCheckedChange={(v) => update({ showGridNumbers: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-portal-links" tooltip={t('mapGrid.mapGridSettingsDialog.tip.portalLinks')}>{t('mapGrid.mapGridSettingsDialog.portalLinks')}</LabelWithTooltip>
          <Switch
              id="grid-show-portal-links"
              checked={settings.showPortalLinks}
              onCheckedChange={(v) => update({ showPortalLinks: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-hover" tooltip={t('mapGrid.mapGridSettingsDialog.tip.gridHover')}>{t('mapGrid.mapGridSettingsDialog.gridHoverBorder')}</LabelWithTooltip>
          <Switch
              id="grid-show-hover"
              checked={settings.showGridHover}
              onCheckedChange={(v) => update({ showGridHover: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-elevation" tooltip={t('mapGrid.mapGridSettingsDialog.tip.elevationShading')}>{t('mapGrid.mapGridSettingsDialog.elevationShading')}</LabelWithTooltip>
          <Switch
              id="grid-show-elevation"
              checked={settings.showElevationShading}
              // Without cliff edges the elevation would not show at all, so turning shading off brings the cliffs back (and the reverse below).
              // Only the switch being flipped triggers it: both can be on together when the user turns the other one on by hand.
              onCheckedChange={(v) => update(v ? { showElevationShading: true } : { showElevationShading: false, showCliffs: true })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-show-cliffs" tooltip={t('mapGrid.mapGridSettingsDialog.tip.cliffEdges')}>{t('mapGrid.mapGridSettingsDialog.cliffEdges')}</LabelWithTooltip>
          <Switch
              id="grid-show-cliffs"
              checked={settings.showCliffs}
              onCheckedChange={(v) => update(v ? { showCliffs: true } : { showCliffs: false, showElevationShading: true })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-line-feature-textures" tooltip={t('mapGrid.mapGridSettingsDialog.tip.texturedLines')}>{t('mapGrid.mapGridSettingsDialog.texturedRoadsAndRivers')}</LabelWithTooltip>
          <Switch
              id="grid-line-feature-textures"
              checked={settings.lineFeatureTextures}
              onCheckedChange={(v) => update({ lineFeatureTextures: v })}
          />
        </div>

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-water-surface" tooltip={t('mapGrid.mapGridSettingsDialog.tip.waterSurface')}>{t('mapGrid.mapGridSettingsDialog.waterRipplesAndSurface')}</LabelWithTooltip>
          <Switch
              id="grid-water-surface"
              checked={settings.waterSurface}
              onCheckedChange={(v) => update({ waterSurface: v })}
          />
        </div>

        {!settings.lineFeatureTextures && (
          <div className="flex items-center justify-between">
            <LabelWithTooltip htmlFor="grid-line-feature-shading" tooltip={t('mapGrid.mapGridSettingsDialog.tip.lineShading')}>{t('mapGrid.mapGridSettingsDialog.roadRiverEdgeShading')}</LabelWithTooltip>
            <Switch
                id="grid-line-feature-shading"
                checked={settings.lineFeatureShading}
                onCheckedChange={(v) => update({ lineFeatureShading: v })}
            />
          </div>
        )}

        <div className="flex items-center justify-between">
          <LabelWithTooltip htmlFor="grid-confirm-delete" tooltip={t('mapGrid.mapGridSettingsDialog.tip.confirmDelete')}>{t('mapGrid.mapGridSettingsDialog.confirmBeforeDeleting')}</LabelWithTooltip>
          <Switch
            id="grid-confirm-delete"
            checked={settings.confirmBeforeDelete}
            onCheckedChange={(v) => update({ confirmBeforeDelete: v })}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <LabelWithTooltip tooltip={t('mapGrid.mapGridSettingsDialog.tip.backgroundImage')}>{t('mapGrid.mapGridSettingsDialog.backgroundImage')}</LabelWithTooltip>
            <Button
              variant="outline"
              size="sm"
              className="h-6 text-xs px-2"
              onClick={hasBackgroundImage ? onRemoveBackgroundImage : onLoadBackgroundImage}
            >
              {hasBackgroundImage ? t('mapGrid.mapGridSettingsDialog.remove') : t('mapGrid.mapGridSettingsDialog.load')}
            </Button>
          </div>

          {hasBackgroundImage && (
            <>
              <div className="flex items-center justify-between">
                <Label htmlFor="grid-bg-image-visible" className="text-xs cursor-pointer">{t('mapGrid.mapGridSettingsDialog.showBackgroundImage')}</Label>
                <Switch
                  id="grid-bg-image-visible"
                  checked={settings.backgroundImageVisible}
                  onCheckedChange={(v) => update({ backgroundImageVisible: v })}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">{t('mapGrid.mapGridSettingsDialog.backgroundImageOpacity')}</Label>
                  <span className="text-xs text-muted-foreground">{Math.round(settings.backgroundImageOpacity * 100)}%</span>
                </div>
                <Slider
                  min={0} max={1} step={0.01}
                  value={[settings.backgroundImageOpacity]}
                  onValueChange={([v]) => update({ backgroundImageOpacity: v })}
                />
              </div>
            </>
          )}
        </div>

        <div className="pt-1 border-t border-border">
          <Button
            variant="secondary"
            size="sm"
            className="w-full h-7 text-xs justify-between mt-3"
            onClick={() => setAdvancedOpen((v) => !v)}
          >
            {t('common.generateRandomMapDialog.advanced')}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${advancedOpen ? 'rotate-180' : ''}`} />
          </Button>

          {advancedOpen && (
            <div className="space-y-4 pt-3">
              <div className="flex items-center justify-between">
                <LabelWithTooltip htmlFor="grid-bucket-objects-boundary" tooltip={t('mapGrid.mapGridSettingsDialog.tip.bucketBoundary')}>{t('mapGrid.mapGridSettingsDialog.terrainBucketFillStopsAt')}</LabelWithTooltip>
                <Switch
                    id="grid-bucket-objects-boundary"
                    checked={settings.bucketFillObjectsAsBoundary}
                    onCheckedChange={(v) => update({ bucketFillObjectsAsBoundary: v })}
                />
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {t('mapGrid.mapGridSettingsDialog.encounterRandomWeights')}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t('mapGrid.mapGridSettingsDialog.howOftenTheEncounterTools')}
                </p>
                {settings.squadRandomWeights.map((w) => (
                  <div key={w.label} className="flex items-center gap-2">
                    <Label className="text-xs w-20 shrink-0">{squadDifficultyName(w.label)}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={w.weight}
                      onChange={(e) => updateWeight(w.label, Math.max(0, Number(e.target.value) || 0))}
                      className="h-7 text-xs w-16"
                    />
                    <span className="text-xs text-muted-foreground w-10 text-right">
                      {totalWeight > 0 ? `${Math.round((w.weight / totalWeight) * 100)}%` : '—'}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  {t('mapGrid.mapGridSettingsDialog.encounterValueRanges')}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {t('mapGrid.mapGridSettingsDialog.totalArmyValueRolledFor')}
                </p>
                {settings.squadDifficultyRanges.map((r) => (
                  <div key={r.label} className="flex items-center gap-2">
                    <Label className="text-xs w-16 shrink-0">{squadDifficultyName(r.label)}</Label>
                    <Input
                      type="number"
                      min={0}
                      value={r.min}
                      title={t('mapGrid.mapGridSettingsDialog.min')}
                      onChange={(e) => updateRange(r.label, { min: Math.max(0, Number(e.target.value) || 0) })}
                      className="h-7 text-xs w-20"
                    />
                    <span className="text-xs text-muted-foreground">–</span>
                    <Input
                      type="number"
                      min={0}
                      value={r.max}
                      title={t('mapGrid.mapGridSettingsDialog.max')}
                      onChange={(e) => updateRange(r.label, { max: Math.max(0, Number(e.target.value) || 0) })}
                      className="h-7 text-xs w-20"
                    />
                  </div>
                ))}
              </div>

              <Button
                variant="ghost"
                size="sm"
                className="w-full h-6 text-xs"
                onClick={() => update({ squadDifficultyRanges: DEFAULT_SQUAD_DIFFICULTY_RANGES, squadRandomWeights: DEFAULT_SQUAD_RANDOM_WEIGHTS })}
              >
                {t('mapGrid.mapGridSettingsDialog.resetToDefaults')}
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
