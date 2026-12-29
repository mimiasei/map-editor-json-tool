// ─── Map Grid — prefab library popover ─────────────────────────────────────────
// Quick access from the Select row: save the copied area under a name, find a saved one and paste it (also in another map), share them as a JSON file. The
// dialog (PrefabLibraryDialog) is the roomy view. See lib/map-grid/prefab-library.ts.

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import ToolButton from './ToolButton'
import { LayerChip } from './LayerChip'
import { PrefabPreview } from './PrefabPreview'
import { PrefabLibraryDialog } from './PrefabLibraryDialog'
import { usePrefabTransfer } from './usePrefabTransfer'
import { Input } from '@/components/ui/input'
import { BookOpen, Download, Plus, Search, Trash2, Upload } from '@/components/ui/icons'
import { usePrefabStore } from '@/store/usePrefabStore'
import { usableClip, type Prefab } from '@/lib/map-grid/prefab-library'
import { COPY_LAYER_COLORS } from '@/lib/map-grid/copy-layers'
import { prefabLayerKeys } from '@/lib/map-grid/prefab-preview'
import type { ObjectClipboard } from '@/lib/map-grid/clipboard'

interface Props {
  /** The current copy, offered for saving. */
  clipboard: ObjectClipboard | null
  /** Something is selected (objects or an area). The save box only shows then: with nothing selected it would offer a copy the user is no longer looking at. */
  hasSelection: boolean
  /** Whether the loaded game data knows this object (squads are always accepted). */
  knowsSid: (sid: string, type: 0 | 2) => boolean
  /** Puts a prefab's clip on the clipboard and starts pasting it; `name` is the prefab's. */
  onUse: (clip: ObjectClipboard, note: string | null, name: string) => void
  /** The label of the tool-row button that opens the library. */
  label: string
}

export default function PrefabLibraryPopover({ clipboard, hasSelection, knowsSid, onUse, label }: Props) {
  const { t } = useTranslation()
  const prefabs = usePrefabStore((s) => s.prefabs)
  const add = usePrefabStore((s) => s.add)
  const remove = usePrefabStore((s) => s.remove)
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const { exportAll, importFile } = usePrefabTransfer(setNote)
  const lib = (key: string, opts?: Record<string, unknown>) => t(`mapGrid.mapGridDialog.library.${key}` as never, opts as never) as unknown as string
  const chip = (key: string) => t(`mapGrid.mapGridDialog.copy.chip_${key}` as never) as unknown as string

  const save = () => {
    if (!clipboard) return
    add(name || t('mapGrid.mapGridDialog.library.defaultName', { n: prefabs.length + 1 }), clipboard)
    setName('')
    setNote(t('mapGrid.mapGridDialog.library.saved'))
  }

  const use = (prefab: Prefab) => {
    const { clip, dropped } = usableClip(prefab.clip, knowsSid)
    if (!clip) { setNote(t('mapGrid.mapGridDialog.library.nothingUsable')); return }
    onUse(clip, dropped > 0 ? t('mapGrid.mapGridDialog.library.dropped', { count: dropped }) : null, prefab.name)
    setDialogOpen(false)
  }

  const shown = prefabs.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))

  return (
    <>
    <PrefabLibraryDialog open={dialogOpen} onOpenChange={setDialogOpen} onUse={use} />
    <Popover onOpenChange={(o) => { if (!o) { setNote(null); setQuery('') } }}>
      <PopoverTrigger asChild>
        <ToolButton
          icon={<BookOpen />}
          text={label}
          label={label}
          title={`${t('mapGrid.mapGridDialog.library.title')}: ${t('mapGrid.mapGridDialog.library.titleHint')}`}
          badge={prefabs.length > 0 ? <span className="rounded-full bg-primary px-1.5 text-[10px] font-semibold leading-4 text-primary-foreground">{prefabs.length}</span> : undefined}
        />
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" collisionPadding={8} className="z-[1100] w-[24rem] space-y-2.5 p-3" data-nodrag>
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4" />
          <span className="text-sm font-semibold">{lib('title')}</span>
          <span className="text-[11px] text-muted-foreground">{lib('savedTotal', { count: prefabs.length })}</span>
          <Button variant="outline" size="sm" className="ml-auto h-7 text-xs" disabled={prefabs.length === 0} onClick={() => setDialogOpen(true)}>{lib('openLibrary')}</Button>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5">
          <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={lib('search')} className="h-8 border-0 bg-transparent px-0 text-xs shadow-none focus-visible:ring-0" />
        </div>

        {hasSelection && <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/10 p-2">
          <div className="flex items-start gap-2">
            <Plus className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="text-xs font-semibold">{lib('saveCurrent')}</p>
              {clipboard ? (
                <div className="mt-1 space-y-1">
                  <p className="text-[11px] text-muted-foreground">{t('mapGrid.mapGridDialog.copy.pasteMeta', { width: clipboard.width, height: clipboard.height, objects: clipboard.items.length })}</p>
                  <div className="flex flex-wrap gap-1">{prefabLayerKeys(clipboard).map((k) => <LayerChip key={k} color={COPY_LAYER_COLORS[k]}>{chip(k)}</LayerChip>)}</div>
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">{lib('copyFirst')}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save() }}
              placeholder={lib('namePlaceholder')}
              className="h-7 flex-1 text-xs"
              disabled={!clipboard}
            />
            <Button size="sm" className="h-7 text-xs" disabled={!clipboard} onClick={save}>{lib('save')}</Button>
          </div>
        </div>}

        <div className="max-h-72 space-y-0.5 overflow-y-auto">
          {prefabs.length === 0 && <p className="p-3 text-xs text-muted-foreground">{lib('empty')}</p>}
          {prefabs.length > 0 && shown.length === 0 && <p className="p-3 text-xs text-muted-foreground">{lib('noMatches')}</p>}
          {shown.map((p) => (
            // The whole row pastes the prefab; Delete is a separate, roomy button beside it so a miss does not paste.
            <div key={p.id} className="group flex items-stretch gap-1">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1.5 text-left hover:bg-accent" onClick={() => use(p)} title={lib('use')}>
                <div className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted/40"><PrefabPreview clip={p.clip} box={44} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{p.name}</p>
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {p.clip.width}×{p.clip.height} · {p.clip.items.length}
                    {prefabLayerKeys(p.clip).map((k) => <span key={k} className="h-1.5 w-1.5 rounded-full" style={{ background: COPY_LAYER_COLORS[k] }} title={chip(k)} />)}
                  </p>
                </div>
              </button>
              <Button variant="ghost" size="icon" className="h-auto w-10 shrink-0 self-stretch rounded-lg text-muted-foreground opacity-0 hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove(p.id)} title={lib('delete')}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={() => void importFile()}>
            <Upload className="h-3.5 w-3.5" />{lib('import')}
          </Button>
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" disabled={prefabs.length === 0} onClick={() => void exportAll()}>
            <Download className="h-3.5 w-3.5" />{lib('export')}
          </Button>
          {note && <span className="ml-1 text-xs text-muted-foreground">{note}</span>}
        </div>
      </PopoverContent>
    </Popover>
    </>
  )
}
