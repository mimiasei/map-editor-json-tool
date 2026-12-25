// ─── Map Grid — the prefab library as a dialog with a picture of every saved copy ────────────────────────────────────────────────────────────
// Cards on the left, the chosen prefab large on the right with its layers; paste, rename and delete live there. The popover stays for quick saving.

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ClipboardPaste, Trash2 } from '@/components/ui/icons'
import { PrefabPreview } from './PrefabPreview'
import { usePrefabStore } from '@/store/usePrefabStore'
import { prefabLayerKeys } from '@/lib/map-grid/prefab-preview'
import type { Prefab } from '@/lib/map-grid/prefab-library'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onUse: (prefab: Prefab) => void
}

export function PrefabLibraryDialog({ open, onOpenChange, onUse }: Props) {
  const { t } = useTranslation()
  const prefabs = usePrefabStore((s) => s.prefabs)
  const remove = usePrefabStore((s) => s.remove)
  const rename = usePrefabStore((s) => s.rename)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = prefabs.find((p) => p.id === selectedId) ?? prefabs[0] ?? null
  const [name, setName] = useState('')
  useEffect(() => { setName(selected?.name ?? '') }, [selected?.id, selected?.name])
  const layers = (p: Prefab) => prefabLayerKeys(p.clip).map((k) => t(`mapGrid.mapGridDialog.library.layer_${k}` as never) as unknown as string)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="z-[1200] flex h-[80vh] max-w-6xl flex-col gap-3" data-nodrag>
        <DialogHeader>
          <DialogTitle>{t('mapGrid.mapGridDialog.library.title')}</DialogTitle>
          <DialogDescription>{t('mapGrid.mapGridDialog.library.titleHint')}</DialogDescription>
        </DialogHeader>
        {prefabs.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('mapGrid.mapGridDialog.library.empty')}</p>
        ) : (
          <div className="flex min-h-0 flex-1 gap-3">
            <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2 overflow-y-auto pr-1">
              {prefabs.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  onDoubleClick={() => onUse(p)}
                  className={`flex flex-col items-center gap-1 rounded border p-2 text-left ${p.id === selected?.id ? 'border-primary bg-accent' : 'border-border hover:bg-accent/50'}`}
                >
                  <div className="flex h-24 w-full items-center justify-center"><PrefabPreview clip={p.clip} box={96} /></div>
                  <span className="w-full truncate text-xs font-medium">{p.name}</span>
                  <span className="w-full truncate text-[11px] text-muted-foreground">{p.clip.width}×{p.clip.height}</span>
                </button>
              ))}
            </div>
            {selected && (
              <div className="flex w-[32rem] shrink-0 flex-col gap-2">
                <div className="flex h-[26rem] overflow-auto rounded border border-border bg-muted/30"><PrefabPreview clip={selected.clip} zoom="actual" box={0} className="m-auto" /></div>
                <div className="flex gap-1">
                  <Input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== selected.name) rename(selected.id, name) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} className="h-8 text-xs" />
                </div>
                <p className="text-xs text-muted-foreground">{t('mapGrid.mapGridDialog.library.size', { count: selected.clip.items.length, width: selected.clip.width, height: selected.clip.height })}</p>
                <p className="text-xs text-muted-foreground">{t('mapGrid.mapGridDialog.library.layers')}: {layers(selected).join(', ') || '–'}</p>
                <div className="mt-auto flex gap-1">
                  <Button size="sm" className="h-8 flex-1 gap-1 text-xs" onClick={() => onUse(selected)}><ClipboardPaste className="h-3.5 w-3.5" />{t('mapGrid.mapGridDialog.library.use')}</Button>
                  <Button variant="outline" size="sm" className="h-8 gap-1 text-xs" onClick={() => remove(selected.id)}><Trash2 className="h-3.5 w-3.5" />{t('mapGrid.mapGridDialog.library.delete')}</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
