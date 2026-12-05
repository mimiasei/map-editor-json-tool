// ─── The picture half of the map-from-image window ────────────────────────────────────────────────────────────────────────────────────────
// usePictureSession holds the picture (shrunk to a working size), the sea picks, the layer of fills painted over it and the undo steps. PictureSetup is the small left-hand part (choose the
// picture, name, size, ground); PictureEditor is the canvas with its tools: pick the sea, fill a shape (found by colour, gaps in its outline closed), brush, place a city.
// Nothing leaves the computer from here.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import MapSizeSelects from '@/components/common/MapSizeSelects'
import { biomeName } from '@/lib/map-grid/terrain-names'
import { BIOME_BASE_COLORS, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { decodeImageToRgba, imageMimeType } from '@/lib/map-grid/image-decode'
import { DEFAULT_SEA_TOLERANCE, reduceToLandWater, suggestSeaColour, type LandWaterMask, type Rgb } from '@/lib/map-grid/image-reduce'
import { PAINT_CATEGORIES, applyMask, contourPixels, discAt, regionAt, shrinkRgba } from '@/lib/map-grid/image-fill'
import { closestMapSize, DEFAULT_MAP_SIZE, parseSizeKey, presetKey } from '@/lib/map-size'
import { openImageFile } from '@/lib/native-fs'

export type PickTool = 'sea' | 'addSea' | 'land' | 'fill' | 'brush' | 'city'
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

/** The size that fits the picture: 128 wide, and half as high for a picture twice as wide as it is high. */
function sizeKeyFor(width: number, height: number): string {
  return presetKey(closestMapSize(128, width >= height * 1.6 ? 64 : 128))
}

export function usePictureSession() {
  const [file, setFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null)
  const [image, setImage] = useState<{ width: number; height: number; rgba: Uint8ClampedArray } | null>(null)
  const [pictureUrl, setPictureUrl] = useState<string | null>(null)
  const [mapName, setMapName] = useState('New Map')
  const [sizeKey, setSizeKey] = useState(presetKey(DEFAULT_MAP_SIZE))
  const [baseBiome, setBaseBiome] = useState<BiomeId>(1)
  const [seaColours, setSeaColours] = useState<Rgb[]>([])
  const [landColours, setLandColours] = useState<Rgb[]>([])
  const [tolerance, setTolerance] = useState(DEFAULT_SEA_TOLERANCE)
  const [tool, setTool] = useState<PickTool>('sea')
  const [category, setCategory] = useState(2)
  const [fillTolerance, setFillTolerance] = useState(40)
  const [gap, setGap] = useState(1)
  const [brush, setBrush] = useState(6)
  const [layer, setLayer] = useState<Uint8Array | null>(null)
  const [undo, setUndo] = useState<Uint8Array[]>([])
  const [error, setError] = useState<string | null>(null)
  const [mask, setMask] = useState<LandWaterMask | null>(null)
  const size = parseSizeKey(sizeKey) ?? DEFAULT_MAP_SIZE

  const pick = useCallback(async () => {
    setError(null)
    try {
      const picked = await openImageFile()
      if (!picked) return
      const decoded = await decodeImageToRgba(picked.buffer)
      const working = shrinkRgba(decoded.width, decoded.height, decoded.rgba, WORKING_PX)
      setFile({ name: picked.name, buffer: picked.buffer })
      setImage(working)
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
  const painted = useMemo(() => !!layer && layer.some((v) => v !== 0), [layer])

  return {
    file, image, pictureUrl, mapName, setMapName, sizeKey, setSizeKey, size, baseBiome, setBaseBiome, seaColours, setSeaColours, landColours, setLandColours, tolerance, setTolerance,
    tool, setTool, category, setCategory, fillTolerance, setFillTolerance, gap, setGap, brush, setBrush, layer, edit, undo, undoLast, clearFills, painted, error, setError, mask, pick,
  }
}

export type PictureSession = ReturnType<typeof usePictureSession>

/** The left-hand part: which picture, the map's name, size and ground. */
export function PictureSetup({ p, disabled }: { p: PictureSession; disabled?: boolean }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" className="h-8" onClick={() => void p.pick()} disabled={disabled}>
          {p.image ? t('common.mapFromImageDialog.changePicture') : t('common.mapFromImageDialog.choosePicture')}
        </Button>
        {p.file && <span className="truncate text-xs text-muted-foreground">{p.file.name} · {p.image?.width}×{p.image?.height}</span>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ai-map-name" className="text-xs">{t('shared.mapName')}</Label>
        <Input id="ai-map-name" value={p.mapName} onChange={(e) => p.setMapName(e.target.value)} className="h-8 text-sm" disabled={disabled} />
      </div>
      <MapSizeSelects sizeKey={p.sizeKey} onChange={p.setSizeKey} disabled={disabled} />
      <div className="space-y-1.5">
        <Label className="text-xs">{t('common.mapFromImageDialog.landBiome')}</Label>
        <div className="flex flex-wrap gap-1.5">
          {BIOME_ORDER.map((b) => (
            <button key={b} type="button" onClick={() => p.setBaseBiome(b)} className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition-colors ${p.baseBiome === b ? 'border-foreground bg-accent' : 'border-border hover:bg-accent/50'}`}>
              <span className="inline-block h-2.5 w-2.5 rounded-full border border-border/50" style={{ backgroundColor: BIOME_BASE_COLORS[b] }} />
              {biomeName(b)}
            </button>
          ))}
        </div>
      </div>
      {p.error && <p className="text-xs text-destructive">{p.error}</p>}
    </div>
  )
}

/** The canvas and its tools. */
export function PictureEditor({ p }: { p: PictureSession }) {
  const { t } = useTranslation()
  const { image, layer, tool, category, fillTolerance, gap, brush } = p
  const viewRef = useRef<HTMLCanvasElement>(null)
  const previewRef = useRef<HTMLCanvasElement>(null)
  const baseRef = useRef<HTMLCanvasElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [outline, setOutline] = useState<number[]>([])
  const stroke = useRef(false)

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
    if (overlayRef.current) ctx.drawImage(overlayRef.current, 0, 0)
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
  }, [image, layer, outline, hover, tool, brush, p.size.sizeX])

  // The shape under the pointer, found a moment after it stops (a 1024 px picture takes a few tens of ms).
  useEffect(() => {
    if (tool !== 'fill' || !hover || !image) { setOutline([]); return }
    const id = window.setTimeout(() => {
      const region = regionAt(image.width, image.height, image.rgba, Math.floor(hover.x), Math.floor(hover.y), { tolerance: fillTolerance, gap })
      setOutline(contourPixels(region, image.width, image.height))
    }, 60)
    return () => window.clearTimeout(id)
  }, [tool, hover, image, fillTolerance, gap])

  // The reduced land and water, small.
  useEffect(() => {
    const canvas = previewRef.current
    const mask = p.mask
    if (!canvas || !mask) return
    canvas.width = mask.sizeX
    canvas.height = mask.sizeZ
    const data = new ImageData(mask.sizeX, mask.sizeZ)
    const [land, sea] = [[196, 170, 110], [24, 90, 170]]
    for (let z = 0; z < mask.sizeZ; z++) {
      for (let x = 0; x < mask.sizeX; x++) {
        const c = mask.water[z * mask.sizeX + x] ? sea : land
        const o = ((mask.sizeZ - 1 - z) * mask.sizeX + x) * 4
        data.data[o] = c[0]; data.data[o + 1] = c[1]; data.data[o + 2] = c[2]; data.data[o + 3] = 255
      }
    }
    canvas.getContext('2d')?.putImageData(data, 0, 0)
  }, [p.mask])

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
    if (!image || e.button !== 0) return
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
    }
  }
  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return
    const pt = at(e)
    setHover(pt)
    if (stroke.current && tool === 'brush') stamp(pt.x, pt.y, brush, category, false)
  }
  const stopStroke = () => { stroke.current = false }

  if (!image) return <p className="flex h-full min-h-48 items-center justify-center rounded border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('common.mapFromImageDialog.noPicture')}</p>

  const toolButton = (value: PickTool, label: string) => (
    <button key={value} type="button" onClick={() => p.setTool(value)} className={`rounded border px-2 py-1 text-xs transition-colors ${tool === value ? 'border-foreground bg-accent' : 'border-border hover:bg-accent/50'}`}>
      {label}
    </button>
  )
  const swatch = (colour: Rgb) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-border/50" style={{ backgroundColor: css(colour) }} />
  const catLabel = (id: number): string => {
    const c = PAINT_CATEGORIES.find((x) => x.id === id)!
    if (c.meaning.kind === 'biome') return biomeName(c.meaning.biomeId)
    if (c.meaning.kind === 'water') return t('common.mapFromImageDialog.catWater')
    if (c.meaning.kind === 'forest') return t('common.mapFromImageDialog.catForest')
    if (c.meaning.kind === 'mountain') return t('common.mapFromImageDialog.catMountain')
    if (c.meaning.kind !== 'city') return ''
    return c.meaning.owner === 'neutral' ? t('common.mapFromImageDialog.neutral') : t('common.mapFromImageDialog.playerN', { n: c.meaning.owner ?? 1 })
  }
  const landCats = PAINT_CATEGORIES.filter((c) => c.meaning.kind !== 'city')
  const cityCats = PAINT_CATEGORIES.filter((c) => c.meaning.kind === 'city')
  const paintTool = tool === 'fill' || tool === 'brush' || tool === 'city'

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">{t('common.mapFromImageDialog.aClickMarks')}</span>
        {toolButton('sea', t('common.mapFromImageDialog.theSea'))}
        {toolButton('addSea', t('common.mapFromImageDialog.moreSea'))}
        {toolButton('land', t('common.mapFromImageDialog.land'))}
        <span className="mx-1 h-4 w-px bg-border" />
        {toolButton('fill', t('common.mapFromImageDialog.toolFill'))}
        {toolButton('brush', t('common.mapFromImageDialog.toolBrush'))}
        {toolButton('city', t('common.mapFromImageDialog.toolCity'))}
        <span className="ml-auto flex items-center gap-1">
          <Button type="button" size="sm" variant="ghost" className="h-7" onClick={p.undoLast} disabled={p.undo.length === 0}>{t('common.mapFromImageDialog.undo')}</Button>
          <Button type="button" size="sm" variant="ghost" className="h-7" onClick={p.clearFills} disabled={!p.painted}>{t('common.mapFromImageDialog.clearFills')}</Button>
        </span>
      </div>

      {paintTool && (
        <div className="space-y-1.5 rounded border border-border p-2">
          <Label className="text-xs">{t('common.mapFromImageDialog.paintAs')}</Label>
          <div className="flex flex-wrap gap-1.5">
            {(tool === 'city' ? cityCats : landCats).map((c) => (
              <button key={c.id} type="button" onClick={() => p.setCategory(c.id)} className={`flex items-center gap-1.5 rounded border px-2 py-1 text-xs transition-colors ${category === c.id ? 'border-foreground bg-accent' : 'border-border hover:bg-accent/50'}`}>
                {swatch(displayColour(c.id))}
                {catLabel(c.id)}
              </button>
            ))}
          </div>
          {tool === 'fill' && (
            <>
              <Label className="text-xs">{t('common.mapFromImageDialog.fillTolerance', { value: fillTolerance })}</Label>
              <Slider min={5} max={120} step={5} value={[fillTolerance]} onValueChange={([v]) => p.setFillTolerance(v)} />
              <Label className="text-xs">{t('common.mapFromImageDialog.fillGap', { value: gap })}</Label>
              <Slider min={0} max={4} step={1} value={[gap]} onValueChange={([v]) => p.setGap(v)} />
              <p className="text-[11px] text-muted-foreground">{t('common.mapFromImageDialog.fillHint')}</p>
            </>
          )}
          {tool === 'brush' && (
            <>
              <Label className="text-xs">{t('common.mapFromImageDialog.brushSize', { value: brush })}</Label>
              <Slider min={1} max={40} step={1} value={[brush]} onValueChange={([v]) => p.setBrush(v)} />
            </>
          )}
        </div>
      )}

      {!paintTool && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">{t('common.mapFromImageDialog.seaColours')}</span>
            {p.seaColours.map((c, i) => <button key={i} type="button" title={t('common.mapFromImageDialog.removeColour')} onClick={() => p.setSeaColours((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : l))} className="h-4 w-4 rounded border border-border" style={{ backgroundColor: css(c) }} />)}
            {p.landColours.length > 0 && <span className="ml-3 text-muted-foreground">{t('common.mapFromImageDialog.landColours')}</span>}
            {p.landColours.map((c, i) => <button key={i} type="button" title={t('common.mapFromImageDialog.removeColour')} onClick={() => p.setLandColours((l) => l.filter((_, j) => j !== i))} className="h-4 w-4 rounded border border-border" style={{ backgroundColor: css(c) }} />)}
          </div>
          <Label className="text-xs">{t('common.mapFromImageDialog.tolerance', { value: p.tolerance })}</Label>
          <Slider min={10} max={200} step={5} value={[p.tolerance]} onValueChange={([v]) => p.setTolerance(v)} />
          <p className="text-[11px] text-muted-foreground">{t('common.mapFromImageDialog.toleranceHint')}</p>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-3">
        <canvas
          ref={viewRef}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={stopStroke}
          onPointerLeave={() => { stopStroke(); setHover(null) }}
          className="min-w-0 max-w-full flex-1 cursor-crosshair rounded border border-border"
          style={{ aspectRatio: `${image.width} / ${image.height}`, maxHeight: '52vh', objectFit: 'contain' }}
        />
        <div className="space-y-1">
          <Label className="text-xs">{p.mask ? t('common.mapFromImageDialog.result', { size: `${p.mask.sizeX}×${p.mask.sizeZ}`, pct: p.mask.stats.waterPct }) : ' '}</Label>
          <canvas ref={previewRef} className="rounded border border-border" style={{ width: 160, height: Math.round((160 * p.size.sizeZ) / p.size.sizeX), imageRendering: 'pixelated' }} />
        </div>
      </div>
    </div>
  )
}

/** A city blob about 2.5 tiles across at the map's size, as the legend reader needs (it drops blobs under 9 tiles' worth of pixels). */
function cityRadius(imageWidth: number, mapSizeX: number): number {
  return Math.max(3, Math.ceil((2.5 * imageWidth) / mapSizeX))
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
