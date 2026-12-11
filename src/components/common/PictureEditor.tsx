// ─── The picture half of the map-from-image window ────────────────────────────────────────────────────────────────────────────────────────
// usePictureSession holds the picture (shrunk to a working size), the sea picks, the layer of fills painted over it and the undo steps. PictureSettings is the right-hand card (name, size,
// ground or what to paint as, the tile result); PictureEditor is the canvas card with its tools: pick the sea, fill a shape (found by colour, gaps in its outline closed), brush, place a city.
// Nothing leaves the computer from here.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { Button } from '@/components/ui/button'
import { Check, Circle, Droplets, Building2, Map as MapIcon, Maximize2, Minimize2, Minus, Paintbrush, Plus, Sparkles, SquareDashed, Undo2, Upload, Wand2, ArrowRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import MapSizeSelects from '@/components/common/MapSizeSelects'
import { biomeName } from '@/lib/map-grid/terrain-names'
import { BIOME_BASE_COLORS, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { decodeImageToRgba, imageMimeType } from '@/lib/map-grid/image-decode'
import { DEFAULT_SEA_TOLERANCE, reduceToLandWater, suggestSeaColour, type LandWaterMask, type Rgb } from '@/lib/map-grid/image-reduce'
import { PAINT_CATEGORIES, applyMask, autoFillLayer, cityRadius, cityToolCategory, contourPixels, discAt, isCityCategory, isPlayerCityCategory, nextPlayerCityCategory, regionAt, removeCityAt, shrinkRgba } from '@/lib/map-grid/image-fill'
import { closestMapSize, DEFAULT_MAP_SIZE, parseSizeKey, presetKey } from '@/lib/map-size'
import { openImageFile } from '@/lib/native-fs'

export type PickTool = 'sea' | 'addSea' | 'land' | 'fill' | 'brush' | 'city' | 'rect' | 'ellipse'
const BIOME_ORDER: BiomeId[] = [1, 2, 3, 4, 5, 6, 7]
const WORKING_PX = 1024
const REDUCE_DEBOUNCE_MS = 150
const UNDO_STEPS = 20
const css = (c: Rgb) => `rgb(${c[0]},${c[1]},${c[2]})`
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

/** What each category looks like over the picture (the biomes in their own colours; the legend's flat colours are only for the reader). */
function displayColour(id: number): Rgb {
  const c = PAINT_CATEGORIES.find((x) => x.id === id)!
  if (c.meaning.kind === 'biome') return hex(BIOME_BASE_COLORS[c.meaning.biomeId])
  if (c.meaning.kind === 'water') return [30, 110, 230]
  if (c.meaning.kind === 'forest') return [20, 110, 30]
  if (c.meaning.kind === 'mountain') return [140, 140, 150]
  return c.legend
}

/** The blank canvas: an empty sea this many pixels square; land is whatever is painted on it. */
const BLANK_PX = 512
/** The canvas of a blank map: its longer side is BLANK_PX and its shape is the map's. */
function blankDims(sizeX: number, sizeZ: number): { w: number; h: number } {
  return sizeX >= sizeZ ? { w: BLANK_PX, h: Math.max(8, Math.round((BLANK_PX * sizeZ) / sizeX)) } : { w: Math.max(8, Math.round((BLANK_PX * sizeX) / sizeZ)), h: BLANK_PX }
}
const BLANK_SEA: Rgb = [30, 110, 230]

/** A blank canvas drawn from its layer: the sea colour where nothing is painted, each category's own colour elsewhere, so the shape finder works on what was painted. */
function composite(width: number, height: number, layer: Uint8Array): { width: number; height: number; rgba: Uint8ClampedArray } {
  const table = new Map<number, Rgb>()
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < layer.length; i++) {
    const id = layer[i]
    let c: Rgb = BLANK_SEA
    if (id) { c = table.get(id) ?? displayColour(id); table.set(id, c) }
    const o = i * 4
    rgba[o] = c[0]; rgba[o + 1] = c[1]; rgba[o + 2] = c[2]; rgba[o + 3] = 255
  }
  return { width, height, rgba }
}

/** The size that fits the picture: 128 wide, and half as high for a picture twice as wide as it is high. */
function sizeKeyFor(width: number, height: number): string {
  return presetKey(closestMapSize(128, width >= height * 1.6 ? 64 : 128))
}

export function usePictureSession() {
  const [file, setFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null)
  const [baseImage, setBaseImage] = useState<{ width: number; height: number; rgba: Uint8ClampedArray } | null>(null)
  const [blank, setBlank] = useState(false)
  const [pictureUrl, setPictureUrl] = useState<string | null>(null)
  const [mapName, setMapName] = useState('New Map')
  const [sizeKey, setSizeKey] = useState(presetKey(DEFAULT_MAP_SIZE))
  const [baseBiome, setBaseBiome] = useState<BiomeId>(1)
  const [seaColours, setSeaColours] = useState<Rgb[]>([])
  const [landColours, setLandColours] = useState<Rgb[]>([])
  const [tolerance, setTolerance] = useState(DEFAULT_SEA_TOLERANCE)
  const [tool, setToolRaw] = useState<PickTool>('sea')
  const [category, setCategory] = useState(2)
  const [fillTolerance, setFillTolerance] = useState(40)
  const [gap, setGap] = useState(1)
  const [brush, setBrush] = useState(6)
  const [layer, setLayer] = useState<Uint8Array | null>(null)
  const [undo, setUndo] = useState<Uint8Array[]>([])
  const [error, setError] = useState<string | null>(null)
  const [mask, setMask] = useState<LandWaterMask | null>(null)
  const size = parseSizeKey(sizeKey) ?? DEFAULT_MAP_SIZE
  const sizeRef = useRef(size)
  sizeRef.current = size
  // A blank canvas shows what was painted on it; a picture stays as it is.
  const image = useMemo(() => (blank && baseImage && layer ? composite(baseImage.width, baseImage.height, layer) : baseImage), [blank, baseImage, layer])

  const pick = useCallback(async () => {
    setError(null)
    try {
      const picked = await openImageFile()
      if (!picked) return
      const decoded = await decodeImageToRgba(picked.buffer)
      const working = shrinkRgba(decoded.width, decoded.height, decoded.rgba, WORKING_PX)
      setFile({ name: picked.name, buffer: picked.buffer })
      setBaseImage(working)
      setBlank(false)
      setPictureUrl((old) => { if (old) URL.revokeObjectURL(old); return URL.createObjectURL(new Blob([picked.buffer], { type: imageMimeType(picked.name) })) })
      setSeaColours([suggestSeaColour(working.width, working.height, working.rgba)])
      setLandColours([])
      setLayer(new Uint8Array(working.width * working.height))
      undoRef.current = []
      setUndo([])
      setSizeKey(sizeKeyFor(decoded.width, decoded.height))
      setTool('sea')
      setMapName((n) => (n === 'New Map' ? picked.name.replace(/\.[^.]+$/, '') || n : n))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    if (!blank || !baseImage || !layerRef.current) return
    const { w, h } = blankDims(size.sizeX, size.sizeZ)
    if (w === baseImage.width && h === baseImage.height) return
    const old = layerRef.current
    const next = new Uint8Array(w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) next[y * w + x] = old[Math.min(baseImage.height - 1, Math.floor((y * baseImage.height) / h)) * baseImage.width + Math.min(baseImage.width - 1, Math.floor((x * baseImage.width) / w))]
    undoRef.current = []
    setUndo([])
    layerRef.current = next
    setBaseImage({ width: w, height: h, rgba: new Uint8ClampedArray(w * h * 4) })
    setLayer(next)
  }, [blank, baseImage, size.sizeX, size.sizeZ])

  /** No picture: an empty sea to paint land on (a square map size, as fills need). */
  const startBlank = useCallback(() => {
    setError(null)
    setFile(null)
    setPictureUrl((old) => { if (old) URL.revokeObjectURL(old); return null })
    const { w, h } = blankDims(sizeRef.current.sizeX, sizeRef.current.sizeZ)
    setBaseImage({ width: w, height: h, rgba: new Uint8ClampedArray(w * h * 4) })
    setBlank(true)
    setSeaColours([BLANK_SEA])
    setLandColours([])
    setLayer(new Uint8Array(w * h))
    undoRef.current = []
    setUndo([])
    setAutoInfo(null)
    setToolRaw('brush')
    setCategory(2)
  }, [])

  /** Back to "no picture yet" (the Upload tab after painting on a blank map). */
  const showUpload = useCallback(() => {
    setError(null)
    setFile(null)
    setPictureUrl((old) => { if (old) URL.revokeObjectURL(old); return null })
    setBaseImage(null)
    setBlank(false)
    setSeaColours([])
    setLandColours([])
    setLayer(null)
    undoRef.current = []
    setUndo([])
    setAutoInfo(null)
    setToolRaw('sea')
  }, [])

  useEffect(() => () => { if (pictureUrl) URL.revokeObjectURL(pictureUrl) }, [pictureUrl])

  // The reduced result follows the picks after a short pause, so dragging the slider stays smooth.
  useEffect(() => {
    if (!image || seaColours.length === 0) { setMask(null); return }
    const id = window.setTimeout(() => {
      setMask(reduceToLandWater(image.width, image.height, image.rgba, { seaColours, landColours, seaTolerance: tolerance }, size.sizeX, size.sizeZ))
    }, REDUCE_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [image, seaColours, landColours, tolerance, size.sizeX, size.sizeZ])

  // The layer and its undo steps live in refs too, so strokes that arrive faster than a render each build on the last one, and undo is not a side effect inside a state updater.
  const layerRef = useRef<Uint8Array | null>(null)
  const undoRef = useRef<Uint8Array[]>([])
  layerRef.current = layer
  /** A change to the layer is one undo step. */
  const edit = useCallback((change: (next: Uint8Array) => void, step = true) => {
    const current = layerRef.current
    if (!current) return
    const next = current.slice()
    change(next)
    if (step) { undoRef.current = [...undoRef.current.slice(-(UNDO_STEPS - 1)), current]; setUndo(undoRef.current) }
    layerRef.current = next
    setLayer(next)
  }, [])
  const undoLast = useCallback(() => {
    const prev = undoRef.current[undoRef.current.length - 1]
    if (!prev) return
    undoRef.current = undoRef.current.slice(0, -1)
    setUndo(undoRef.current)
    layerRef.current = prev
    setLayer(prev)
  }, [])
  const clearFills = useCallback(() => edit((n) => n.fill(0)), [edit])
  const [autoInfo, setAutoInfo] = useState<{ mode: 'legend' | 'guess'; cities: number } | null>(null)
  /** A first guess for the whole picture, one undo step; land and water stay the sea picks'. */
  const autoFill = useCallback(() => {
    if (!image || !mask) return
    const { sizeX, sizeZ } = mask
    const isWater = (i: number): boolean => {
      const x = i % image.width
      const y = Math.floor(i / image.width)
      return mask.water[(sizeZ - 1 - Math.floor((y * sizeZ) / image.height)) * sizeX + Math.floor((x * sizeX) / image.width)] === 1
    }
    const result = autoFillLayer({ width: image.width, height: image.height, rgba: image.rgba, isWater, mapSizeX: sizeX })
    edit((next) => next.set(result.layer))
    setAutoInfo({ mode: result.mode, cities: result.cities })
  }, [image, mask, edit])
  const painted = useMemo(() => !!layer && layer.some((v) => v !== 0), [layer])
  /** The city tool starts on the next player that has no city yet. */
  const setTool = useCallback((next: PickTool) => {
    setToolRaw(next)
    if (next === 'city') setCategory(cityToolCategory(layerRef.current))
  }, [])

  return {
    file, image, blank, startBlank, showUpload, pictureUrl, mapName, setMapName, sizeKey, setSizeKey, size, baseBiome, setBaseBiome, seaColours, setSeaColours, landColours, setLandColours, tolerance, setTolerance,
    tool, setTool, category, setCategory, fillTolerance, setFillTolerance, gap, setGap, brush, setBrush, layer, edit, undo, undoLast, clearFills, autoFill, autoInfo, painted, error, setError, mask, pick,
  }
}

export type PictureSession = ReturnType<typeof usePictureSession>

const K = 'common.mapFromImageDialog'
const CARD = 'rounded-2xl border border-border bg-card p-5'
const H2 = 'text-2xl font-bold tracking-tight text-foreground'
const chipCls = (on: boolean) => cn('inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors', on ? 'border-primary/50 bg-accent text-accent-foreground' : 'border-border bg-card hover:bg-accent/50')

function catLabelOf(id: number, t: TFunction): string {
  const c = PAINT_CATEGORIES.find((x) => x.id === id)!
  if (c.meaning.kind === 'biome') return biomeName(c.meaning.biomeId)
  if (c.meaning.kind === 'water') return t(`${K}.catWater`)
  if (c.meaning.kind === 'forest') return t(`${K}.catForest`)
  if (c.meaning.kind === 'mountain') return t(`${K}.catMountain`)
  if (c.meaning.kind !== 'city') return ''
  return c.meaning.owner === 'neutral' ? t(`${K}.neutral`) : t(`${K}.playerN`, { n: c.meaning.owner ?? 1 })
}
const swatch = (colour: Rgb) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-border/50" style={{ backgroundColor: css(colour) }} />

/** The right-hand card: name, size, ground or what to paint as, the tile result, and the way into the plan. */
export function PictureSettings({ p, disabled, plan }: { p: PictureSession; disabled?: boolean; plan: { summary: string | null; onOpen: () => void } }) {
  const { t } = useTranslation()
  const { tool, category, brush, fillTolerance, gap } = p
  const previewRef = useRef<HTMLCanvasElement>(null)
  // Collapsed, only the tile result (larger) and the way into the plan stay.
  const [collapsed, setCollapsed] = useState(false)
  // Which city categories have a city on the canvas: the city chips show a check for those, not for the selected one.
  const placedCities = useMemo(() => {
    const ids = new Set<number>()
    if (p.layer) for (let i = 0; i < p.layer.length; i++) if (isCityCategory(p.layer[i])) ids.add(p.layer[i])
    return ids
  }, [p.layer])
  const paintTool = tool === 'fill' || tool === 'brush' || tool === 'city' || tool === 'rect' || tool === 'ellipse'
  const landCats = PAINT_CATEGORIES.filter((c) => c.meaning.kind !== 'city')
  const cityCats = PAINT_CATEGORIES.filter((c) => c.meaning.kind === 'city')
  const label = (text: string, value?: string) => <div className="flex items-baseline justify-between gap-2"><Label className="text-sm font-semibold">{text}</Label>{value && <span className="text-xs font-semibold text-primary">{value}</span>}</div>

  // The reduced land and water, small.
  useEffect(() => {
    const canvas = previewRef.current
    const mask = p.mask
    if (!canvas || !mask) return
    canvas.width = mask.sizeX
    canvas.height = mask.sizeZ
    const data = new ImageData(mask.sizeX, mask.sizeZ)
    const [land, sea] = [[106, 150, 96], [168, 205, 224]]
    for (let z = 0; z < mask.sizeZ; z++) {
      for (let x = 0; x < mask.sizeX; x++) {
        const c = mask.water[z * mask.sizeX + x] ? sea : land
        const o = ((mask.sizeZ - 1 - z) * mask.sizeX + x) * 4
        data.data[o] = c[0]; data.data[o + 1] = c[1]; data.data[o + 2] = c[2]; data.data[o + 3] = 255
      }
    }
    canvas.getContext('2d')?.putImageData(data, 0, 0)
  }, [p.mask])

  return (
    <section className={cn(CARD, 'flex min-w-0 flex-col gap-4 self-start')}>
      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className={H2}>{t(`${K}.settingsTitle`)}</h2>
          <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 bg-card text-xs" aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)}>
            {t(collapsed ? `${K}.expandSettings` : `${K}.collapseSettings`)}
          </Button>
        </div>
        {!collapsed && <p className="mt-1 text-sm text-muted-foreground">{t(p.blank ? `${K}.paintSettingsIntro` : `${K}.settingsIntro`)}</p>}
      </div>

      {!collapsed && <>
      <div className="space-y-1.5">
        <Label htmlFor="ai-map-name" className="text-sm font-semibold">{t('shared.mapName')}</Label>
        <Input id="ai-map-name" value={p.mapName} onChange={(e) => p.setMapName(e.target.value)} className="h-9 bg-muted/40 text-sm" disabled={disabled} />
      </div>
      <MapSizeSelects sizeKey={p.sizeKey} onChange={p.setSizeKey} disabled={disabled} />

      {p.file && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{p.file.name}</p>
            <p className="text-xs text-muted-foreground">{t(`${K}.referenceStays`, { size: `${p.image?.width}×${p.image?.height}` })}</p>
          </div>
          <Button type="button" size="sm" variant="outline" className="h-8 shrink-0 bg-card" onClick={() => void p.pick()} disabled={disabled}>{t(`${K}.replace`)}</Button>
        </div>
      )}

      {!p.blank && p.image && (
        <div className="space-y-2">
          {label(t(`${K}.landBiome`))}
          <div className="flex flex-wrap gap-1.5">
            {BIOME_ORDER.map((b) => (
              <button key={b} type="button" aria-pressed={p.baseBiome === b} onClick={() => p.setBaseBiome(b)} className={chipCls(p.baseBiome === b)}>
                <span className="inline-block h-2.5 w-2.5 rounded-full border border-border/50" style={{ backgroundColor: BIOME_BASE_COLORS[b] }} />
                {biomeName(b)}
                {p.baseBiome === b && <Check className="h-3 w-3" />}
              </button>
            ))}
          </div>
        </div>
      )}

      {p.image && paintTool && (
        <div className="space-y-2">
          {label(t(`${K}.paintAs`))}
          <div className="flex flex-wrap gap-1.5">
            {(tool === 'city' ? cityCats : landCats).map((c) => (
              <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => p.setCategory(c.id)} className={chipCls(category === c.id)}>
                {swatch(displayColour(c.id))}
                {catLabelOf(c.id, t)}
                {/* Always laid out, so a chip keeps the same width with or without its check. */}
                <Check className={cn('h-3 w-3', !(tool === 'city' ? placedCities.has(c.id) : category === c.id) && 'invisible')} />
              </button>
            ))}
          </div>
          {tool === 'city' && <p className="text-xs text-muted-foreground">{t(`${K}.cityHint`)}</p>}
          {tool === 'fill' && (
            <div className="space-y-2 pt-1">
              <Label className="text-xs">{t(`${K}.fillTolerance`, { value: fillTolerance })}</Label>
              <Slider min={5} max={120} step={5} value={[fillTolerance]} onValueChange={([v]) => p.setFillTolerance(v)} />
              <Label className="text-xs">{t(`${K}.fillGap`, { value: gap })}</Label>
              <Slider min={0} max={4} step={1} value={[gap]} onValueChange={([v]) => p.setGap(v)} />
              <p className="text-xs text-muted-foreground">{t(`${K}.fillHint`)}</p>
            </div>
          )}
          {tool === 'brush' && (
            <div className="space-y-2 pt-1">
              {label(t(`${K}.brushLabel`), String(brush))}
              <Slider min={1} max={40} step={1} value={[brush]} onValueChange={([v]) => p.setBrush(v)} />
            </div>
          )}
        </div>
      )}

      </>}

      {/* Stays when the settings are collapsed, so the tolerance can still be tweaked next to the tile result. */}
      {p.image && !paintTool && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">{t(`${K}.seaColours`)}</span>
            {p.seaColours.map((c, i) => <button key={i} type="button" title={t(`${K}.removeColour`)} onClick={() => p.setSeaColours((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : l))} className="h-4 w-4 rounded border border-border" style={{ backgroundColor: css(c) }} />)}
            {p.landColours.length > 0 && <span className="ml-3 text-muted-foreground">{t(`${K}.landColours`)}</span>}
            {p.landColours.map((c, i) => <button key={i} type="button" title={t(`${K}.removeColour`)} onClick={() => p.setLandColours((l) => l.filter((_, j) => j !== i))} className="h-4 w-4 rounded border border-border" style={{ backgroundColor: css(c) }} />)}
          </div>
          <Label className="text-xs">{t(`${K}.tolerance`, { value: p.tolerance })}</Label>
          <Slider min={10} max={200} step={5} value={[p.tolerance]} onValueChange={([v]) => p.setTolerance(v)} />
          <p className="text-xs text-muted-foreground">{t(`${K}.toleranceHint`)}</p>
        </div>
      )}

      {!collapsed && p.autoInfo && <p className="text-xs text-muted-foreground">{t(p.autoInfo.mode === 'legend' ? `${K}.autoDoneLegend` : `${K}.autoDoneGuess`, { cities: p.autoInfo.cities })}</p>}

      {p.mask && (
        <div className={cn('rounded-xl border border-primary/20 bg-accent/60 p-3', collapsed ? 'space-y-3' : 'flex items-center gap-3')}>
          <canvas ref={previewRef} className={cn('rounded-md border border-border', collapsed ? 'mx-auto block w-full' : 'shrink-0')} style={collapsed ? { aspectRatio: `${p.size.sizeX} / ${p.size.sizeZ}`, maxHeight: 'calc(100vh - 560px)', imageRendering: 'pixelated' } : { width: 70, height: Math.round((70 * p.size.sizeZ) / p.size.sizeX), imageRendering: 'pixelated' }} />
          <div className="text-sm">
            <p className="font-semibold">{t(`${K}.tileResult`)}</p>
            {/* Collapsed: both figures on one line, each pinned to its own side so a changing value never moves the other. */}
            <div className={collapsed ? 'relative h-5' : undefined}>
              <p className={cn('text-muted-foreground', collapsed && 'absolute left-0 top-0 whitespace-nowrap')}>{t(`${K}.tilesLine`, { size: `${p.mask.sizeX} × ${p.mask.sizeZ}` })}</p>
              <p className={cn('text-muted-foreground', collapsed && 'absolute right-0 top-0 whitespace-nowrap')}>{t(`${K}.waterLandLine`, { water: Math.round(p.mask.stats.waterPct * 10) / 10, land: Math.round((100 - p.mask.stats.waterPct) * 10) / 10 })}</p>
            </div>
          </div>
        </div>
      )}
      {p.error && <p className="text-sm text-destructive">{p.error}</p>}

      <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">{t(`${K}.planZones`)}</p>
          <p className="truncate text-xs text-muted-foreground">{plan.summary ?? t(`${K}.planZonesHint`)}</p>
        </div>
        <button type="button" onClick={plan.onOpen} disabled={disabled} className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline">
          {t(plan.summary ? `${K}.reviewPlan` : `${K}.openBrief`)}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </section>
  )
}

/** The left-hand card: the picture or the blank canvas with its tools. */
export function PictureEditor({ p, disabled, expanded, onToggleExpand }: { p: PictureSession; disabled?: boolean; expanded?: boolean; onToggleExpand?: () => void }) {
  const { t } = useTranslation()
  const { image, layer, tool, category, fillTolerance, gap, brush } = p
  const viewRef = useRef<HTMLCanvasElement>(null)
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [outline, setOutline] = useState<number[]>([])
  const stroke = useRef(false)
  const shapeStart = useRef<{ x: number; y: number } | null>(null)
  const [shape, setShape] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  const clampZoom = (z: number) => Math.min(8, Math.max(1, z))
  // Zoom keeps the point under the pointer (or the middle of the view) where it is.
  const zoomTo = useCallback((next: number, clientX?: number, clientY?: number) => {
    const el = scrollRef.current
    if (!el) { setZoom(clampZoom(next)); return }
    const rect = el.getBoundingClientRect()
    const px = (clientX ?? rect.left + rect.width / 2) - rect.left
    const py = (clientY ?? rect.top + rect.height / 2) - rect.top
    const fx = (el.scrollLeft + px) / el.scrollWidth
    const fy = (el.scrollTop + py) / el.scrollHeight
    setZoom(clampZoom(next))
    requestAnimationFrame(() => { el.scrollLeft = fx * el.scrollWidth - px; el.scrollTop = fy * el.scrollHeight - py })
  }, [])
  // The size of the scroll area, so the picture at zoom 1 fits whole inside it.
  const hasImage = !!image
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasImage])
  // The wheel zooms the picture; the listener is not passive so the page does not scroll or zoom too.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomTo(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [image, zoom, zoomTo])

  // The picture itself, drawn once per image into a canvas of its own.
  useEffect(() => {
    if (!image) { baseRef.current = null; return }
    const c = document.createElement('canvas')
    c.width = image.width
    c.height = image.height
    c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.width, image.height), 0, 0)
    baseRef.current = c
  }, [image])

  // The fills, drawn as translucent colour over it.
  useEffect(() => {
    if (!image || !layer) { overlayRef.current = null; return }
    const c = document.createElement('canvas')
    c.width = image.width
    c.height = image.height
    const data = new ImageData(image.width, image.height)
    const colours = new Map<number, Rgb>()
    for (let i = 0; i < layer.length; i++) {
      const id = layer[i]
      if (!id) continue
      let col = colours.get(id)
      if (!col) { col = displayColour(id); colours.set(id, col) }
      const o = i * 4
      data.data[o] = col[0]; data.data[o + 1] = col[1]; data.data[o + 2] = col[2]; data.data[o + 3] = 160
    }
    c.getContext('2d')?.putImageData(data, 0, 0)
    overlayRef.current = c
  }, [image, layer])

  // Redraw: picture, fills, then the traced outline of the shape under the pointer.
  useEffect(() => {
    const view = viewRef.current
    if (!view || !image || !baseRef.current) return
    view.width = image.width
    view.height = image.height
    const ctx = view.getContext('2d')
    if (!ctx) return
    ctx.drawImage(baseRef.current, 0, 0)
    if (overlayRef.current && !p.blank) ctx.drawImage(overlayRef.current, 0, 0)
    if (outline.length > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.95)'
      for (const i of outline) ctx.fillRect(i % image.width, Math.floor(i / image.width), 1, 1)
    }
    if (hover && (tool === 'brush' || tool === 'city')) {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'
      ctx.lineWidth = Math.max(1, image.width / 400)
      ctx.beginPath()
      ctx.arc(hover.x, hover.y, tool === 'brush' ? brush : cityRadius(image.width, p.size.sizeX), 0, Math.PI * 2)
      ctx.stroke()
    }
    if (shape) {
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'
      ctx.lineWidth = Math.max(1, image.width / 400)
      ctx.beginPath()
      if (tool === 'rect') ctx.rect(shape.x0, shape.y0, shape.x1 - shape.x0, shape.y1 - shape.y0)
      else ctx.ellipse((shape.x0 + shape.x1) / 2, (shape.y0 + shape.y1) / 2, Math.abs(shape.x1 - shape.x0) / 2, Math.abs(shape.y1 - shape.y0) / 2, 0, 0, Math.PI * 2)
      ctx.stroke()
    }
  }, [image, layer, outline, hover, tool, brush, shape, p.blank, p.size.sizeX])

  // The shape under the pointer, found a moment after it stops (a 1024 px picture takes a few tens of ms).
  useEffect(() => {
    if (tool !== 'fill' || !hover || !image) { setOutline([]); return }
    const id = window.setTimeout(() => {
      const region = regionAt(image.width, image.height, image.rgba, Math.floor(hover.x), Math.floor(hover.y), { tolerance: fillTolerance, gap })
      setOutline(contourPixels(region, image.width, image.height))
    }, 60)
    return () => window.clearTimeout(id)
  }, [tool, hover, image, fillTolerance, gap])


  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.min(image!.width - 1, Math.max(0, ((e.clientX - rect.left) / rect.width) * image!.width)),
      y: Math.min(image!.height - 1, Math.max(0, ((e.clientY - rect.top) / rect.height) * image!.height)),
    }
  }

  const stamp = (x: number, y: number, radius: number, cat: number, step: boolean) =>
    p.edit((next) => applyMask(next, discAt(image!.width, image!.height, Math.floor(x), Math.floor(y), radius), cat), step)

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return
    if (e.button === 1 && scrollRef.current) {
      e.preventDefault()
      pan.current = { x: e.clientX, y: e.clientY, left: scrollRef.current.scrollLeft, top: scrollRef.current.scrollTop }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (e.button === 2 && tool === 'city' && p.layer && isCityCategory(p.layer[Math.floor(at(e).y) * image.width + Math.floor(at(e).x)])) {
      const { x, y } = at(e)
      p.edit((next) => { removeCityAt(next, image.width, image.height, Math.floor(x), Math.floor(y)) })
      return
    }
    if (e.button !== 0) return
    const { x, y } = at(e)
    if (tool === 'sea' || tool === 'addSea' || tool === 'land') {
      const picked = meanColour(image.width, image.height, image.rgba, Math.floor(x), Math.floor(y))
      if (tool === 'sea') p.setSeaColours([picked])
      else if (tool === 'addSea') p.setSeaColours((l) => [...l, picked])
      else p.setLandColours((l) => [...l, picked])
    } else if (tool === 'fill') {
      const region = regionAt(image.width, image.height, image.rgba, Math.floor(x), Math.floor(y), { tolerance: fillTolerance, gap })
      p.edit((next) => applyMask(next, region, category))
    } else if (tool === 'brush') {
      stroke.current = true
      e.currentTarget.setPointerCapture(e.pointerId)
      stamp(x, y, brush, category, true)
    } else if (tool === 'city') {
      stamp(x, y, cityRadius(image.width, p.size.sizeX), category, true)
      // Next in line is the lowest player without a city; neutral cities are unlimited and leave the pick alone.
      if (isPlayerCityCategory(category)) {
        const next = nextPlayerCityCategory(p.layer, category)
        if (next !== null) p.setCategory(next)
      }
    } else if (tool === 'rect' || tool === 'ellipse') {
      shapeStart.current = { x, y }
      setShape({ x0: x, y0: y, x1: x, y1: y })
      e.currentTarget.setPointerCapture(e.pointerId)
    }
  }
  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return
    if (pan.current && scrollRef.current) {
      scrollRef.current.scrollLeft = pan.current.left - (e.clientX - pan.current.x)
      scrollRef.current.scrollTop = pan.current.top - (e.clientY - pan.current.y)
      return
    }
    const pt = at(e)
    setHover(pt)
    if (stroke.current && tool === 'brush') stamp(pt.x, pt.y, brush, category, false)
    if (shapeStart.current) setShape({ x0: shapeStart.current.x, y0: shapeStart.current.y, x1: pt.x, y1: pt.y })
  }
  const stopStroke = () => { stroke.current = false; pan.current = null; shapeStart.current = null; setShape(null) }
  /** A dragged rectangle or ellipse is painted when the button is let go. */
  const handleUp = () => {
    if (shape && image && (tool === 'rect' || tool === 'ellipse')) {
      const x0 = Math.floor(Math.min(shape.x0, shape.x1)), x1 = Math.ceil(Math.max(shape.x0, shape.x1))
      const y0 = Math.floor(Math.min(shape.y0, shape.y1)), y1 = Math.ceil(Math.max(shape.y0, shape.y1))
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(0.5, (x1 - x0) / 2), ry = Math.max(0.5, (y1 - y0) / 2)
      const w = image.width
      p.edit((next) => {
        for (let y = Math.max(0, y0); y <= Math.min(image.height - 1, y1); y++) {
          for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
            if (tool === 'rect' || ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) next[y * w + x] = category
          }
        }
      })
    }
    stopStroke()
  }

  if (!image) {
    return (
      <section className={cn(CARD, 'flex min-h-80 min-w-0 flex-col items-center justify-center gap-4 text-center')}>
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-primary"><Upload className="h-6 w-6" /></span>
        <p className="max-w-sm text-sm text-muted-foreground">{t(`${K}.noPicture`)}</p>
        <Button type="button" onClick={() => void p.pick()} disabled={disabled}>{t(`${K}.choosePicture`)}</Button>
      </section>
    )
  }

  const toolButton = (value: PickTool, label: string, IconC: typeof Droplets) => (
    <button key={value} type="button" aria-pressed={tool === value} onClick={() => p.setTool(value)} className={cn('inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors', tool === value ? 'border-primary/40 bg-accent text-accent-foreground' : 'border-transparent hover:bg-accent/50')}>
      <IconC className="h-3.5 w-3.5" />
      {label}
    </button>
  )
  const k = box ? Math.min((box.w - 24) / image.width, (box.h - 24) / image.height) : 0
  const canvasSize = box ? { width: image.width * k * zoom, height: image.height * k * zoom, flex: 'none' as const } : { width: '100%', aspectRatio: `${image.width} / ${image.height}` }
  const zoomText = zoom.toFixed(2).replace(/\.?0+$/, '')

  return (
    <section className={cn(CARD, 'flex min-w-0 flex-col gap-3')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className={H2}>{t(p.blank ? `${K}.paintLayout` : `${K}.refImage`)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t(p.blank ? `${K}.paintIntro` : `${K}.refIntro`)}</p>
        </div>
        <div className="flex items-center gap-2">
          {(p.blank || p.mask) && <span className="rounded-md bg-accent px-2.5 py-1 text-xs font-semibold text-accent-foreground">{p.blank ? t(`${K}.gridBadge`, { size: `${p.size.sizeX} × ${p.size.sizeZ}` }) : t(`${K}.waterSampled`)}</span>}
          {onToggleExpand && (
            <Button type="button" size="sm" variant="outline" className="h-8 w-8 bg-card p-0" onClick={onToggleExpand} title={t(expanded ? `${K}.shrinkImage` : `${K}.expandImage`)} aria-label={t(expanded ? `${K}.shrinkImage` : `${K}.expandImage`)}>
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/40 p-1.5">
        {!p.blank && toolButton('sea', t(`${K}.theSea`), Droplets)}
        {!p.blank && toolButton('addSea', t(`${K}.moreSea`), Plus)}
        {!p.blank && toolButton('land', t(`${K}.land`), MapIcon)}
        {!p.blank && <span className="mx-1 h-4 w-px bg-border" />}
        {toolButton('fill', t(`${K}.toolFill`), Wand2)}
        {toolButton('brush', t(`${K}.toolBrush`), Paintbrush)}
        {toolButton('city', t(`${K}.toolCity`), Building2)}
        {toolButton('rect', t(`${K}.toolRect`), SquareDashed)}
        {toolButton('ellipse', t(`${K}.toolEllipse`), Circle)}
        <span className="ml-auto flex items-center gap-1">
          {!p.blank && <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={p.autoFill} disabled={!p.mask} title={t(`${K}.autoFillHint`)}><Sparkles className="h-3.5 w-3.5" />{t(`${K}.autoFill`)}</Button>}
          <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={p.undoLast} disabled={p.undo.length === 0}><Undo2 className="h-3.5 w-3.5" />{t(`${K}.undo`)}</Button>
          <Button type="button" size="sm" variant="ghost" className="h-8 text-xs" onClick={p.clearFills} disabled={!p.painted}>{t(`${K}.clearFills`)}</Button>
        </span>
      </div>

      <div ref={scrollRef} className="overflow-auto rounded-xl border border-border bg-muted/40" style={{ height: expanded ? 'max(320px, calc(100vh - 340px))' : 'clamp(320px, calc(100vh - 520px), 760px)' }}>
        <div className="flex min-h-full w-max min-w-full">
          <canvas
            ref={viewRef}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onContextMenu={(e) => { if (tool === 'city') e.preventDefault() }}
            onPointerUp={handleUp}
            onPointerLeave={() => { stopStroke(); setHover(null) }}
            className="m-auto block cursor-crosshair rounded-sm shadow-sm"
            style={canvasSize}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{p.blank ? [catLabelOf(category, t), tool === 'brush' ? t(`${K}.brushSize`, { value: brush }) : ''].filter(Boolean).join(' · ') : t(`${K}.originalNote`)}</span>
        <div className="flex items-center gap-1" title={t(`${K}.zoomHint`)}>
          <Button type="button" size="sm" variant="outline" className="h-8 w-8 bg-card p-0" onClick={() => zoomTo(zoom / 1.25)} disabled={zoom <= 1} aria-label={t(`${K}.zoomOut`)}><Minus className="h-3.5 w-3.5" /></Button>
          <span className="min-w-10 text-center text-xs font-semibold tabular-nums text-foreground">{t(`${K}.zoomValue`, { value: zoomText })}</span>
          <Button type="button" size="sm" variant="outline" className="h-8 w-8 bg-card p-0" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= 8} aria-label={t(`${K}.zoomIn`)}><Plus className="h-3.5 w-3.5" /></Button>
          <Button type="button" size="sm" variant="ghost" className="h-8 gap-1.5 text-xs" onClick={() => zoomTo(1)} disabled={zoom === 1}><Maximize2 className="h-3.5 w-3.5" />{t(`${K}.zoomFit`)}</Button>
        </div>
      </div>
    </section>
  )
}

/** The mean of the 3x3 pixels round a click, so a noisy or anti-aliased pixel does not become the colour. */
function meanColour(width: number, height: number, rgba: Uint8ClampedArray, cx: number, cy: number): Rgb {
  let r = 0, g = 0, b = 0, n = 0
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, y = cy + dy
      if (x < 0 || y < 0 || x >= width || y >= height) continue
      const o = (y * width + x) * 4
      r += rgba[o]; g += rgba[o + 1]; b += rgba[o + 2]; n++
    }
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
}
