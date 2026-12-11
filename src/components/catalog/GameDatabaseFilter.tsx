// ─── Game Database filter sidebar ────────────────────────────────────────────
// Per-tab filter sections (faction, tier, slot, rarity, school, map category, biome, size) in the
// Game Database's left column. No Apply button: changes show at once. State is persisted to localStorage.

import type { ReactNode } from 'react'
import { ChevronLeft, SlidersHorizontal } from '@/components/ui/icons'
import type { CatalogCreature, CatalogArtifact, CatalogSpell } from '@/lib/catalog/types'
import { FACTION_ORDER } from '@/lib/factions'
import { DECORATION_SUBCATEGORY_ORDER, decorationSubcategoryName, type DecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { INTERACTABLE_SUBCATEGORY_ORDER, interactableSubcategoryName, type InteractableSubcategory } from '@/lib/map-grid/interactable-subcategories'
import { SIZE_ORDER } from '@/lib/map-grid/object-size'
import FilterCheckGroup from './FilterCheckGroup'
import {
  type FilterGroup,
  makeFilterGroup,
  mergeFilterGroup,
  isGroupActive,
} from './FilterRows'
import { useTranslation } from 'react-i18next'

// ─── Types ────────────────────────────────────────────────────────────────────

export type TabId = 'heroes' | 'creatures' | 'artifacts' | 'spells' | 'skills' | 'mapObjects'

export interface GameDatabaseFilterState {
  factions:      FilterGroup
  tiers:         FilterGroup
  slots:         FilterGroup
  rarities:      FilterGroup
  schools:       FilterGroup
  mapCategories: FilterGroup
  mapBiomes:     FilterGroup
  /** Shown under the Decorations / Interactables switches while those are on; every key on is "all", turning keys off narrows the list. */
  mapDecorationSubs:   FilterGroup
  mapInteractableSubs: FilterGroup
  mapSizes:      FilterGroup
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'oe-game-database-filter'

// Shared with the hero picker and the Game Database grouping.
const FACTIONS      = FACTION_ORDER
const CREATURE_TIERS = [1, 2, 3, 4, 5, 6, 7]
const SCHOOLS       = ['Arcane', 'Daylight', 'Neutral', 'Nightshade', 'Primal']
// 'artifacts' deliberately excluded — those entries are excluded from the
// mapObjects tab entirely (see GameDatabaseDialog.tsx), shown under the
// Artifacts tab instead. Otherwise the full CatalogMapObject['category'] set.
// The CatalogMapObject['category'] set, with the debug `test` and `blocks` merged into 'miscellaneous'.
// 'campaign' and 'custom' are not categories: an object whose sid contains that word (campaign_x, x_custom) is governed by that switch alone,
// whatever its category ('campaign' wins when both words occur).
const MAP_CATEGORIES = ['interactables', 'resources', 'environments', 'spawns', 'animals', 'fxs', 'miscellaneous', 'campaign', 'custom']
type MapCategoryKey = 'interactables' | 'resources' | 'environments' | 'spawns' | 'animals' | 'fxs' | 'miscellaneous' | 'campaign' | 'custom'
// The sub-category lists of the Map Grid object browser: Decorations (minus its animals/fx entries, which are categories of their own here) and Interactables.
const DECORATION_SUBS: string[] = DECORATION_SUBCATEGORY_ORDER.filter((c) => c !== 'animals' && c !== 'fx')
const INTERACTABLE_SUBS: string[] = INTERACTABLE_SUBCATEGORY_ORDER
// The values of CatalogMapObject.biome (see its doc), plus objects that carry none.
const MAP_BIOMES = ['Grass', 'Desert', 'Deathland', 'Snow', 'Autumn', 'Lava', 'Dirt', 'none']

/** The filter key of a map object's category: test and blocks share 'miscellaneous'. */
export function mapCategoryKey(category: string): string {
  return category === 'test' || category === 'blocks' ? 'miscellaneous' : category
}

/** Does the sid contain `word` anywhere (campaign_x, x_campaign, customfoo)? Matched on the sid, not the display name. */
export function sidHasWord(sid: string, word: 'campaign' | 'custom'): boolean {
  return sid.toLowerCase().includes(word)
}

export const DEFAULT_FILTER: GameDatabaseFilterState = {
  factions:      makeFilterGroup(FACTIONS),
  tiers:         makeFilterGroup(CREATURE_TIERS),
  slots:         makeFilterGroup([]),  // populated dynamically; default showAll=true covers all
  rarities:      makeFilterGroup([]),
  schools:       makeFilterGroup(SCHOOLS),
  mapCategories: makeFilterGroup(MAP_CATEGORIES),
  mapBiomes:     makeFilterGroup(MAP_BIOMES),
  mapDecorationSubs:   makeFilterGroup(DECORATION_SUBS),
  mapInteractableSubs: makeFilterGroup(INTERACTABLE_SUBS),
  mapSizes:      makeFilterGroup([...SIZE_ORDER]),
}

// ─── Persistence ──────────────────────────────────────────────────────────────

export function loadSavedFilter(): GameDatabaseFilterState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameDatabaseFilterState>
      // test and blocks became one 'miscellaneous' switch: off if either was off.
      const saved = parsed.mapCategories?.enabled
      // Creature banks and hero boosts were category switches for a moment; they are Interactables sub-categories now.
      if (saved) { delete saved.creatureBanks; delete saved.heroBoosts }
      if (saved && ('test' in saved || 'blocks' in saved) && !('miscellaneous' in saved)) {
        saved.miscellaneous = saved.test !== false && saved.blocks !== false
      }
      return {
        factions:      mergeFilterGroup(DEFAULT_FILTER.factions,      parsed.factions),
        tiers:         mergeFilterGroup(DEFAULT_FILTER.tiers,         parsed.tiers),
        slots:         mergeFilterGroup(DEFAULT_FILTER.slots,         parsed.slots),
        rarities:      mergeFilterGroup(DEFAULT_FILTER.rarities,      parsed.rarities),
        schools:       mergeFilterGroup(DEFAULT_FILTER.schools,       parsed.schools),
        mapCategories: mergeFilterGroup(DEFAULT_FILTER.mapCategories, parsed.mapCategories),
        mapBiomes:     mergeFilterGroup(DEFAULT_FILTER.mapBiomes,     parsed.mapBiomes),
        mapDecorationSubs:   mergeFilterGroup(DEFAULT_FILTER.mapDecorationSubs,   parsed.mapDecorationSubs),
        mapInteractableSubs: mergeFilterGroup(DEFAULT_FILTER.mapInteractableSubs, parsed.mapInteractableSubs),
        mapSizes:      mergeFilterGroup(DEFAULT_FILTER.mapSizes,      parsed.mapSizes),
      }
    }
  } catch { /* ignore */ }
  return DEFAULT_FILTER
}

export function saveFilter(f: GameDatabaseFilterState): void {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(f)) } catch { /* ignore */ }
}

// ─── Helper: is any filter active (non-default) ───────────────────────────────

export function isFilterActive(state: GameDatabaseFilterState, tab: TabId): boolean {
  if (tab === 'skills') return false

  const check = isGroupActive

  if (tab === 'heroes')      return check(state.factions)
  if (tab === 'creatures')   return check(state.factions) || check(state.tiers)
  if (tab === 'artifacts')   return check(state.slots) || check(state.rarities)
  if (tab === 'spells')      return check(state.schools)
  if (tab === 'mapObjects')  return check(state.mapCategories) || check(state.mapBiomes) || check(state.mapDecorationSubs) || check(state.mapInteractableSubs) || check(state.mapSizes)
  return false
}

// ─── Catalog catalog shape (minimal) ──────────────────────────────────────────

interface CatalogShape {
  artifacts: CatalogArtifact[]
  creatures:  CatalogCreature[]
  spells:     CatalogSpell[]
}

// ─── Main component ───────────────────────────────────────────────────────────

interface Props {
  activeTab: TabId
  catalog:   CatalogShape
  value:     GameDatabaseFilterState
  onChange:  (s: GameDatabaseFilterState) => void
  /** Also clears the view's own toggles (only used / only favourites) when the filters are reset. */
  onReset?:  () => void
  /** Sections above the tab's own ones. */
  children?: ReactNode
  /** The whole sidebar folds to a narrow rail. */
  collapsed: boolean
  onToggleCollapsed: () => void
}

export default function GameDatabaseFilter({ activeTab, catalog, value, onChange, onReset, children, collapsed, onToggleCollapsed }: Props) {
  const { t } = useTranslation()

  // Derive dynamic option lists from catalog
  const artifactSlots  = [...new Set(catalog.artifacts.map((a) => a.slot).filter(Boolean) as string[])].sort()
  const artifactRarities = [...new Set(catalog.artifacts.map((a) => a.rarity).filter(Boolean) as string[])].sort()

  const update = (key: keyof GameDatabaseFilterState) => (g: FilterGroup) => {
    const next = { ...value, [key]: g }
    onChange(next)
    saveFilter(next)
  }

  const handleReset = () => {
    const next: GameDatabaseFilterState = {
      ...DEFAULT_FILTER,
      // Keep dynamic slot/rarity lists but reset to showAll
      slots:    { showAll: true, enabled: Object.fromEntries(artifactSlots.map((s) => [s, true])) },
      rarities: { showAll: true, enabled: Object.fromEntries(artifactRarities.map((r) => [r, true])) },
    }
    onChange(next)
    saveFilter(next)
    onReset?.()
  }

  const mapObjectsOn = activeTab === 'mapObjects'
  if (collapsed) {
    return (
      <aside className="flex w-12 shrink-0 flex-col items-center border-r border-border bg-primary/10 py-3">
        <button
          type="button"
          onClick={onToggleCollapsed}
          title={t('catalog.gameDatabaseDialog.showFilters')}
          aria-label={t('catalog.gameDatabaseDialog.showFilters')}
          aria-expanded={false}
          className="relative flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <SlidersHorizontal aria-hidden className="h-4 w-4" />
          {isFilterActive(value, activeTab) && <span aria-hidden className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" />}
        </button>
      </aside>
    )
  }
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-primary/10 xl:w-64">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
        <button
          type="button"
          onClick={onToggleCollapsed}
          title={t('catalog.gameDatabaseDialog.hideFilters')}
          aria-expanded
          className="flex items-center gap-2 rounded-md text-base font-semibold transition-colors hover:text-primary"
        >
          <SlidersHorizontal aria-hidden className="h-4 w-4 text-muted-foreground" />
          {t('catalog.gameDatabaseDialog.filters')}
          {isFilterActive(value, activeTab) && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-primary" />}
        </button>
        <span className="flex items-center gap-1">
          <button type="button" className="text-xs font-semibold text-primary hover:underline" onClick={handleReset}>{t('shared.resetFilters')}</button>
          <button
            type="button"
            onClick={onToggleCollapsed}
            title={t('catalog.gameDatabaseDialog.hideFilters')}
            aria-label={t('catalog.gameDatabaseDialog.hideFilters')}
            aria-expanded
            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <ChevronLeft aria-hidden className="h-4 w-4" />
          </button>
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {children}

        {activeTab === 'heroes' && (
          <FilterCheckGroup defaultOpen label={t('common.statsDialog.faction')} group={value.factions} keys={FACTIONS} labelFor={(k) => k} onChange={update('factions')} />
        )}

        {activeTab === 'creatures' && (
          <>
            <FilterCheckGroup defaultOpen label={t('common.statsDialog.faction')} group={value.factions} keys={FACTIONS} labelFor={(k) => k} onChange={update('factions')} />
            <FilterCheckGroup defaultOpen label={t('common.spellBanDialog.tier')} group={value.tiers} keys={CREATURE_TIERS.map(String)} labelFor={(k) => `Tier ${k}`} columns={2} onChange={update('tiers')} />
          </>
        )}

        {activeTab === 'artifacts' && (
          <>
            <FilterCheckGroup defaultOpen label={t('common.artifactBanDialog.slot')} group={value.slots} keys={artifactSlots} labelFor={(k) => k} onChange={update('slots')} />
            <FilterCheckGroup defaultOpen label={t('common.artifactBanDialog.rarity')} group={value.rarities} keys={artifactRarities} labelFor={(k) => k} onChange={update('rarities')} />
          </>
        )}

        {activeTab === 'spells' && (
          <FilterCheckGroup defaultOpen label={t('common.spellBanDialog.school')} group={value.schools} keys={SCHOOLS} labelFor={(k) => k} onChange={update('schools')} />
        )}

        {/* Map objects: the sub-category lists of Interactables and Decorations show only while their category switch is on.
            Every list works as in the Map Grid object browser: all on is everything, turning keys off narrows it. */}
        {mapObjectsOn && (
          <>
            <FilterCheckGroup defaultOpen label={t('catalog.gameDatabaseFilter.category')} group={value.mapCategories} keys={MAP_CATEGORIES} labelFor={(k) => t(`catalog.mapCategories.${k as MapCategoryKey}`)} onChange={update('mapCategories')} />
            {value.mapCategories.enabled.interactables !== false && (
              <FilterCheckGroup label={t('catalog.mapCategories.interactables')} group={value.mapInteractableSubs} keys={INTERACTABLE_SUBS} labelFor={(k) => interactableSubcategoryName(k as InteractableSubcategory)} onChange={update('mapInteractableSubs')} />
            )}
            {value.mapCategories.enabled.environments !== false && (
              <FilterCheckGroup label={t('catalog.mapCategories.environments')} group={value.mapDecorationSubs} keys={DECORATION_SUBS} labelFor={(k) => decorationSubcategoryName(k as DecorationSubcategory)} onChange={update('mapDecorationSubs')} />
            )}
            <FilterCheckGroup label={t('catalog.gameDatabaseFilter.biome')} group={value.mapBiomes} keys={MAP_BIOMES} labelFor={(k) => (k === 'none' ? t('catalog.gameDatabaseFilter.noBiome') : k)} onChange={update('mapBiomes')} />
            <FilterCheckGroup defaultOpen label={t('catalog.gameDatabaseFilter.size')} group={value.mapSizes} keys={[...SIZE_ORDER]} labelFor={(k) => (k === 'other' ? t('mapGrid.objectBrowserPanel.sizeOther') : k)} columns={2} onChange={update('mapSizes')} />
          </>
        )}
      </div>
    </aside>
  )
}
