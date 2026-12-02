// ─── Favorites: entries, categories and the files they are saved in ────────────
// A favorite is one map object (by sid) or a category of them. Categories reuse the breakdowns the object browser already has, so
// "Mines" or "Hills" here means exactly what those filters mean there.

import type { CatalogMapObject } from '@/lib/catalog/types'
import i18n from '@/lib/i18n'
import { DECORATION_SUBCATEGORY_ORDER, decorationSubcategoryName, resolveDecorationSubcategory, type DecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { areBiomesCompatible, BIOME_ID_TO_CATALOG_BIOME } from '@/lib/map-grid/fuzzy-obstacle'
import type { BiomeId } from '@/lib/map-grid/terrain-colors'
import { INTERACTABLE_SUBCATEGORY_ORDER, interactableSubcategoryName, resolveInteractableSubcategory, type InteractableSubcategory } from '@/lib/map-grid/interactable-subcategories'

export type FavoriteEntry = { kind: 'object'; sid: string } | { kind: 'category'; id: string }

export interface FavoritesFile {
  version: 1
  name: string
  favorites: FavoriteEntry[]
}

/** The plain catalog categories that have no sub-categories of their own. Spawners are left out: a random pick of one would put down a player start. */
const PLAIN_TYPES = ['animals', 'fxs', 'resources', 'artifacts'] as const
// Animals and F/X come in as plain types; campaign-only decorations are not something to paint with.
const DECORATION_SUBS = DECORATION_SUBCATEGORY_ORDER.filter((s) => s !== 'animals' && s !== 'fx' && s !== 'campaignRelated')

/** Every category id, in the order the picker lists them. */
export const FAVORITE_CATEGORY_IDS: string[] = [
  ...INTERACTABLE_SUBCATEGORY_ORDER.map((s) => `interactable:${s}`),
  ...DECORATION_SUBS.map((s) => `decoration:${s}`),
  ...PLAIN_TYPES.map((s) => `type:${s}`),
]

export function favoriteCategoryLabel(id: string): string {
  const [group, key] = id.split(':')
  if (group === 'interactable') return interactableSubcategoryName(key as InteractableSubcategory)
  if (group === 'decoration') return decorationSubcategoryName(key as DecorationSubcategory)
  return i18n.t(`mapGrid.objectBrowserPanel.typeFilters.${key}` as never)
}

/** Campaign and custom objects are not offered by a random pick (the object browser hides them unless asked to). */
function paintable(o: CatalogMapObject): boolean {
  return !o.id.includes('campaign') && !o.id.includes('custom')
}

export function inFavoriteCategory(o: CatalogMapObject, id: string): boolean {
  if (!paintable(o)) return false
  const [group, key] = id.split(':')
  if (group === 'interactable') return o.category === 'interactables' && resolveInteractableSubcategory(o.id) === (key as InteractableSubcategory)
  if (group === 'decoration') return o.category === 'environments' && resolveDecorationSubcategory(o.id, o.category) === (key as DecorationSubcategory)
  return o.category === key
}

/** The objects a category stands for. */
export function favoriteCategoryPool(id: string, mapObjects: CatalogMapObject[]): CatalogMapObject[] {
  return mapObjects.filter((o) => inFavoriteCategory(o, id))
}

export interface CategoryPickOptions {
  /** 1 = only objects of the tile's own biome, 0 = objects of any other biome as often as its own (the paint tools' "biome mix", inverted). */
  purity: number
  /** Whether a pick from another biome may be one that looks jarring on this tile (Snow objects on Grass, ...; see areBiomesCompatible). */
  allowHighContrast: boolean
}

const BIOME_ID_BY_CATALOG_NAME = new Map<string, BiomeId>((Object.entries(BIOME_ID_TO_CATALOG_BIOME) as [string, string][]).map(([id, name]) => [name, Number(id) as BiomeId]))

/** One object of a category for a tile. A category spans biomes, so most of the time the pick is of the tile's own biome (or of no biome at
 *  all, like mines); with chance 1 - purity it comes from another biome instead, limited to compatible ones unless high contrast is allowed.
 *  An empty own set falls back to the whole pool, so a category with nothing for this terrain still places something. */
export function pickFromCategory(pool: CatalogMapObject[], tileBiome: BiomeId | undefined, options: CategoryPickOptions, rng: () => number = Math.random): string | null {
  if (pool.length === 0) return null
  const own = pool.filter((o) => !o.biome || BIOME_ID_BY_CATALOG_NAME.get(o.biome) === tileBiome)
  const other = tileBiome === undefined ? [] : pool.filter((o) => {
    const id = o.biome ? BIOME_ID_BY_CATALOG_NAME.get(o.biome) : undefined
    return id !== undefined && id !== tileBiome && (options.allowHighContrast || areBiomesCompatible(tileBiome, id))
  })
  const from = other.length > 0 && (own.length === 0 || rng() < 1 - options.purity) ? other : own.length > 0 ? own : pool
  return from[Math.floor(rng() * from.length)].id
}

/** Whether an object is a favorite itself or belongs to a favorite category. */
export function isFavoriteObject(o: CatalogMapObject, favorites: FavoriteEntry[]): boolean {
  return favorites.some((f) => (f.kind === 'object' ? f.sid === o.id : inFavoriteCategory(o, f.id)))
}

export function favoriteKey(f: FavoriteEntry): string {
  return f.kind === 'object' ? `o:${f.sid}` : `c:${f.id}`
}

export function serializeFavorites(name: string, favorites: FavoriteEntry[]): string {
  const file: FavoritesFile = { version: 1, name, favorites }
  return JSON.stringify(file, null, 2) + '\n'
}

/** Reads a saved file; throws a short message for something that is not a favorites list. Unknown entries are skipped, not guessed at. */
export function parseFavorites(text: string): { name: string; favorites: FavoriteEntry[] } {
  if (text.startsWith('﻿')) text = text.slice(1)
  const raw = JSON.parse(text) as Partial<FavoritesFile> | null
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.favorites)) throw new Error(i18n.t('mapGrid.favorites.notAFavoritesFile' as never))
  const seen = new Set<string>()
  const favorites: FavoriteEntry[] = []
  for (const f of raw.favorites as unknown[]) {
    const e = f as Record<string, unknown> | null
    const entry: FavoriteEntry | null = e && e.kind === 'object' && typeof e.sid === 'string' ? { kind: 'object', sid: e.sid }
      : e && e.kind === 'category' && typeof e.id === 'string' && FAVORITE_CATEGORY_IDS.includes(e.id) ? { kind: 'category', id: e.id } : null
    if (!entry || seen.has(favoriteKey(entry))) continue
    seen.add(favoriteKey(entry))
    favorites.push(entry)
  }
  return { name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Favorites', favorites }
}
