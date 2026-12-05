// ─── Map from image, with the description (a full-pane view like Map Grid) ─────────────────────────────────────────────────────────────────────────────────────────────────
// One window for building a map from a picture: choose the picture, mark the sea, fill the shapes (biomes, forest, mountains, lakes) and place cities on the left-hand tab, describe the map
// and let the text service plan the zones on the other, then Create. The new map has the picture's land and water (and the fills, with their cities, zones and portals between landmasses when
// there are any); the picture stays behind it, forest and mountain fills become Regions hints, and the plan waits for Generate on map, which applies it. Tauri-only, like New Map. Untested in the game.

import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from '@/components/ui/icons'
import { Button } from '@/components/ui/button'
import TextWriterSettingsDialog from '@/components/story/TextWriterSettingsDialog'
import { PlanLeft, PlanRight, usePlanSession, type PlannedTemplate } from '@/components/common/MapPlanPanel'
import { PictureEditor, PictureSetup, usePictureSession } from '@/components/common/PictureEditor'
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
  const [tab, setTab] = useState<'picture' | 'plan'>('picture')
  const [creating, setCreating] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const s = usePlanSession({ onMap: { pictureUrl: p.pictureUrl }, onUse: (x) => { planned.current = x } })

  // The plan's title (the name the description gives the world, or one made up for it) is the project's name; the name box shows it and can still be changed.
  const planTitle = s.plan?.title ?? null
  const { setMapName } = p
  useEffect(() => { if (planTitle) setMapName(planTitle) }, [planTitle, setMapName])

  // The plan appears on its own tab the first time the service answers.
  const hasPlan = s.plan !== null
  useEffect(() => { if (hasPlan) setTab('plan') }, [hasPlan])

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

  const tabButton = (value: 'picture' | 'plan', label: string) => (
    <button key={value} type="button" onClick={() => setTab(value)} className={`rounded-t border-b-2 px-3 py-1.5 text-sm transition-colors ${tab === value ? 'border-primary font-medium' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
      {label}
    </button>
  )

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <h2 className="text-base font-semibold">{t(`${K}.windowTitle`)}</h2>
        <div className="ml-auto flex items-center gap-2">
          {isTauri() && <Button variant="outline" size="sm" onClick={toggleFullscreen}>{fullscreen ? t(`${K}.exitFullscreen`) : t(`${K}.fullscreen`)}</Button>}
          <Button variant="outline" size="sm" onClick={onClose} disabled={creating} aria-label={t('ui.close')}>
            <X className="mr-1 h-4 w-4" />
            {t('ui.close')}
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[minmax(300px,380px)_1fr] md:overflow-hidden">
        <div className="space-y-3 border-b border-border p-4 md:min-h-0 md:overflow-y-auto md:border-b-0 md:border-r">
          <p className="text-xs text-muted-foreground">{t(`${K}.intro`)}</p>
          <PictureSetup p={p} disabled={creating} />
          <div className="space-y-2 border-t border-border pt-3">
            <PlanLeft s={s} disabled={creating} onMap={{ pictureUrl: p.pictureUrl }} />
          </div>
        </div>

        <div className="flex min-h-0 flex-col">
          <div className="flex items-center gap-1 border-b border-border px-4 pt-2">
            {tabButton('picture', t(`${K}.tabPicture`))}
            {tabButton('plan', t(`${K}.tabPlan`))}
          </div>
          <div className="space-y-2 p-4 md:min-h-0 md:flex-1 md:overflow-y-auto">
            {tab === 'picture' ? <PictureEditor p={p} /> : <PlanRight s={s} />}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3 sm:justify-between">
        <span className="text-[11px] text-muted-foreground">{error ? <span className="text-destructive">{error}</span> : s.plan ? t(`${K}.planKept`) : t(`${K}.whatNext`)}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onClose} disabled={creating}>{t('shared.cancel')}</Button>
          <Button size="sm" onClick={() => { void handleCreate() }} disabled={creating || !p.mask || !p.mapName.trim() || !parseSizeKey(p.sizeKey)}>
            {creating ? t('common.newMapDialog.creating') : t('shared.create')}
          </Button>
        </div>
      </div>
      <TextWriterSettingsDialog open={s.settingsOpen} onOpenChange={s.setSettingsOpen} onChanged={() => void s.refreshReady()} />
    </div>
  )
}
