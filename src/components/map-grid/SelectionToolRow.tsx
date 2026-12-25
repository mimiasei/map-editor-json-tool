// ─── Map Grid — the Select tool's actions, as icons in the tool row ───────────
// Replaces the selection toaster. The row sits left-aligned after the Select button while Select (or pasting) is on. Delete has no icon: the Delete key
// is the way, and its confirmation (it names the count, a tester once took a trash icon for something else) shows at the end of this row.

import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Slider } from '@/components/ui/slider'
import { ClipboardCopy, ClipboardPaste, FlipHorizontal, Droplets, Freehand, Loader2, Percent, RectSelect, Repeat, RotateCw, Sparkles, SquareDashed, Trash2, Clean, Layers, X } from '@/components/ui/icons'
import ToolButton from './ToolButton'
import { COPY_LAYER_KEYS, type CopyLayers } from '@/lib/map-grid/copy-layers'

/** The Select actions that work on a selection or area; the repeat key (T) runs the last one used again. */
export type RepeatAction = 'fill' | 'beautify' | 'copy' | 'turn' | 'scale'

interface Props {
  mode: 'select' | 'paste'
  selectedCount: number
  canEdit: boolean
  hasClipboard: boolean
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
  /** The prefab library icon, rendered by the caller (it owns the clipboard and paste hand-over). */
  prefabs: ReactNode
  onCopy: () => void
  onPaste: () => void
  onFlip: () => void
  onTurn: () => void
  onScale: () => void
  onClearSelection: () => void
  onDeleteConfirm: () => void
  onDeleteCancel: () => void
  /** The last thing the Select tool had to say (a library note, the result of Fill area). */
  note: string | null
}

export default function SelectionToolRow(p: Props) {
  const { t } = useTranslation()
  const c = (key: string) => t(`mapGrid.mapGridDialog.copy.${key}` as never) as unknown as string
  const none = p.selectedCount === 0
  const dot = (a: RepeatAction, icon: ReactNode) => (p.repeatAction === a ? <span className="relative inline-flex">{icon}<span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden /></span> : icon)
  // A state marker, not the pressed look: `active` enlarges the icon, which made a fuzzy edge that is on by default look permanently hovered.
  const marked = (on: boolean, icon: ReactNode) => (on ? <span className="relative inline-flex text-primary">{icon}<span className="absolute -right-1.5 -top-1 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden /></span> : icon)
  const allLayers = COPY_LAYER_KEYS.every((k) => p.copyLayers[k])
  const extraLayers = p.copyLayers.terrain || p.copyLayers.roads || p.copyLayers.rivers || p.copyLayers.zones
  const sep = <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden />

  return (
    <div className="flex items-center gap-0.5" data-nodrag>
      {p.mode === 'select' && (
        <ToolButton
          icon={p.shape === 'rectangle' ? <RectSelect /> : <Freehand />}
          label={c(p.shape === 'rectangle' ? 'shapeRectangle' : 'shapeLasso')}
          title={p.shape === 'lasso' ? c('lassoHint') : c('hint')}
          onClick={() => p.onShape(p.shape === 'rectangle' ? 'lasso' : 'rectangle')}
        />
      )}
      {sep}
      {p.mode === 'select' && (
        <Popover>
          <PopoverTrigger asChild>
            <ToolButton icon={marked(extraLayers, <Layers />)} label={c('copyLayers')} title={c('copyLayersTitle')} />
          </PopoverTrigger>
          <PopoverContent side="bottom" align="start" className="z-[1100] w-60 space-y-2 p-2 text-xs" data-nodrag>
            <label className="flex items-center justify-between gap-2 border-b border-border pb-2 font-medium">
              <span>{c('layerAll')}</span>
              <Switch checked={allLayers} onCheckedChange={(on) => p.onCopyLayers({ objects: on, ground: on, terrain: on, roads: on, rivers: on, zones: on })} />
            </label>
            {COPY_LAYER_KEYS.map((key) => (
              <label key={key} className="flex items-center justify-between gap-2" title={key === 'objects' ? undefined : c('layerNeedsArea')}>
                <span>{c(`layer_${key}`)}</span>
                <Switch checked={p.copyLayers[key]} onCheckedChange={(on) => p.onCopyLayers({ ...p.copyLayers, [key]: on })} />
              </label>
            ))}
          </PopoverContent>
        </Popover>
      )}
      {p.mode === 'select' && <ToolButton icon={dot('copy', <ClipboardCopy />)} label={c('copy')} hotkeyId="gridCopy" title={c('copyTitle')} disabled={none && p.areaCount === 0} onClick={p.onCopy} />}
      <ToolButton icon={<ClipboardPaste />} label={c('paste')} hotkeyId="gridPaste" title={c('pasteTitle')} disabled={!p.hasClipboard || p.mode === 'paste'} onClick={p.onPaste} />
      {p.mode === 'paste' && <ToolButton icon={<FlipHorizontal />} label={c('flip')} hotkeyId="gridFlip" title={c('flipTitle')} onClick={p.onFlip} />}
      {(p.mode === 'paste' || p.canEdit) && (
        <ToolButton icon={dot('turn', <RotateCw />)} label={c('turn')} hotkeyId="gridRotate" title={c('rotateTitle')} disabled={p.mode === 'select' && none} onClick={p.onTurn} />
      )}
      {p.prefabs}
      {p.mode === 'select' && p.canEdit && p.canScale && <ToolButton icon={dot('scale', <Percent />)} label={c('scale')} onClick={p.onScale} />}
      {p.mode === 'select' && (
        <>
          {sep}
          <ToolButton icon={<X />} label={c('clearSelection')} title={`${c('clearSelection')} (Esc)`} disabled={none} onClick={p.onClearSelection} />
          <ToolButton icon={marked(p.areaCount > 0, <SquareDashed />)} label={c('deselectArea')} hotkeyId="gridDeselect" disabled={p.areaCount === 0} onClick={p.onDeselectArea} />
          <ToolButton icon={<Repeat />} label={c('invertArea')} hotkeyId="gridInvertSelection" onClick={p.onInvertArea} />
          <Popover>
            <PopoverTrigger asChild>
              <ToolButton icon={marked(p.fuzzyEdge, <Droplets />)} label={c('fuzzyEdge')} title={c('fuzzyEdgeTitle')} />
            </PopoverTrigger>
            <PopoverContent side="bottom" align="start" className="z-[1100] w-48 space-y-2 p-2 text-xs" data-nodrag>
              <label className="flex items-center justify-between gap-2" title={c('fuzzyEdgeTitle')}>
                <span>{c('fuzzyEdge')}</span>
                <Switch checked={p.fuzzyEdge} onCheckedChange={(on) => p.onFuzzyEdge(on)} />
              </label>
              <div className={`space-y-1 ${p.fuzzyEdge ? '' : 'opacity-40'}`}>
                <div className="flex justify-between"><span>{c('edgeWidth')}</span><span className="tabular-nums">{p.fuzzyEdgeWidth}</span></div>
                <Slider min={1} max={5} step={1} disabled={!p.fuzzyEdge} value={[p.fuzzyEdgeWidth]} onValueChange={([w]) => p.onFuzzyEdge(true, w)} />
              </div>
            </PopoverContent>
          </Popover>
          {p.onFillArea && (
            <>
              {sep}
              <ToolButton
                icon={p.filling ? <Loader2 className="animate-spin" /> : dot('fill', <Sparkles />)}
                label={t('mapGrid.mapGridDialog.copy.fillArea')}
                title={t('mapGrid.mapGridDialog.copy.fillAreaTitle')}
                disabled={p.areaCount === 0 || p.filling || !p.canEdit}
                onClick={p.onFillArea}
              />
              {p.onBeautify && (
                <Popover>
                  <PopoverTrigger asChild>
                    <ToolButton
                      icon={p.beautifying ? <Loader2 className="animate-spin" /> : dot('beautify', <Clean />)}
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
            </>
          )}
        </>
      )}
      {p.deleteConfirming && (
        <div className="ml-2 flex items-center gap-1 text-xs">
          <span className="font-medium text-destructive">{t('mapGrid.mapGridDialog.copy.deleteCount', { count: p.selectedCount })}</span>
          <Button variant="destructive" size="sm" className="h-7 text-xs" onClick={p.onDeleteConfirm}>
            <Trash2 className="h-3.5 w-3.5" />{c('deleteNow')}
          </Button>
          <Button variant="outline" size="sm" className="h-7 text-xs" onClick={p.onDeleteCancel}>{c('keep')}</Button>
        </div>
      )}
      {p.note && <span className="ml-2 max-w-[28rem] truncate text-xs text-muted-foreground" title={p.note}>{p.note}</span>}
    </div>
  )
}
