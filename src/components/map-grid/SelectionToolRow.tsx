// ─── Map Grid — the Select tool's bar ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Replaces the selection toaster. It sits after the Select chip while Select (or pasting) is on. Select shows the actions grouped by job, each labelled, with
// the layers a copy takes always visible as chips underneath; pasting swaps the bar for what is being pasted and how to place it. Delete has no button: the
// Delete key is the way, and its confirmation (it names the count, a tester once took a trash icon for something else) shows at the end of the chips row.

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { useSelectBarStore } from '@/store/useSelectBarStore'
import { ChevronDown, ChevronRight, ClipboardCopy, ClipboardPaste, FlipHorizontal,Droplets, Freehand, Loader2, RectSelect, Repeat, RotateCw, Sparkles, SquareDashed, Trash2, Clean, Layers, Percent, X } from '@/components/ui/icons'
import ToolButton from './ToolButton'
import { LayerChip } from './LayerChip'
import { PrefabPreview } from './PrefabPreview'
import { COPY_LAYER_COLORS, COPY_LAYER_KEYS, type CopyLayers } from '@/lib/map-grid/copy-layers'
import { prefabLayerKeys } from '@/lib/map-grid/prefab-preview'
import type { ObjectClipboard } from '@/lib/map-grid/clipboard'

/** The Select actions that work on a selection or area; the repeat key (T) runs the last one used again. */
export type RepeatAction = 'fill' | 'beautify' | 'copy' | 'turn' | 'scale'

interface Props {
  mode: 'select' | 'paste'
  selectedCount: number
  canEdit: boolean
  hasClipboard: boolean
  /** What is on the clipboard, for the paste bar. */
  clipboard: ObjectClipboard | null
  /** The library prefab being pasted, when it came from the library. */
  pasteName: string | null
  /** The selection holds encounters the scaler can work on. */
  canScale: boolean
  deleteConfirming: boolean
  shape: 'rectangle' | 'lasso'
  onShape: (shape: 'rectangle' | 'lasso') => void
  /** Tiles in the selection area painting is limited to (0 = none). */
  areaCount: number
  fuzzyEdge: boolean
  fuzzyEdgeWidth: number
  onFuzzyEdge: (on: boolean, width?: number) => void
  onDeselectArea: () => void
  onInvertArea: () => void
  /** Fills the area like Finish does; null when there is no catalog (nothing to place from). */
  onFillArea: (() => void) | null
  filling: boolean
  /** Beautify: the generator's cosmetic rules inside the area; null when there is no catalog. */
  onBeautify: (() => void) | null
  beautifying: boolean
  smoothGround: boolean
  /** What copy takes: objects, water and elevation, terrain, roads, rivers, zone paint. */
  copyLayers: CopyLayers
  onCopyLayers: (layers: CopyLayers) => void
  onSmoothGround: (on: boolean) => void
  /** The action the repeat key would run; its icon carries a dot. */
  repeatAction: RepeatAction | null
  /** The prefab library button, rendered by the caller (it owns the clipboard and paste hand-over). */
  prefabs: ReactNode
  onCopy: () => void
  onPaste: () => void
  onCancelPaste: () => void
  onFlip: () => void
  onTurn: () => void
  onScale: () => void
  onClearSelection: () => void
  onDeleteConfirm: () => void
  onDeleteCancel: () => void
  /** The last thing the Select tool had to say (a library note, the result of Fill area). */
  note: string | null
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="px-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="flex items-center gap-0.5">{children}</div>
    </div>
  )
}

const Divider = () => <span className="my-0.5 w-px self-stretch bg-border" aria-hidden />

export default function SelectionToolRow(p: Props) {
  const { t } = useTranslation()
  const c = (key: string) => t(`mapGrid.mapGridDialog.copy.${key}` as never) as unknown as string
  const none = p.selectedCount === 0
  const dot = (a: RepeatAction, icon: ReactNode) => (p.repeatAction === a ? <span className="relative inline-flex">{icon}<span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden /></span> : icon)
  const allLayers = COPY_LAYER_KEYS.every((k) => p.copyLayers[k])
  const tileLayerOn = COPY_LAYER_KEYS.some((k) => k !== 'objects' && p.copyLayers[k])
  const needsArea = tileLayerOn && p.areaCount === 0
  const stripHidden = useSelectBarStore((s) => s.copyStripHidden)
  const setStripHidden = useSelectBarStore((s) => s.setCopyStripHidden)
  const onLayers = COPY_LAYER_KEYS.filter((k) => p.copyLayers[k])

  if (p.mode === 'paste') {
    const clip = p.clipboard
    return (
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2 py-2" data-nodrag>
        {clip && <div className="flex h-12 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted/40"><PrefabPreview clip={clip} box={48} /></div>}
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{p.pasteName ? t('mapGrid.mapGridDialog.copy.pastingNamed', { name: p.pasteName }) : c('pastingCopy')}</p>
          {clip && <p className="text-[11px] text-muted-foreground">{t('mapGrid.mapGridDialog.copy.pasteMeta', { width: clip.width, height: clip.height, objects: clip.items.length })}</p>}
        </div>
        <Divider />
        <ToolButton icon={<FlipHorizontal />} text={c('flip')} label={c('flip')} hotkeyId="gridFlip" title={c('flipTitle')} onClick={p.onFlip} />
        <ToolButton icon={<RotateCw />} text={c('turn')} label={c('turn')} hotkeyId="gridRotate" title={c('rotateTitle')} onClick={p.onTurn} />
        <Divider />
        {clip && (
          <div className="flex flex-col gap-1">
            <span className="px-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{c('willWrite')}</span>
            <div className="flex flex-wrap gap-1">
              {prefabLayerKeys(clip).map((k) => <LayerChip key={k} color={COPY_LAYER_COLORS[k]}>{c(`chip_${k}`)}</LayerChip>)}
            </div>
          </div>
        )}
        <Group label={c('groupLibrary')}>{p.prefabs}</Group>
        <span className="ml-auto text-xs text-muted-foreground">{c('pasteHint')}</span>
        <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={p.onCancelPaste}><X className="h-3.5 w-3.5" />{t('shared.cancel')}</Button>
        {p.note && <span className="max-w-[28rem] truncate text-xs text-muted-foreground" title={p.note}>{p.note}</span>}
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 py-2" data-nodrag>
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <Group label={c('groupShape')}>
          <div className="flex gap-0.5 rounded-lg bg-muted p-0.5">
            {(['rectangle', 'lasso'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={p.shape === s}
                title={s === 'lasso' ? c('lassoHint') : c('hint')}
                onClick={() => p.onShape(s)}
                className={`flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${p.shape === s ? 'bg-background text-foreground shadow-sm ring-1 ring-primary/40' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {s === 'rectangle' ? <RectSelect className="h-3.5 w-3.5" /> : <Freehand className="h-3.5 w-3.5" />}
                {c(s === 'rectangle' ? 'shapeRectangle' : 'shapeLasso')}
              </button>
            ))}
          </div>
        </Group>
        <Divider />
        <Group label={c('groupSelection')}>
          <ToolButton icon={<Repeat />} text={c('invertArea')} label={c('invertArea')} hotkeyId="gridInvertSelection" onClick={p.onInvertArea} />
          <ToolButton icon={<SquareDashed className={p.areaCount > 0 ? 'text-primary' : ''} />} text={c('deselectArea')} label={c('deselectArea')} hotkeyId="gridDeselect" disabled={p.areaCount === 0} onClick={p.onDeselectArea} />
          <ToolButton icon={<X />} text={c('clearSelection')} label={c('clearSelection')} title={`${c('clearSelection')} (Esc)`} disabled={none} onClick={p.onClearSelection} />
        </Group>
        <Divider />
        <Group label={c('groupClipboard')}>
          <ToolButton icon={dot('copy', <ClipboardCopy />)} text={c('copy')} label={c('copy')} hotkeyId="gridCopy" title={c('copyTitle')} disabled={none && p.areaCount === 0} onClick={p.onCopy} />
          <ToolButton icon={<ClipboardPaste />} text={c('paste')} label={c('paste')} hotkeyId="gridPaste" title={c('pasteTitle')} disabled={!p.hasClipboard} onClick={p.onPaste} />
          {p.canEdit && <ToolButton icon={dot('turn', <RotateCw />)} text={c('turn')} label={c('turn')} hotkeyId="gridRotate" title={c('rotateTitle')} disabled={none} onClick={p.onTurn} />}
          {p.canEdit && p.canScale && <ToolButton icon={dot('scale', <Percent />)} text={c('scale')} label={c('scale')} onClick={p.onScale} />}
        </Group>
        <Divider />
        <Group label={c('groupLibrary')}>{p.prefabs}</Group>
        {p.onFillArea && (
          <>
            <Divider />
            <Group label={c('groupArea')}>
              <ToolButton
                icon={p.filling ? <Loader2 className="animate-spin" /> : dot('fill', <Sparkles />)}
                text={c('fillArea')}
                label={c('fillArea')}
                title={c('fillAreaTitle')}
                disabled={p.areaCount === 0 || p.filling || !p.canEdit}
                onClick={p.onFillArea}
              />
              {p.onBeautify && (
                <Popover>
                  <PopoverTrigger asChild>
                    <ToolButton
                      icon={p.beautifying ? <Loader2 className="animate-spin" /> : dot('beautify', <Clean />)}
                      text={c('beautify')}
                      label={c('beautify')}
                      title={c('beautifyTitle')}
                      disabled={p.areaCount === 0 || p.beautifying || p.filling || !p.canEdit}
                    />
                  </PopoverTrigger>
                  <PopoverContent side="bottom" align="start" className="z-[1100] w-60 space-y-2 p-2 text-xs" data-nodrag>
                    <label className="flex items-center justify-between gap-2" title={c('smoothGroundTitle')}>
                      <span>{c('smoothGround')}</span>
                      <Switch checked={p.smoothGround} onCheckedChange={p.onSmoothGround} />
                    </label>
                    <Button size="sm" className="h-7 w-full text-xs" disabled={p.areaCount === 0 || p.beautifying || p.filling || !p.canEdit} onClick={p.onBeautify}>
                      <Clean className="h-3.5 w-3.5" />{c('runBeautify')}
                    </Button>
                  </PopoverContent>
                </Popover>
              )}
            </Group>
          </>
        )}
        <div className="ml-auto flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-xs" title={c('summaryTitle')}>
          <span className="text-muted-foreground">{c('summaryObjects')}</span><span className="font-semibold tabular-nums">{p.selectedCount}</span>
          <span className="text-muted-foreground" aria-hidden>·</span>
          <span className="text-muted-foreground">{c('summaryTiles')}</span><span className="font-semibold tabular-nums">{p.areaCount}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
        <button
          type="button"
          className="flex items-center gap-2 rounded-md text-xs font-semibold hover:text-primary"
          aria-expanded={!stripHidden}
          title={c(stripHidden ? 'stripShow' : 'stripHide')}
          onClick={() => setStripHidden(!stripHidden)}
        >
          {stripHidden ? <ChevronRight className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          <Layers className="h-4 w-4 text-muted-foreground" />
          {c('whatToCopy')}
        </button>
        {stripHidden ? (
          // One line that still says what a copy will take, so folding the strip never hides a setting you forgot about.
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {onLayers.length === 0 && <span className="text-muted-foreground">{c('copyNothing')}</span>}
            {onLayers.map((key) => (
              <span key={key} className={`inline-flex items-center gap-1.5 ${key !== 'objects' && p.areaCount === 0 ? 'opacity-50' : ''}`}>
                <span className="h-2 w-2 rounded-full" style={{ background: COPY_LAYER_COLORS[key] }} aria-hidden />
                {c(`chip_${key}`)}
              </span>
            ))}
            {p.fuzzyEdge && <span className="text-muted-foreground">{c('fuzzyEdge')} · {p.fuzzyEdgeWidth}</span>}
          </div>
        ) : (
          <>
        <LayerChip color="currentColor" on={allLayers} onClick={() => p.onCopyLayers({ objects: !allLayers, ground: !allLayers, terrain: !allLayers, roads: !allLayers, rivers: !allLayers, zones: !allLayers })}>{c('layerAll')}</LayerChip>
        {COPY_LAYER_KEYS.map((key) => (
          <LayerChip
            key={key}
            color={COPY_LAYER_COLORS[key]}
            on={p.copyLayers[key]}
            dim={key !== 'objects' && p.areaCount === 0}
            title={key === 'objects' ? c(`layer_${key}`) : `${c(`layer_${key}`)}: ${c('layerNeedsArea')}`}
            onClick={() => p.onCopyLayers({ ...p.copyLayers, [key]: !p.copyLayers[key] })}
          >
            {c(`chip_${key}`)}
          </LayerChip>
        ))}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <Droplets className="h-4 w-4 text-muted-foreground" />
        <label className="flex items-center gap-2 text-xs" title={c('fuzzyEdgeTitle')}>
          <span className={p.fuzzyEdge ? '' : 'text-muted-foreground'}>{c('fuzzyEdge')}</span>
          <Switch checked={p.fuzzyEdge} onCheckedChange={(on) => p.onFuzzyEdge(on)} />
        </label>
        {p.fuzzyEdge && (
          <div className="flex items-center gap-2 text-xs" title={c('edgeWidth')}>
            <Slider className="w-24" min={1} max={5} step={1} value={[p.fuzzyEdgeWidth]} onValueChange={([w]) => p.onFuzzyEdge(true, w)} />
            <span className="tabular-nums">{p.fuzzyEdgeWidth}</span>
          </div>
        )}
          </>
        )}
        {p.deleteConfirming && (
          <div className="ml-auto flex items-center gap-1 text-xs">
            <span className="font-medium text-destructive">{t('mapGrid.mapGridDialog.copy.deleteCount', { count: p.selectedCount })}</span>
            <Button variant="destructive" size="sm" className="h-7 text-xs" onClick={p.onDeleteConfirm}>
              <Trash2 className="h-3.5 w-3.5" />{c('deleteNow')}
            </Button>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={p.onDeleteCancel}>{c('keep')}</Button>
          </div>
        )}
      </div>
      {((needsArea && !stripHidden) || p.note) && (
        <p className="truncate text-[11px] text-muted-foreground" title={p.note ?? undefined}>{p.note ?? c('layerNeedsAreaNote')}</p>
      )}
    </div>
  )
}
