// ─── Map Grid — the prefab library as a dialog with a picture of every saved copy ────────────────────────────────────────────────────────────
// Cards on the left (searchable, filterable by layer, sortable), the chosen prefab on the right at the Map Grid's 100 % zoom or fitted, with its layers;
// paste, rename and delete live there. The popover stays for quick saving.

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ClipboardPaste, Download, Search, Trash2, Upload } from '@/components/ui/icons'
import { LayerChip } from './LayerChip'
import { PrefabPreview } from './PrefabPreview'
import { usePrefabTransfer } from './usePrefabTransfer'
import { usePrefabStore } from '@/store/usePrefabStore'
import { COPY_LAYER_COLORS } from '@/lib/map-grid/copy-layers'
import { matchesPrefabFilter, prefabLayerKeys, type PrefabFilter, type PrefabSort } from '@/lib/map-grid/prefab-preview'
import type { Prefab } from '@/lib/map-grid/prefab-library'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onUse: (prefab: Prefab) => void
}

const FILTERS: PrefabFilter[] = ['all', 'terrain', 'roads', 'rivers', 'objects']
const SORTS: PrefabSort[] = ['newest', 'name', 'size']

export function PrefabLibraryDialog({ open, onOpenChange, onUse }: Props) {
  const { t, i18n } = useTranslation()
  const lib = (key: string, opts?: Record<string, unknown>) => t(`mapGrid.mapGridDialog.library.${key}` as never, opts as never) as unknown as string
  const chip = (key: string) => t(`mapGrid.mapGridDialog.copy.chip_${key}` as never) as unknown as string
  const prefabs = usePrefabStore((s) => s.prefabs)
  const remove = usePrefabStore((s) => s.remove)
  const rename = usePrefabStore((s) => s.rename)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PrefabFilter>('all')
  const [sort, setSort] = useState<PrefabSort>('newest')
  const [zoom, setZoom] = useState<'fit' | 'actual'>('actual')
  const [note, setNote] = useState<string | null>(null)
  const { exportAll, importFile } = usePrefabTransfer(setNote)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = prefabs.filter((p) => p.name.toLowerCase().includes(q) && matchesPrefabFilter(p.clip, filter))
    if (sort === 'name') return list.sort((a, b) => a.name.localeCompare(b.name))
    if (sort === 'size') return list.sort((a, b) => b.clip.width * b.clip.height - a.clip.width * a.clip.height)
    return list.sort((a, b) => b.savedAt - a.savedAt)
  }, [prefabs, query, filter, sort])
  const selected = shown.find((p) => p.id === selectedId) ?? shown[0] ?? null
  useEffect(() => { setName(selected?.name ?? '') }, [selected?.id, selected?.name])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="z-[1200] flex h-[80vh] max-w-6xl flex-col gap-3" data-nodrag>
        <DialogHeader className="pr-8">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <DialogTitle>{lib('title')}</DialogTitle>
              <DialogDescription>{lib('titleHint')}</DialogDescription>
            </div>
            <div className="flex w-56 items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={lib('search')} className="h-8 border-0 bg-transparent px-0 text-xs shadow-none focus-visible:ring-0" />
            </div>
            <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => void importFile()}><Upload className="h-3.5 w-3.5" />{lib('import')}</Button>
            <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" disabled={prefabs.length === 0} onClick={() => void exportAll()}><Download className="h-3.5 w-3.5" />{lib('export')}</Button>
          </div>
        </DialogHeader>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        {prefabs.length === 0 ? (
          <p className="text-sm text-muted-foreground">{lib('empty')}</p>
        ) : (
          <div className="flex min-h-0 flex-1 gap-4">
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {FILTERS.map((f) => (
                  <LayerChip key={f} color="currentColor" on={filter === f} onClick={() => setFilter(f)}>
                    {f === 'all' ? lib('filterAll', { count: prefabs.length }) : lib(`filter_${f}`)}
                  </LayerChip>
                ))}
                <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
                  {lib('sortLabel')}
                  <select value={sort} onChange={(e) => setSort(e.target.value as PrefabSort)} className="h-7 rounded-md border border-border bg-background px-1.5 text-xs text-foreground">
                    {SORTS.map((s) => <option key={s} value={s}>{lib(`sort_${s}`)}</option>)}
                  </select>
                </label>
              </div>
              {shown.length === 0 && <p className="text-sm text-muted-foreground">{lib('noMatches')}</p>}
              <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 overflow-y-auto pr-1">
                {shown.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedId(p.id)}
                    onDoubleClick={() => onUse(p)}
                    className={`flex flex-col gap-2 rounded-xl border p-2.5 text-left transition-colors ${p.id === selected?.id ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-accent/50'}`}
                  >
                    <div className="flex h-28 w-full items-center justify-center overflow-hidden rounded-lg bg-muted/40"><PrefabPreview clip={p.clip} box={112} /></div>
                    <span className="w-full truncate text-xs font-semibold">{p.name}</span>
                    <span className="flex w-full items-center gap-1.5 text-[11px] text-muted-foreground">
                      {p.clip.width}×{p.clip.height}
                      {prefabLayerKeys(p.clip).map((k) => <span key={k} className="h-1.5 w-1.5 rounded-full" style={{ background: COPY_LAYER_COLORS[k] }} title={chip(k)} />)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {selected && (
              <div className="flex w-[32rem] shrink-0 flex-col gap-3 border-l border-border pl-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold">{lib('preview')}</span>
                  <div className="ml-auto flex gap-0.5 rounded-lg bg-muted p-0.5">
                    {(['fit', 'actual'] as const).map((z) => (
                      <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)} className={`rounded-md px-2.5 py-1 text-[11px] font-medium ${zoom === z ? 'bg-background text-foreground shadow-sm ring-1 ring-primary/40' : 'text-muted-foreground hover:text-foreground'}`}>
                        {lib(z === 'fit' ? 'zoomFit' : 'zoomActual')}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex h-[24rem] overflow-auto rounded-lg border border-border bg-muted/30">
                  <PrefabPreview clip={selected.clip} zoom={zoom} box={zoom === 'fit' ? 380 : 0} className="m-auto" />
                </div>
                <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== selected.name) rename(selected.id, name) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className="h-8 text-sm font-semibold" />
                <dl className="grid grid-cols-[5rem_1fr] gap-x-2 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">{lib('metaSize')}</dt><dd>{selected.clip.width} × {selected.clip.height}</dd>
                  <dt className="text-muted-foreground">{lib('metaObjects')}</dt><dd>{selected.clip.items.length}</dd>
                  <dt className="text-muted-foreground">{lib('metaSaved')}</dt><dd>{new Date(selected.savedAt).toLocaleDateString(i18n.language)}</dd>
                </dl>
                <div className="space-y-1.5">
                  <p className="text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{lib('layers')}</p>
                  <div className="flex flex-wrap gap-1.5">{prefabLayerKeys(selected.clip).map((k) => <LayerChip key={k} color={COPY_LAYER_COLORS[k]}>{chip(k)}</LayerChip>)}</div>
                </div>
                <div className="mt-auto flex gap-2">
                  <Button size="sm" className="h-9 flex-1 gap-1.5 text-xs" onClick={() => onUse(selected)}><ClipboardPaste className="h-4 w-4" />{lib('pasteOnMap')}</Button>
                  <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={() => remove(selected.id)}><Trash2 className="h-4 w-4" />{lib('deleteShort')}</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
