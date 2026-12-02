// ─── Favorites ────────────────────────────────────────────────────────────────
// Named favorites lists ("playlists") with one active list. `favorites` and `name` mirror the active list, so everything that only asks
// "is this a favorite" (the right-click menu, the object browser, the Game Database) reads the active list. Kept in localStorage as the
// working copy; Save/Load in the toaster move one list to and from a file.

import { create } from 'zustand'
import { favoriteKey, type FavoriteEntry } from '@/lib/favorites/favorite-categories'

const KEY = 'oe-favorites'
const DEFAULT_NAME = 'Favorites'

export interface FavoritesList {
  id: string
  name: string
  favorites: FavoriteEntry[]
}

interface Saved {
  lists: FavoritesList[]
  activeId: string
}

let counter = 0
const newId = () => `${Date.now().toString(36)}${(counter++).toString(36)}`

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> & { name?: string; favorites?: FavoriteEntry[] } | null
    if (raw && Array.isArray(raw.lists) && raw.lists.length > 0) {
      const lists = raw.lists.map((l) => ({ id: l.id || newId(), name: l.name || DEFAULT_NAME, favorites: Array.isArray(l.favorites) ? l.favorites : [] }))
      return { lists, activeId: lists.some((l) => l.id === raw.activeId) ? (raw.activeId as string) : lists[0].id }
    }
    // The single list this store held before there were several.
    if (raw && Array.isArray(raw.favorites)) {
      const list = { id: newId(), name: raw.name || DEFAULT_NAME, favorites: raw.favorites }
      return { lists: [list], activeId: list.id }
    }
  } catch { /* fall through to a fresh list */ }
  const list = { id: newId(), name: DEFAULT_NAME, favorites: [] }
  return { lists: [list], activeId: list.id }
}

/** A name not used by another list ("Mines", "Mines 2", ...). */
function uniqueName(lists: FavoritesList[], wanted: string): string {
  const base = wanted.trim() || DEFAULT_NAME
  let name = base
  for (let n = 2; lists.some((l) => l.name === name); n++) name = `${base} ${n}`
  return name
}

interface FavoritesStore extends Saved {
  /** The active list's name and entries. */
  name: string
  favorites: FavoriteEntry[]
  toggle: (entry: FavoriteEntry) => void
  remove: (entry: FavoriteEntry) => void
  /** Moves the entry at `from` to position `to` in the active list. */
  move: (from: number, to: number) => void
  setActive: (id: string) => void
  /** Adds a list (empty unless entries are given), makes it the active one and returns it. */
  addList: (name: string, favorites?: FavoriteEntry[]) => void
  /** Removes a list. The last remaining list is emptied instead, so there is always one. */
  removeList: (id: string) => void
}

export const useFavoritesStore = create<FavoritesStore>((set, get) => {
  const commit = (saved: Saved) => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)) } catch { /* private mode: the lists are just not kept */ }
    const active = saved.lists.find((l) => l.id === saved.activeId) ?? saved.lists[0]
    set({ ...saved, activeId: active.id, name: active.name, favorites: active.favorites })
  }
  const editActive = (fn: (favorites: FavoriteEntry[]) => FavoriteEntry[]) => {
    const { lists, activeId } = get()
    commit({ lists: lists.map((l) => (l.id === activeId ? { ...l, favorites: fn(l.favorites) } : l)), activeId })
  }
  const initial = load()
  const active = initial.lists.find((l) => l.id === initial.activeId) as FavoritesList
  return {
    ...initial,
    name: active.name,
    favorites: active.favorites,
    toggle: (entry) => {
      const key = favoriteKey(entry)
      editActive((favorites) => (favorites.some((f) => favoriteKey(f) === key) ? favorites.filter((f) => favoriteKey(f) !== key) : [...favorites, entry]))
    },
    remove: (entry) => editActive((favorites) => favorites.filter((f) => favoriteKey(f) !== favoriteKey(entry))),
    move: (from, to) => editActive((favorites) => {
      if (from === to || from < 0 || to < 0 || from >= favorites.length || to >= favorites.length) return favorites
      const next = [...favorites]
      next.splice(to, 0, next.splice(from, 1)[0])
      return next
    }),
    setActive: (id) => { if (get().lists.some((l) => l.id === id)) commit({ lists: get().lists, activeId: id }) },
    addList: (name, favorites = []) => {
      const { lists } = get()
      const list = { id: newId(), name: uniqueName(lists, name), favorites }
      commit({ lists: [...lists, list], activeId: list.id })
    },
    removeList: (id) => {
      const { lists, activeId } = get()
      if (lists.length <= 1) { commit({ lists: lists.map((l) => ({ ...l, favorites: [] })), activeId }); return }
      const rest = lists.filter((l) => l.id !== id)
      commit({ lists: rest, activeId: activeId === id ? rest[0].id : activeId })
    },
  }
})
