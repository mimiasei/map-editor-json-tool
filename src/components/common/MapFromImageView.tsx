// ─── Map from image, with the description (a full-pane view like Map Grid) ─────────────────────────────────────────────────────────────────────────────────────────────────
// One window for building a map from a picture: choose the picture, mark the sea, fill the shapes (biomes, forest, mountains, lakes) and place cities on the left-hand tab, describe the map
// and let the text service plan the zones on the other, then Create. The new map has the picture's land and water (and the fills, with their cities, zones and portals between landmasses when
// there are any); the picture stays behind it, forest and mountain fills become Regions hints, and the plan waits for Generate on map, which applies it. Tauri-only, like New Map. Untested in the game.

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, ChevronRight, ImageIcon, Map as MapIcon, Maximize2, Paintbrush } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import TextWriterSettingsDialog from '@/components/story/TextWriterSettingsDialog'
import { usePlanSession, type PlannedTemplate } from '@/components/common/MapPlanPanel'
import PlanFlow from '@/components/common/PlanFlow'
import { PictureEditor, PictureSettings, usePictureSession } from '@/components/common/PictureEditor'
import { createMapFromMask, createMapWith } from '@/lib/create-map'
import { readDetailMap } from '@/lib/map-grid/image-legend'
import { paintLegend, paintedRaster } from '@/lib/map-grid/image-fill'
import { deriveZones, zoneInputFromDetailMap } from '@/lib/rmg/image-zones'
import { buildMapFromImage } from '@/lib/rmg/map-from-image'
import { createSeededRng } from '@/lib/rmg/seeded-rng'
import { parseSizeKey } from '@/lib/map-size'
import { isTauri } from '@/lib/native-fs'
import { setWindowFullscreen } from '@/lib/window-fullscreen'
import { logError, logInfo } from '@/lib/logger'
import { useBackgroundImageStore } from '@/store/useBackgroundImageStore'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useMapDocumentStore } from '@/store/useMapDocumentStore'
import { usePendingPlanStore } from '@/store/usePendingPlanStore'
import { useRegionHintsStore, REGION_FOREST, REGION_MOUNTAIN } from '@/store/useRegionHintsStore'

interface Props {
  /** Leaves the view (back to the Map tab). */
  onClose: () => void
  /** Called after the map is created and loaded, same shape as opening one. */
  onCreated: (result: { name: string; warnings: string[] }) => void
}

const K = 'common.mapFromImageDialog'

export default function MapFromImageView({ onClose, onCreated }: Props) {
  const { t } = useTranslation()
  const p = usePictureSession()
  const catalog = useCatalogStore((st) => st.catalog)
  const planned = useRef<PlannedTemplate | null>(null)
  const [view, setView] = useState<'setup' | 'plan'>('setup')
  const [creating, setCreating] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  // The picture takes the whole width; the title, tab switch and settings are hidden.
  const [imageExpanded, setImageExpanded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const s = usePlanSession({ onMap: { pictureUrl: p.pictureUrl }, onUse: (x) => { planned.current = x } })

  // The plan's title (the name the description gives the world, or one made up for it) is the project's name; the name box shows it and can still be changed.
  const planTitle = s.plan?.title ?? null
  const { setMapName } = p
  useEffect(() => { if (planTitle) setMapName(planTitle) }, [planTitle, setMapName])

  // The plan screen opens by itself the first time the service answers.
  const hasPlan = s.plan !== null
  useEffect(() => { if (hasPlan) setView('plan') }, [hasPlan])

  // Fullscreen is the TSE window's own; leaving the view leaves it too.
  const fullscreenRef = useRef(false)
  fullscreenRef.current = fullscreen
  const toggleFullscreen = () => { const next = !fullscreen; setFullscreen(next); void setWindowFullscreen(next) }
  useEffect(() => () => { if (fullscreenRef.current) void setWindowFullscreen(false) }, [])
  // Esc leaves fullscreen first, then the view; not while a menu or dialog of its own is open, and not mid-run.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || creating) return
      if (document.querySelector('[role="dialog"], [role="listbox"][data-state="open"], [role="menu"]')) return
      if (fullscreenRef.current) { setFullscreen(false); void setWindowFullscreen(false) } else onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [creating, onClose])

  const handleCreate = async () => {
    if (!p.mask || !p.image || !p.layer) return
    setCreating(true)
    setError(null)
    planned.current = null
    try {
      if (s.plan && !(await s.applyPlan())) return
      const sizeKey = parseSizeKey(p.sizeKey)
      if (!sizeKey) return
      let result: Awaited<ReturnType<typeof createMapFromMask>>
      let hints: { forest: number[]; mountain: number[]; sizeX: number; sizeZ: number } | null = null
      if (p.blank && !p.painted) { setError(t(`${K}.nothingPainted`)); return }
      if (!p.painted) {
        result = await createMapFromMask(p.mapName, p.mask, p.baseBiome)
      } else {
        if (!catalog) { setError(t(`${K}.noCatalog`)); return }
        const { sizeX, sizeZ } = sizeKey
        // map order has row 0 at the bottom, the raster at the top
        const water = new Uint8Array(sizeX * sizeZ)
        for (let z = 0; z < sizeZ; z++) for (let x = 0; x < sizeX; x++) water[(sizeZ - 1 - z) * sizeX + x] = p.mask.water[z * sizeX + x] ? 1 : 0
        const raster = paintedRaster({ layer: p.layer, layerWidth: p.image.width, layerHeight: p.image.height, water, sizeX, sizeZ, baseBiome: p.baseBiome })
        const detail = readDetailMap(sizeX, sizeZ, raster, paintLegend(), { sizeX, sizeZ })
        const zones = deriveZones(zoneInputFromDetailMap(detail))
        if (!zones.ok) { setError(t(`${K}.issues`, { list: zones.issues.filter((i) => i.severity === 'error').map((i) => i.code).join(', ') })); return }
        const forest: number[] = []
        const mountain: number[] = []
        detail.entryOfNode.forEach((e, node) => { const m = detail.legend[e].meaning.kind; if (m === 'forest') forest.push(node); else if (m === 'mountain') mountain.push(node) })
        hints = { forest, mountain, sizeX, sizeZ }
        const rng = createSeededRng(Math.floor(Math.random() * 1e9) + 1)
        result = await createMapWith(p.mapName, (template) => buildMapFromImage({ template, catalog, detail, zones, defaultBiome: p.baseBiome, rng }).container)
      }
      if (!result) return // not Tauri: no filesystem access to read the template
      // After the load: loading a map drops the picture, the hints and the pending plan of the one before it.
      if (p.file) useBackgroundImageStore.getState().setImage(p.file.name, p.file.buffer)
      if (hints) {
        const store = useRegionHintsStore.getState()
        if (hints.forest.length > 0) store.paint(hints.forest, REGION_FOREST, hints.sizeX, hints.sizeZ)
        if (hints.mountain.length > 0) store.paint(hints.mountain, REGION_MOUNTAIN, hints.sizeX, hints.sizeZ)
      }
      if (planned.current) usePendingPlanStore.getState().set(planned.current, useMapDocumentStore.getState().documentSerial, true)
      logInfo(`Created map from image: ${result.name} (${p.size.sizeX}x${p.size.sizeZ}, ${p.mask.stats.waterPct}% water${p.painted ? ', with fills' : ''}${planned.current ? ', plan sent to Generate on map to finish' : ''})`)
      onCreated({ name: result.name, warnings: result.warnings })
      onClose()
    } catch (e) {
      logError(`Failed to create a map from an image: ${e instanceof Error ? e.message : String(e)}`)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setCreating(false)
    }
  }

  const mode = p.blank ? 'paint' : 'upload'
  const modeTab = (value: 'upload' | 'paint', label: string, IconC: typeof ImageIcon, onClick: () => void) => (
    <button key={value} type="button" aria-pressed={mode === value} onClick={onClick} disabled={creating} className={cn('inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors', mode === value ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
      <IconC className="h-4 w-4" />
      {label}
    </button>
  )
  const planSummary = s.plan ? `${s.plan.title} · ${t('common.generateRandomMapDialog.plan.flow.chip.zones', { count: s.plan.zones.length })}` : null

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center gap-3 border-b border-border bg-card px-6 py-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><MapIcon className="h-5 w-5" /></span>
        <span className="font-semibold">{t(`${K}.crumbRoot`)}</span>
        <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground/60" />
        <span className="text-muted-foreground">{t(`${K}.windowTitle`)}</span>
        {isTauri() && (
          <Button variant="outline" size="sm" className="ml-auto h-9 gap-2 bg-card" onClick={toggleFullscreen}>
            <Maximize2 className="h-4 w-4" />
            {fullscreen ? t(`${K}.exitFullscreen`) : t(`${K}.fullscreen`)}
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
        <div className="mx-auto max-w-[1480px] space-y-6">
          {view === 'plan' ? (
            <>
              <Button type="button" variant="outline" className="h-10 gap-2 bg-card" onClick={() => setView('setup')}><ArrowLeft className="h-4 w-4" />{t(`${K}.backToShape`)}</Button>
              <PlanFlow s={s} disabled={creating} onMap={{ pictureUrl: p.pictureUrl }} />
            </>
          ) : (
            <>
              {!imageExpanded && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold tracking-[0.14em] text-primary">{t(`${K}.eyebrow`)}</p>
                  <h1 className="text-4xl font-bold tracking-tight text-foreground">{t(`${K}.shapeTitle`)}</h1>
                </div>
              )}
              {!imageExpanded && (
                <div className="inline-flex gap-1 rounded-xl border border-border bg-muted/50 p-1">
                  {modeTab('upload', t(`${K}.tabUpload`), ImageIcon, () => { if (p.blank) p.showUpload() })}
                  {modeTab('paint', t(`${K}.tabPaint`), Paintbrush, () => { if (!p.blank) p.startBlank() })}
                </div>
              )}
              <div className={cn('grid items-start gap-6', !imageExpanded && 'lg:grid-cols-[minmax(0,2.19fr)_minmax(0,1fr)]')}>
                <PictureEditor p={p} disabled={creating} expanded={imageExpanded} onToggleExpand={() => setImageExpanded((v) => !v)} />
                {!imageExpanded && <PictureSettings p={p} disabled={creating} plan={{ summary: planSummary, onOpen: () => setView('plan') }} />}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-border bg-card px-8 py-4 sm:justify-between">
        <div className="text-sm">
          {error ? <p className="text-destructive">{error}</p> : (
            <>
              <p className="font-semibold">{t(p.blank ? `${K}.footerPaint` : `${K}.footerUpload`)}</p>
              <p className="text-muted-foreground">{s.plan ? t(`${K}.planKept`) : t(p.blank ? `${K}.footerPaintNote` : `${K}.footerUploadNote`)}</p>
            </>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-10 bg-card px-5" onClick={onClose} disabled={creating}>{t('shared.cancel')}</Button>
          <Button className="h-10 gap-2 px-5" onClick={() => { void handleCreate() }} disabled={creating || !p.mask || !p.mapName.trim() || !parseSizeKey(p.sizeKey)}>
            {creating ? t('common.newMapDialog.creating') : t(`${K}.createMap`)}
            {!creating && <ArrowRight className="h-4 w-4" />}
          </Button>
        </div>
      </div>
      <TextWriterSettingsDialog open={s.settingsOpen} onOpenChange={s.setSettingsOpen} onChanged={() => void s.refreshReady()} />
    </div>
  )
}
