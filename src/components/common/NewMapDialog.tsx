// ─── Create New Map ──────────────────────────────────────────────────────────
// Tauri-only (needs real filesystem read access to the bundled template at
// src-tauri/resources/template.map — see create-map.ts's own doc comment
// for why this can't work purely as an in-browser feature). Creation itself
// doesn't write anything to disk — the resulting map lives entirely
// in-memory until the user's first Save/Save As. Picks a
// size and terrain biome and hands off to createNewMap() — always with zero
// players. Deliberately no player-count/spawner UI here: adding a
// city-spawner/hero-spawner already auto-grows spawns.playersCount and
// claims a new slot (backfillPlayerStartSpawner in map-write.ts), and
// deleting one shrinks it back — the exact same mechanism this dialog would
// otherwise have to re-derive. An earlier version of this dialog tried to
// auto-place N spawners on creation and got tile-index overlap wrong for
// small maps with several players; letting the user place each one by hand
// via the existing Add flow sidesteps that whole class of bug entirely.

import { biomeName, waterTypeName } from '@/lib/map-grid/terrain-names'
import { useEffect, useState } from 'react'
import { Dialog, DialogTitle } from '@/components/ui/dialog'
import { DraggableDialogContent, DraggableDialogDragHandle } from '@/components/common/DraggableDialogContent'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import MapSizeSelects from '@/components/common/MapSizeSelects'
import { DEFAULT_MAP_SIZE, parseSizeKey, presetKey } from '@/lib/map-size'
import { BIOME_BASE_COLORS, WATER_BASE_COLORS, type BiomeId } from '@/lib/map-grid/terrain-colors'
import { createNewMap } from '@/lib/create-map'
import { randomMapName } from '@/lib/random-map-name'
import { Dices } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { logError, logInfo } from '@/lib/logger'
import { useTranslation } from 'react-i18next'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called after the map is created and loaded, same shape as opening one. */
  onCreated: (result: { name: string; warnings: string[] }) => void
}

const DEFAULT_SIZE_KEY = presetKey(DEFAULT_MAP_SIZE)

const BIOME_ORDER: BiomeId[] = [1, 2, 3, 4, 5, 6, 7]

/** The "Water" choice: Grass water (id 7) over every tile at level -1. The ground under it is Grass, so a tile raised to level 0 shows grass. */
const WATER_ID = 7

/** Quick picks; every one is an allowed width/height pair (see map-size.ts). */
const SIZE_PRESETS = ['64x64', '96x96', '128x128', '128x64', '192x192', '256x256']

/** The longest side of the preview shape, in px. */
const PREVIEW_MAX_PX = 140

/** Swatch colours here: in a large swatch the shared Snow reads too blue and Deathland and Dirt too dark. They are tuned for the Map Grid, so only this dialog differs. */
const SWATCH_COLORS: Record<BiomeId, string> = { ...BIOME_BASE_COLORS, 3: '#625c70', 4: '#e8eef2', 7: '#7d5c35' }

const SECTION_LABEL = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground'

export default function NewMapDialog({ open, onOpenChange, onCreated }: Props) {
  const { t } = useTranslation()
  const [mapName, setMapName] = useState(randomMapName)
  const [sizeKey, setSizeKey] = useState(DEFAULT_SIZE_KEY)
  const [biomeId, setBiomeId] = useState<BiomeId>(1)
  const [water, setWater] = useState(false)
  const [creating, setCreating] = useState(false)

  // A fresh suggestion every time the dialog opens.
  useEffect(() => { if (open) setMapName(randomMapName()) }, [open])

  const selectedSize = parseSizeKey(sizeKey) ?? DEFAULT_MAP_SIZE
  const longest = Math.max(selectedSize.sizeX, selectedSize.sizeZ)
  const previewW = Math.round((PREVIEW_MAX_PX * selectedSize.sizeX) / longest)
  const previewH = Math.round((PREVIEW_MAX_PX * selectedSize.sizeZ) / longest)

  const handleCreate = async () => {
    setCreating(true)
    try {
      const result = await createNewMap({ mapName, sizeX: selectedSize.sizeX, sizeZ: selectedSize.sizeZ, biomeId: water ? 1 : biomeId, waterId: water ? WATER_ID : undefined, players: [] })
      if (!result) return // not Tauri — no filesystem access to read the template
      logInfo(`Created new map: ${result.name}`)
      onCreated({ name: result.name, warnings: result.warnings })
      onOpenChange(false)
    } catch (e) {
      logError(`Failed to create new map: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DraggableDialogContent className="p-0 gap-0 overflow-hidden" defaultWidth={720} defaultHeight={640} minWidth={600} minHeight={560} storageKey="new-map-v2">
        <DraggableDialogDragHandle className="flex flex-col gap-0.5 px-6 py-5 pr-12 border-b border-border shrink-0">
          <DialogTitle className="text-xl font-bold">{t('common.newMapDialog.createNewMap')}</DialogTitle>
          <p className="text-[13px] text-muted-foreground">{t('common.newMapDialog.subtitle')}</p>
        </DraggableDialogDragHandle>

        <div className="flex min-h-0 flex-1 gap-6 overflow-y-auto p-6">
          <div className="min-w-0 flex-1 space-y-6">
            <div className="space-y-2">
              <Label htmlFor="new-map-name" className={SECTION_LABEL}>{t('shared.mapName')}</Label>
              <div className="relative">
                <Input id="new-map-name" value={mapName} onChange={(e) => setMapName(e.target.value)} className="h-11 pr-11 text-[15px] font-medium" />
                <button
                  type="button" title={t('common.newMapDialog.newRandomName')} aria-label={t('common.newMapDialog.newRandomName')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  onClick={() => setMapName((current) => randomMapName(current))}
                >
                  <Dices className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <Label className={SECTION_LABEL}>{t('common.newMapDialog.sizeTiles')}</Label>
              <div className="flex flex-wrap gap-2">
                {SIZE_PRESETS.map((key) => (
                  <button
                    key={key} type="button" aria-pressed={sizeKey === key}
                    onClick={() => setSizeKey(key)}
                    className={cn(
                      'rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors',
                      sizeKey === key ? 'border-primary bg-primary font-semibold text-primary-foreground' : 'border-border bg-card hover:bg-accent/50',
                    )}
                  >
                    {key.replace('x', ' × ')}
                  </button>
                ))}
              </div>
              <MapSizeSelects sizeKey={sizeKey} onChange={setSizeKey} triggerClassName="h-10" className="grid grid-cols-2 gap-3" />
              <p className="text-xs text-muted-foreground">{t('common.newMapDialog.heightHint')}</p>
            </div>

            <div className="space-y-2.5">
              <Label className={SECTION_LABEL}>{t('common.newMapDialog.terrainBiome')}</Label>
              <div className="flex flex-wrap gap-2">
                {BIOME_ORDER.map((b) => (
                  <button
                    key={b} type="button" aria-pressed={!water && biomeId === b}
                    onClick={() => { setWater(false); setBiomeId(b) }}
                    className={cn(
                      'flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-[13px] transition-colors',
                      !water && biomeId === b ? 'border-2 border-primary bg-accent font-semibold' : 'border-border bg-card font-medium hover:bg-accent/50',
                    )}
                  >
                    <span className="inline-block h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: SWATCH_COLORS[b] }} />
                    {biomeName(b)}
                  </button>
                ))}
                <button
                  type="button" aria-pressed={water}
                  onClick={() => setWater(true)}
                  className={cn(
                    'flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-[13px] transition-colors',
                    water ? 'border-2 border-primary bg-accent font-semibold' : 'border-border bg-card font-medium hover:bg-accent/50',
                  )}
                >
                  <span className="inline-block h-4 w-4 rounded-full border border-black/15" style={{ backgroundColor: WATER_BASE_COLORS[WATER_ID] }} />
                  {waterTypeName(WATER_ID)}
                </button>
              </div>
            </div>
          </div>

          <aside className="flex w-[236px] shrink-0 flex-col gap-3 self-stretch rounded-xl border border-border bg-card p-4">
            <span className={SECTION_LABEL}>{t('common.newMapDialog.preview')}</span>
            <div className="flex h-[170px] items-center justify-center rounded-lg bg-muted">
              <div
                className="rounded-[3px] border border-black/20 shadow-md"
                style={{ width: previewW, height: previewH, backgroundColor: water ? WATER_BASE_COLORS[WATER_ID] : SWATCH_COLORS[biomeId] }}
              />
            </div>
            <div>
              <div className="text-xl font-bold">{selectedSize.sizeX} × {selectedSize.sizeZ}</div>
              <div className="text-[13px] text-muted-foreground">
                {t('common.newMapDialog.tilesBiome', { tiles: (selectedSize.sizeX * selectedSize.sizeZ).toLocaleString(), biome: water ? waterTypeName(WATER_ID) : biomeName(biomeId) })}
              </div>
            </div>
            <hr className="border-border" />
            <p className="text-xs text-muted-foreground">{t('common.newMapDialog.createsABlankMapWith')}</p>
          </aside>
        </div>

        <div className="flex items-center gap-2 border-t border-border bg-muted/50 px-6 py-4 shrink-0">
          <p className="flex-1 text-xs text-muted-foreground">{t('common.newMapDialog.notWritten')}</p>
          <Button variant="ghost" size="sm" data-skin-large onClick={() => onOpenChange(false)} disabled={creating}>
            {t('shared.cancel')}
          </Button>
          <Button size="sm" data-skin-large data-tour="new-map-create" onClick={handleCreate} disabled={creating || !mapName.trim() || !parseSizeKey(sizeKey)}>
            {creating ? t('common.newMapDialog.creating') : t('common.newMapDialog.createMap')}
          </Button>
        </div>
      </DraggableDialogContent>
    </Dialog>
  )
}
