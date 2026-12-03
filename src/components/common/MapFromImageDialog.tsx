// ─── Map from image ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Step one of building a map from a picture of a world: the user picks any picture, clicks the sea in it, and gets a new map with that land and water. The picture stays behind the
// map (the Map Grid's background reference image) while they paint biomes, regions, cities and the rest with the usual tools. Nothing is read from the picture but land and water, and it
// never leaves the computer. Tauri-only, like New Map (it reads the bundled template). Untested in the game.

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogTitle } from '@/components/ui/dialog'
import { DraggableDialogContent, DraggableDialogDragHandle } from '@/components/common/DraggableDialogContent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import MapSizeSelects from '@/components/common/MapSizeSelects'
import { biomeName } from '@/lib/map-grid/terrain-names'
import { BIOME_BASE_COLORS, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { decodeImageToRgba, type DecodedImage } from '@/lib/map-grid/image-decode'
import { DEFAULT_SEA_TOLERANCE, reduceToLandWater, suggestSeaColour, type Rgb } from '@/lib/map-grid/image-reduce'
import { closestMapSize, DEFAULT_MAP_SIZE, parseSizeKey, presetKey } from '@/lib/map-size'
import { createMapFromMask } from '@/lib/create-map'
import { openImageFile } from '@/lib/native-fs'
import { logError, logInfo } from '@/lib/logger'
import { useBackgroundImageStore } from '@/store/useBackgroundImageStore'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called after the map is created and loaded, same shape as opening one. */
  onCreated: (result: { name: string; warnings: string[] }) => void
}

type PickMode = 'sea' | 'addSea' | 'land'
const BIOME_ORDER: BiomeId[] = [1, 2, 3, 4, 5, 6, 7]
const VIEW_PX = 300
const REDUCE_DEBOUNCE_MS = 150
const css = (c: Rgb) => `rgb(${c[0]},${c[1]},${c[2]})`

/** The size that fits the picture: 128 wide, and half as high for a picture twice as wide as it is high. */
function sizeKeyFor(image: DecodedImage): string {
  const wide = image.width >= image.height * 1.6
  return presetKey(closestMapSize(128, wide ? 64 : 128))
}

export default function MapFromImageDialog({ open, onOpenChange, onCreated }: Props) {
  const { t } = useTranslation()
  const [file, setFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null)
  const [image, setImage] = useState<DecodedImage | null>(null)
  const [mapName, setMapName] = useState('New Map')
  const [sizeKey, setSizeKey] = useState(presetKey(DEFAULT_MAP_SIZE))
  const [seaColours, setSeaColours] = useState<Rgb[]>([])
  const [landColours, setLandColours] = useState<Rgb[]>([])
  const [tolerance, setTolerance] = useState(DEFAULT_SEA_TOLERANCE)
  const [mode, setMode] = useState<PickMode>('sea')
  const [biomeId, setBiomeId] = useState<BiomeId>(1)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sourceRef = useRef<HTMLCanvasElement>(null)
  const previewRef = useRef<HTMLCanvasElement>(null)

  const size = parseSizeKey(sizeKey) ?? DEFAULT_MAP_SIZE

  const handlePick = async () => {
    setError(null)
    try {
      const picked = await openImageFile()
      if (!picked) return
      const decoded = await decodeImageToRgba(picked.buffer)
      setFile({ name: picked.name, buffer: picked.buffer })
      setImage(decoded)
      setSeaColours([suggestSeaColour(decoded.width, decoded.height, decoded.rgba)])
      setLandColours([])
      setSizeKey(sizeKeyFor(decoded))
      setMode('sea')
      setMapName((n) => (n === 'New Map' ? picked.name.replace(/\.[^.]+$/, '') || n : n))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  // The picture, drawn once per image.
  useEffect(() => {
    const canvas = sourceRef.current
    if (!canvas || !image) return
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.width, image.height), 0, 0)
  }, [image])

  // The reduced result follows the picks after a short pause, so dragging the slider stays smooth on a big picture.
  const [mask, setMask] = useState<ReturnType<typeof reduceToLandWater> | null>(null)
  useEffect(() => {
    if (!image || seaColours.length === 0) { setMask(null); return }
    const id = window.setTimeout(() => {
      setMask(reduceToLandWater(image.width, image.height, image.rgba, { seaColours, landColours, seaTolerance: tolerance }, size.sizeX, size.sizeZ))
    }, REDUCE_DEBOUNCE_MS)
    return () => window.clearTimeout(id)
  }, [image, seaColours, landColours, tolerance, size.sizeX, size.sizeZ])

  useEffect(() => {
    const canvas = previewRef.current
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
  }, [mask])

  const handleSourceClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!image) return
    const rect = e.currentTarget.getBoundingClientRect()
    const cx = Math.min(image.width - 1, Math.max(0, Math.floor((e.clientX - rect.left) / rect.width * image.width)))
    const cy = Math.min(image.height - 1, Math.max(0, Math.floor((e.clientY - rect.top) / rect.height * image.height)))
    // The mean of the 3x3 pixels around the click, so a noisy or anti-aliased pixel does not become the colour.
    let r = 0, g = 0, b = 0, n = 0
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, y = cy + dy
        if (x < 0 || y < 0 || x >= image.width || y >= image.height) continue
        const o = (y * image.width + x) * 4
        r += image.rgba[o]; g += image.rgba[o + 1]; b += image.rgba[o + 2]; n++
      }
    }
    const picked: Rgb = [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
    if (mode === 'sea') setSeaColours([picked])
    else if (mode === 'addSea') setSeaColours((list) => [...list, picked])
    else setLandColours((list) => [...list, picked])
  }

  const handleCreate = async () => {
    if (!mask || !file) return
    setCreating(true)
    setError(null)
    try {
      const result = await createMapFromMask(mapName, mask, biomeId)
      if (!result) return // not Tauri: no filesystem access to read the template
      // After the load: loading a map drops the picture of the one before it.
      useBackgroundImageStore.getState().setImage(file.name, file.buffer)
      logInfo(`Created map from image: ${result.name} (${mask.sizeX}x${mask.sizeZ}, ${mask.stats.waterPct}% water)`)
      onCreated({ name: result.name, warnings: result.warnings })
      onOpenChange(false)
    } catch (e) {
      logError(`Failed to create a map from an image: ${e instanceof Error ? e.message : String(e)}`)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setCreating(false)
    }
  }

  const modeButton = (value: PickMode, label: string) => (
    <button
      key={value}
      onClick={() => setMode(value)}
      className={`px-2 py-1 text-xs rounded border transition-colors ${mode === value ? 'border-foreground bg-accent' : 'border-border hover:bg-accent/50'}`}
    >
      {label}
    </button>
  )
  const swatches = (colours: Rgb[], remove: (i: number) => void) => colours.map((c, i) => (
    <button key={i} title={t('common.mapFromImageDialog.removeColour')} onClick={() => remove(i)} className="h-4 w-4 rounded border border-border" style={{ backgroundColor: css(c) }} />
  ))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DraggableDialogContent className="p-0 gap-0 overflow-hidden" defaultWidth={760} defaultHeight={620} minWidth={560} minHeight={480} storageKey="map-from-image">
        <DraggableDialogDragHandle className="flex items-center px-4 py-2.5 pr-10 border-b border-border shrink-0">
          <DialogTitle className="text-sm font-semibold">{t('common.mapFromImageDialog.title')}</DialogTitle>
        </DraggableDialogDragHandle>

        <div className="p-4 space-y-4 overflow-y-auto">
          <p className="text-xs text-muted-foreground">{t('common.mapFromImageDialog.intro')}</p>

          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" data-skin-large onClick={() => { void handlePick() }}>
              {image ? t('common.mapFromImageDialog.changePicture') : t('common.mapFromImageDialog.choosePicture')}
            </Button>
            {file && <span className="text-xs text-muted-foreground truncate">{file.name} · {image?.width}×{image?.height}</span>}
          </div>

          {image && (
            <>
              <div className="flex flex-wrap gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('common.mapFromImageDialog.clickTheSea')}</Label>
                  <canvas
                    ref={sourceRef}
                    onClick={handleSourceClick}
                    className="border border-border cursor-crosshair"
                    style={{ width: VIEW_PX, height: Math.round(VIEW_PX * image.height / image.width), maxHeight: VIEW_PX * 1.5 }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{mask ? t('common.mapFromImageDialog.result', { size: `${mask.sizeX}×${mask.sizeZ}`, pct: mask.stats.waterPct }) : ' '}</Label>
                  <canvas
                    ref={previewRef}
                    className="border border-border"
                    style={{ width: VIEW_PX, height: Math.round(VIEW_PX * size.sizeZ / size.sizeX), imageRendering: 'pixelated' }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground mr-1">{t('common.mapFromImageDialog.aClickMarks')}</span>
                  {modeButton('sea', t('common.mapFromImageDialog.theSea'))}
                  {modeButton('addSea', t('common.mapFromImageDialog.moreSea'))}
                  {modeButton('land', t('common.mapFromImageDialog.land'))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground">{t('common.mapFromImageDialog.seaColours')}</span>
                  {swatches(seaColours, (i) => setSeaColours((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : l)))}
                  {landColours.length > 0 && <span className="text-muted-foreground ml-3">{t('common.mapFromImageDialog.landColours')}</span>}
                  {swatches(landColours, (i) => setLandColours((l) => l.filter((_, j) => j !== i)))}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('common.mapFromImageDialog.tolerance', { value: tolerance })}</Label>
                  <Slider min={10} max={200} step={5} value={[tolerance]} onValueChange={([v]) => setTolerance(v)} />
                  <p className="text-[11px] text-muted-foreground">{t('common.mapFromImageDialog.toleranceHint')}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="map-from-image-name" className="text-xs">{t('shared.mapName')}</Label>
                <Input id="map-from-image-name" value={mapName} onChange={(e) => setMapName(e.target.value)} className="h-8 text-sm" />
              </div>
              <MapSizeSelects sizeKey={sizeKey} onChange={setSizeKey} />
              <div className="space-y-1.5">
                <Label className="text-xs">{t('common.mapFromImageDialog.landBiome')}</Label>
                <div className="flex flex-wrap gap-1.5">
                  {BIOME_ORDER.map((b) => (
                    <button
                      key={b}
                      onClick={() => setBiomeId(b)}
                      className={`flex items-center gap-1.5 px-2 py-1 text-xs rounded border transition-colors ${biomeId === b ? 'border-foreground bg-accent' : 'border-border hover:bg-accent/50'}`}
                    >
                      <span className="inline-block w-2.5 h-2.5 rounded-full border border-border/50" style={{ backgroundColor: BIOME_BASE_COLORS[b] }} />
                      {biomeName(b)}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t('common.mapFromImageDialog.whatNext')}</p>
            </>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <div className="flex items-center gap-2 border-t border-border px-4 py-3 shrink-0">
          <div className="flex-1" />
          <Button variant="ghost" size="sm" data-skin-large onClick={() => onOpenChange(false)} disabled={creating}>
            {t('shared.cancel')}
          </Button>
          <Button size="sm" data-skin-large onClick={() => { void handleCreate() }} disabled={creating || !mask || !mapName.trim() || !parseSizeKey(sizeKey)}>
            {creating ? t('common.newMapDialog.creating') : t('shared.create')}
          </Button>
        </div>
      </DraggableDialogContent>
    </Dialog>
  )
}
