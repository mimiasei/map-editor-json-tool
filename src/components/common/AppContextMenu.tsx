// The app's own right-click menu. It replaces the webview's native menu only over things that have an entry (an element marked
// data-fav-object="<sid>" or data-fav-category="<id>", or the Map Grid asking through the `oe:favorite-menu` event); everywhere else, text
// fields included, the native menu stays. First entry: add to / remove from the favorites. One delegated listener, so lists with
// thousands of rows need no wrapper per row. A Radix menu on a virtual trigger keeps layering right inside dialogs (Esc, outside click).

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { BookBookmark } from '@/components/ui/icons'
import { favoriteCategoryLabel, favoriteKey, type FavoriteEntry } from '@/lib/favorites/favorite-categories'
import { useFavoritesStore } from '@/store/useFavoritesStore'

export const FAVORITE_MENU_EVENT = 'oe:favorite-menu'

interface Target {
  x: number
  y: number
  entry: FavoriteEntry
  /** Shown in the menu so it is clear what the entry is about. */
  label: string
  /** The open dialog the click was in: a modal dialog makes everything outside itself unclickable, so the menu is rendered inside it. */
  container: HTMLElement | null
}

function entryOf(el: Element | null): FavoriteEntry | null {
  const host = el?.closest('[data-fav-object],[data-fav-category]') as HTMLElement | null
  if (!host) return null
  if (host.dataset.favCategory) return { kind: 'category', id: host.dataset.favCategory }
  if (host.dataset.favObject) return { kind: 'object', sid: host.dataset.favObject }
  return null
}

export default function AppContextMenu() {
  const { t } = useTranslation()
  const [target, setTarget] = useState<Target | null>(null)
  const favorites = useFavoritesStore((s) => s.favorites)
  const toggle = useFavoritesStore((s) => s.toggle)

  useEffect(() => {
    const open = (x: number, y: number, entry: FavoriteEntry, label?: string, container: HTMLElement | null = null) =>
      setTarget({ x, y, entry, container, label: label ?? (entry.kind === 'object' ? entry.sid : favoriteCategoryLabel(entry.id)) })
    const onContextMenu = (e: MouseEvent) => {
      const entry = entryOf(e.target instanceof Element ? e.target : null)
      if (!entry) return
      e.preventDefault()
      open(e.clientX, e.clientY, entry, undefined, (e.target as Element).closest<HTMLElement>('[role="dialog"]'))
    }
    const onMapMenu = (e: Event) => {
      const d = (e as CustomEvent<{ x: number; y: number; entry: FavoriteEntry; label?: string }>).detail
      open(d.x, d.y, d.entry, d.label)
    }
    document.addEventListener('contextmenu', onContextMenu)
    window.addEventListener(FAVORITE_MENU_EVENT, onMapMenu)
    return () => {
      document.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener(FAVORITE_MENU_EVENT, onMapMenu)
    }
  }, [])

  if (!target) return null
  const isFavorite = favorites.some((f) => favoriteKey(f) === favoriteKey(target.entry))
  return (
    <DropdownMenu open modal={false} onOpenChange={(o) => { if (!o) setTarget(null) }}>
      <DropdownMenuTrigger asChild>
        <span aria-hidden style={{ position: 'fixed', left: target.x, top: target.y, width: 0, height: 0, pointerEvents: 'none' }} />
      </DropdownMenuTrigger>
      <DropdownMenuContent container={target.container} align="start" side="bottom" sideOffset={0} className="z-[2000] min-w-44" onCloseAutoFocus={(e) => e.preventDefault()}>
        <p className="max-w-64 truncate px-2 py-1 text-[10px] text-muted-foreground">{target.label}</p>
        <DropdownMenuItem onSelect={() => toggle(target.entry)}>
          <BookBookmark className={isFavorite ? 'text-amber-500' : undefined} />
          {isFavorite ? t('mapGrid.favorites.remove') : t('mapGrid.favorites.add')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
