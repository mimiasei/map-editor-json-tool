// ─── Map Grid — Favorites ─────────────────────────────────────────────────────
// A movable panel with the favorites list in a three-column grid: click an object to place it, click a category to place random objects
// of it (matched to each tile's terrain). The list can be saved to a file and loaded again, like a playlist. Adding goes through the
// right-click menu (AppContextMenu); this panel also has a picker for categories.

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { BookBookmark, Cancel, Check, ChevronDown, Plus, Trash2 } from '@/components/ui/icons'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CatalogIcon } from '@/lib/catalog/thumbnails'
import { localName } from '@/lib/catalog/local-name'
import type { GameCatalog } from '@/lib/catalog/types'
import { objectRender } from '@/lib/object-render/render-index'
import { objectSizeLabel } from '@/lib/map-grid/object-size'
import { FAVORITE_CATEGORY_IDS, favoriteCategoryLabel, favoriteCategoryPool, favoriteKey, parseFavorites, serializeFavorites, type FavoriteEntry } from '@/lib/favorites/favorite-categories'
import { confirmDialog, openFile, saveFile } from '@/lib/native-fs'
import { useDraggableOffset } from '@/hooks/useDraggableOffset'
import { useFavoritesStore } from '@/store/useFavoritesStore'

interface Props {
  catalog: GameCatalog | null
  /** What is being placed now, to highlight its cell. */
  placingSid: string | null
  placingCategoryId: string | null
  onPlaceObject: (sid: string) => void
  onPlaceCategory: (id: string) => void
  onClose: () => void
}

const STORAGE_KEY = 'oe-favorites-toaster-offset'
/** The panel's CSS top (top-24), which the drag range has to account for. */
const TOP = 96
const SIZE_KEY = 'oe-favorites-toaster-size'
const DEFAULT_SIZE = { w: 352, h: 340 }

/** The size the user dragged the panel to (a fixed size: more favorites scroll, they do not make the panel taller). */
function loadSize(): { w: number; h: number } {
  try {
    const raw = JSON.parse(localStorage.getItem(SIZE_KEY) ?? 'null') as { w?: number; h?: number } | null
    if (raw && Number.isFinite(raw.w) && Number.isFinite(raw.h)) return { w: raw.w as number, h: raw.h as number }
  } catch { /* not remembered */ }
  return DEFAULT_SIZE
}

export default function FavoritesToaster({ catalog, placingSid, placingCategoryId, onPlaceObject, onPlaceCategory, onClose }: Props) {
  const { t } = useTranslation()
  const { ref, offset, handleProps } = useDraggableOffset(STORAGE_KEY, 'top-left', t('mapGrid.mapGridDialog.toasterMoveTitle'), TOP)
  const { lists, activeId, name, favorites, toggle, remove, move, setActive, addList, removeList } = useFavoritesStore()
  const [naming, setNaming] = useState<string | null>(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [initialSize] = useState(loadSize)
  // The browser's own resize grip changes the inline size; this only remembers it.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let timer: number | undefined
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => { try { localStorage.setItem(SIZE_KEY, JSON.stringify({ w: el.offsetWidth, h: el.offsetHeight })) } catch { /* not remembered */ } }, 300)
    })
    observer.observe(el)
    return () => { observer.disconnect(); window.clearTimeout(timer) }
  }, [ref])

  const byId = useMemo(() => new Map((catalog?.mapObjects ?? []).map((o) => [o.id, o])), [catalog])
  // Categories with nothing in them (campaign-only ones) are not offered.
  const categories = useMemo(() => FAVORITE_CATEGORY_IDS.filter((id) => favoriteCategoryPool(id, catalog?.mapObjects ?? []).length > 0), [catalog])

  const save = async () => {
    setError(null)
    try { await saveFile(serializeFavorites(name, favorites), `${name.replace(/[\\/:*?"<>|]/g, '_')}.favorites.json`) } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }
  const load = async () => {
    setError(null)
    try {
      const file = await openFile()
      if (!file) return
      const parsed = parseFavorites(file.content)
      // A loaded file becomes a list of its own, so nothing already here is overwritten.
      addList(parsed.name, parsed.favorites)
    } catch (e) {
      setError(t('mapGrid.favorites.loadFailed', { message: e instanceof Error ? e.message : String(e) }))
    }
  }

  const createList = () => {
    if (naming === null) return
    addList(naming)
    setNaming(null)
  }
  const deleteList = async () => {
    if (await confirmDialog(t('mapGrid.favorites.deleteConfirm', { name }))) removeList(activeId)
  }

  const cell = (f: FavoriteEntry, index: number) => {
    const key = favoriteKey(f)
    const object = f.kind === 'object' ? byId.get(f.sid) : undefined
    const pool = f.kind === 'category' ? favoriteCategoryPool(f.id, catalog?.mapObjects ?? []) : []
    const active = f.kind === 'object' ? placingCategoryId === null && placingSid === f.sid : placingCategoryId === f.id
    const label = f.kind === 'object' ? (object ? localName(catalog, 'mapObjects', object) : f.sid) : favoriteCategoryLabel(f.id)
    const shown = f.kind === 'object' ? object : pool[0]
    const missing = f.kind === 'object' ? !object : pool.length === 0
    const title = missing ? t('mapGrid.favorites.missingObject') : f.kind === 'object' ? `${label} (${object ? objectSizeLabel(object) : ''})\n${f.sid}` : `${label}\n${t('mapGrid.favorites.categoryTitle')}`
    return (
      <div
        key={key}
        data-fav-object={f.kind === 'object' ? f.sid : undefined}
        data-fav-category={f.kind === 'category' ? f.id : undefined}
        draggable
        onDragStart={() => setDragFrom(index)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={() => { if (dragFrom !== null) move(dragFrom, index); setDragFrom(null) }}
        onDragEnd={() => setDragFrom(null)}
        className={`group relative flex flex-col items-center gap-0.5 rounded-md border p-1 text-center ${active ? 'border-primary bg-accent' : 'border-border hover:bg-accent/50'} ${missing ? 'opacity-40' : ''}`}
        title={title}
      >
        <button type="button" disabled={missing} className="flex w-full flex-col items-center gap-0.5" onClick={() => (f.kind === 'object' ? onPlaceObject(f.sid) : onPlaceCategory(f.id))}>
          {shown ? <CatalogIcon iconId={shown.icon} name={label} size={40} src={objectRender(shown.id)?.src ?? undefined} /> : <span className="h-10 w-10" />}
          <span className="line-clamp-2 w-full break-words text-[10px] leading-tight">{label}</span>
          {f.kind === 'category' && <span className="text-[9px] text-muted-foreground">{t('mapGrid.favorites.objects', { count: pool.length })}</span>}
        </button>
        <button
          type="button"
          className="absolute right-0.5 top-0.5 hidden rounded-sm bg-popover/90 p-0.5 text-muted-foreground hover:text-foreground group-hover:block"
          title={t('mapGrid.favorites.removeTitle')}
          onClick={() => remove(f)}
        >
          <Cancel className="h-3 w-3" />
        </button>
      </div>
    )
  }

  return (
    <div
      ref={ref}
      className="absolute left-2 top-24 z-[1000] flex flex-col overflow-hidden rounded-lg bg-popover/95 p-2 text-xs shadow-lg ring-1 ring-border"
      style={{ transform: `translate(${offset.dx}px, ${offset.dy}px)`, width: initialSize.w, height: initialSize.h, minWidth: 260, minHeight: 150, maxWidth: '100%', maxHeight: '100%', resize: 'both' }}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      data-nodrag
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex flex-1 cursor-grab touch-none select-none items-center gap-1.5 font-medium active:cursor-grabbing" {...handleProps}>
          <BookBookmark className="h-3.5 w-3.5 text-amber-500" />
          {t('mapGrid.favorites.title')}
        </div>
        <Button variant="ghost" size="icon" className="h-5 w-5" title={t('ui.close')} onClick={onClose}><Cancel className="h-3.5 w-3.5" /></Button>
      </div>
      <div className="mb-1.5 flex items-center gap-1">
        <Select value={activeId} onValueChange={setActive}>
          <SelectTrigger className="h-6 min-w-0 flex-1 px-1.5 py-0 text-xs" title={t('mapGrid.favorites.listsTitle')}><SelectValue /></SelectTrigger>
          <SelectContent className="z-[1100]" data-nodrag>
            {lists.map((l) => <SelectItem key={l.id} value={l.id} className="text-xs">{l.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" size="icon" className="h-6 w-6 shrink-0" title={t('mapGrid.favorites.newList')} onClick={() => setNaming(naming === null ? '' : null)}><Plus className="h-3.5 w-3.5" /></Button>
        <Button variant="outline" size="icon" className="h-6 w-6 shrink-0" title={t('mapGrid.favorites.deleteList')} onClick={() => { void deleteList() }}><Trash2 className="h-3.5 w-3.5" /></Button>
      </div>
      {naming !== null && (
        <div className="mb-1.5 flex items-center gap-1">
          <Input
            autoFocus
            value={naming}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') createList(); else if (e.key === 'Escape') { e.stopPropagation(); setNaming(null) } }}
            placeholder={t('mapGrid.favorites.newListPlaceholder')}
            className="h-6 min-w-0 flex-1 px-1.5 text-xs"
          />
          <Button variant="outline" size="icon" className="h-6 w-6 shrink-0" title={t('mapGrid.favorites.createList')} onClick={createList}><Check className="h-3.5 w-3.5" /></Button>
        </div>
      )}
      <div className="mb-1.5 flex items-center gap-1">
        <Popover open={categoriesOpen} onOpenChange={setCategoriesOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-6 gap-0.5 px-1.5 text-xs">{t('mapGrid.favorites.addCategory')}<ChevronDown className="h-3 w-3" /></Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="z-[1100] max-h-72 w-52 overflow-y-auto p-1" data-nodrag>
            {categories.map((id) => {
              const on = favorites.some((f) => f.kind === 'category' && f.id === id)
              return (
                <button key={id} type="button" className="flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-xs hover:bg-accent" onClick={() => { toggle({ kind: 'category', id }); setCategoriesOpen(false) }}>
                  <span className="w-3.5 shrink-0">{on && <Check className="h-3.5 w-3.5" />}</span>
                  {favoriteCategoryLabel(id)}
                </button>
              )
            })}
          </PopoverContent>
        </Popover>
        <Button variant="outline" size="sm" className="h-6 px-1.5 text-xs" title={t('mapGrid.favorites.saveTitle')} onClick={() => { void save() }}>{t('mapGrid.favorites.save')}</Button>
        <Button variant="outline" size="sm" className="h-6 px-1.5 text-xs" title={t('mapGrid.favorites.loadTitle')} onClick={() => { void load() }}>{t('mapGrid.favorites.load')}</Button>
      </div>
      {error && <p className="mb-1 text-[10px] text-destructive">{error}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {favorites.length === 0
          ? <p className="px-1 py-3 text-center text-[11px] text-muted-foreground">{t('mapGrid.favorites.empty')}</p>
          : <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(auto-fill, 6.5rem)' }}>{favorites.map(cell)}</div>}
      </div>
    </div>
  )
}
