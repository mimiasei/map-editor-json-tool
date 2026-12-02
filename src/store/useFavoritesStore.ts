// ─── Favorites ────────────────────────────────────────────────────────────────
// The current favorites list (objects and categories) and its name. Kept in localStorage as the working copy; Save/Load in the toaster
// move it to and from a file.

import { create } from 'zustand'
import { favoriteKey, type FavoriteEntry } from '@/lib/favorites/favorite-categories'

const KEY = 'oe-favorites'
const DEFAULT_NAME = 'Favorites'

interface Saved {
  name: string
  favorites: FavoriteEntry[]
}

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null
    return { name: raw?.name || DEFAULT_NAME, favorites: Array.isArray(raw?.favorites) ? raw.favorites : [] }
  } catch {
    return { name: DEFAULT_NAME, favorites: [] }
  }
}

interface FavoritesStore extends Saved {
  isObject: (sid: string) => boolean
  isCategory: (id: string) => boolean
  toggle: (entry: FavoriteEntry) => void
  remove: (entry: FavoriteEntry) => void
  /** Moves the entry at `from` to position `to`. */
  move: (from: number, to: number) => void
  rename: (name: string) => void
  replaceAll: (name: string, favorites: FavoriteEntry[]) => void
}

export const useFavoritesStore = create<FavoritesStore>((set, get) => {
  const commit = (next: Saved) => {
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private mode: the list is just not kept */ }
    set(next)
  }
  return {
    ...load(),
    isObject: (sid) => get().favorites.some((f) => f.kind === 'object' && f.sid === sid),
    isCategory: (id) => get().favorites.some((f) => f.kind === 'category' && f.id === id),
    toggle: (entry) => {
      const { name, favorites } = get()
      const key = favoriteKey(entry)
      commit({ name, favorites: favorites.some((f) => favoriteKey(f) === key) ? favorites.filter((f) => favoriteKey(f) !== key) : [...favorites, entry] })
    },
    remove: (entry) => {
      const { name, favorites } = get()
      commit({ name, favorites: favorites.filter((f) => favoriteKey(f) !== favoriteKey(entry)) })
    },
    move: (from, to) => {
      const { name, favorites } = get()
      if (from === to || from < 0 || to < 0 || from >= favorites.length || to >= favorites.length) return
      const next = [...favorites]
      next.splice(to, 0, next.splice(from, 1)[0])
      commit({ name, favorites: next })
    },
    rename: (name) => commit({ name: name.trim() || DEFAULT_NAME, favorites: get().favorites }),
    replaceAll: (name, favorites) => commit({ name, favorites }),
  }
})
