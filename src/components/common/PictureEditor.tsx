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
import { PAINT_CATEGORIES, applyMask, autoFillLayer, cityRadius, contourPixels, discAt, regionAt, shrinkRgba } from '@/lib/map-grid/image-fill'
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
    setTool('brush')
    setCategory(2)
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

  return {
    file, image, blank, startBlank, pictureUrl, mapName, setMapName, sizeKey, setSizeKey, size, baseBiome, setBaseBiome, seaColours, setSeaColours, landColours, setLandColours, tolerance, setTolerance,
    tool, setTool, category, setCategory, fillTolerance, setFillTolerance, gap, setGap, brush, setBrush, layer, edit, undo, undoLast, clearFills, autoFill, autoInfo, painted, error, setError, mask, pick,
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
          {p.image && !p.blank ? t('common.mapFromImageDialog.changePicture') : t('common.mapFromImageDialog.choosePicture')}
        </Button>
        <Button size="sm" variant="outline" className="h-8" onClick={p.startBlank} disabled={disabled}>{t('common.mapFromImageDialog.startBlank')}</Button>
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
  const shapeStart = useRef<{ x: number; y: number } | null>(null)
  const [shape, setShape] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const [zoom, setZoom] = useState(1)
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
    if (!image) return
    if (e.button === 1 && scrollRef.current) {
      e.preventDefault()
      pan.current = { x: e.clientX, y: e.clientY, left: scrollRef.current.scrollLeft, top: scrollRef.current.scrollTop }
      e.currentTarget.setPointerCapture(e.pointerId)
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
  const paintTool = tool === 'fill' || tool === 'brush' || tool === 'city' || tool === 'rect' || tool === 'ellipse'

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs text-muted-foreground">{t('common.mapFromImageDialog.aClickMarks')}</span>
        {!p.blank && toolButton('sea', t('common.mapFromImageDialog.theSea'))}
        {!p.blank && toolButton('addSea', t('common.mapFromImageDialog.moreSea'))}
        {!p.blank && toolButton('land', t('common.mapFromImageDialog.land'))}
        {!p.blank && <span className="mx-1 h-4 w-px bg-border" />}
        {toolButton('fill', t('common.mapFromImageDialog.toolFill'))}
        {toolButton('brush', t('common.mapFromImageDialog.toolBrush'))}
        {toolButton('city', t('common.mapFromImageDialog.toolCity'))}
        {toolButton('rect', t('common.mapFromImageDialog.toolRect'))}
        {toolButton('ellipse', t('common.mapFromImageDialog.toolEllipse'))}
        <span className="ml-auto flex items-center gap-1">
          {!p.blank && <Button type="button" size="sm" variant="outline" className="h-7" onClick={p.autoFill} disabled={!p.mask} title={t('common.mapFromImageDialog.autoFillHint')}>{t('common.mapFromImageDialog.autoFill')}</Button>}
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

      {p.autoInfo && <p className="text-[11px] text-muted-foreground">{t(p.autoInfo.mode === 'legend' ? 'common.mapFromImageDialog.autoDoneLegend' : 'common.mapFromImageDialog.autoDoneGuess', { cities: p.autoInfo.cities })}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => zoomTo(zoom / 1.25)} disabled={zoom <= 1} aria-label={t('common.mapFromImageDialog.zoomOut')}>-</Button>
        <Slider className="w-40" min={1} max={8} step={0.25} value={[zoom]} onValueChange={([v]) => zoomTo(v)} />
        <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" onClick={() => zoomTo(zoom * 1.25)} disabled={zoom >= 8} aria-label={t('common.mapFromImageDialog.zoomIn')}>+</Button>
        <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => zoomTo(1)} disabled={zoom === 1}>{t('common.mapFromImageDialog.zoomFit')}</Button>
        <span className="tabular-nums text-muted-foreground">{t('common.mapFromImageDialog.zoomLabel', { value: zoom.toFixed(2).replace(/\.?0+$/, '') })}</span>
        <span className="text-[11px] text-muted-foreground">{t('common.mapFromImageDialog.zoomHint')}</span>
      </div>
      <div className="flex flex-wrap items-start gap-3">
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-auto rounded border border-border" style={{ maxHeight: '56vh' }}>
          <canvas
            ref={viewRef}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerLeave={() => { stopStroke(); setHover(null) }}
            className="block cursor-crosshair"
            style={{ width: `${zoom * 100}%`, aspectRatio: `${image.width} / ${image.height}` }}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">{p.mask ? t('common.mapFromImageDialog.result', { size: `${p.mask.sizeX}×${p.mask.sizeZ}`, pct: p.mask.stats.waterPct }) : ' '}</Label>
          <canvas ref={previewRef} className="rounded border border-border" style={{ width: 160, height: Math.round((160 * p.size.sizeZ) / p.size.sizeX), imageRendering: 'pixelated' }} />
        </div>
      </div>
    </div>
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
