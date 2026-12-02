// ─── Game Database Dialog ─────────────────────────────────────────────────────
// Draggable/resizable panel showing all game data from Core.zip, organized by
// tabs. Shows live instance counts (map placements + script references) and
// allows filtering to only placed/used items.

import { localName } from '@/lib/catalog/local-name'
import { useMemo, useState, useEffect } from 'react'
import { Dialog, DialogTitle } from '@/components/ui/dialog'
import {
  DraggableDialogContent,
  DraggableDialogDragHandle,
} from '@/components/common/DraggableDialogContent'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useMapContextStore } from '@/store/useMapContextStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import { CatalogIcon, PortraitThumb, CreatureStatsSection, thumbnailPath } from '@/lib/catalog/thumbnails'
import { objectRender } from '@/lib/object-render/render-index'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useObjectRenderStore } from '@/store/useObjectRenderStore'
import {
  STATIC_HEROES,
  STATIC_CREATURES,
  STATIC_MAP_OBJECTS,
  STATIC_ARTIFACTS,
  STATIC_SPELLS,
} from '@/lib/catalog/static-catalog'
import { DEBUG } from '@/lib/debug'
import { SNAPSHOT_KINDS, countAdded } from '@/lib/catalog/catalog-snapshot'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Copy, Check, Filter, Sparkles, BookBookmark } from '@/components/ui/icons'
import { isFavoriteObject } from '@/lib/favorites/favorite-categories'
import { useFavoritesStore } from '@/store/useFavoritesStore'
import { resolveInteractableSubcategory } from '@/lib/map-grid/interactable-subcategories'
import { resolveDecorationSubcategory } from '@/lib/map-grid/decoration-subcategories'
import { objectSizeLabel, sizeKeyOf } from '@/lib/map-grid/object-size'
import GameDatabaseFilter, {
  loadSavedFilter,
  type GameDatabaseFilterState,
  DEFAULT_FILTER,
  mapCategoryKey,
  sidHasWord,
} from './GameDatabaseFilter'
import type {
  CatalogHero,
  CatalogCreature,
  CatalogArtifact,
  CatalogSpell,
  CatalogSkill,
  CatalogMapObject,
  CreatureStats,
} from '@/lib/catalog/types'

import unitsData from '@/data/units.json'
import { factionDisplayName, factionLabel, groupByFaction } from '@/lib/factions'
import { useTranslation } from 'react-i18next'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

// ─── Faction display name normalizer ─────────────────────────────────────────
// Kept as a thin re-export so existing call sites read unchanged; the table and
// ordering now live in src/lib/factions.ts, shared with the hero picker and filter.

export function normalizeFaction(raw: string): string {
  return factionDisplayName(raw)
}

// ─── Unit SID → display name map (from bundled units.json) ───────────────────

const UNIT_NAMES: Map<string, string> = new Map(
  (unitsData as { sid: string; name: string }[]).map((u) => [u.sid, u.name])
)

// ─── Types ────────────────────────────────────────────────────────────────────

export type TabId = 'heroes' | 'creatures' | 'artifacts' | 'spells' | 'skills' | 'mapObjects'

interface CatalogItem {
  id: string
  name: string
  icon?: string
  subtitle?: string
}

export interface DatabaseFocusRequest {
  tab: string
  id: string
  requestId: number
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Jumps to a specific tab + item — e.g. a hero/object sid clicked from a
   *  Card view condition/action sentence (useViewBridgeStore's
   *  pendingDatabaseFocus). requestId makes re-clicking the same sid while
   *  the dialog is already open still re-apply the focus. */
  focusRequest?: DatabaseFocusRequest | null
}

// ─── Tab config ───────────────────────────────────────────────────────────────

const TABS: TabId[] = ['heroes', 'creatures', 'artifacts', 'spells', 'skills', 'mapObjects']

// ─── Copy button ──────────────────────────────────────────────────────────────

function CopyButton({ text, className }: { text: string; className?: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  return (
    <button
      onClick={handleCopy}
      className={`inline-flex items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors ${className ?? ''}`}
      title={t('shared.copyValue', { text })}
    >
      {copied ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3" />}
    </button>
  )
}

// ─── Detail pane ─────────────────────────────────────────────────────────────

// Fields rendered by dedicated sections — excluded from the generic dump.
const CREATURE_HANDLED_FIELDS = new Set(['stats', 'cost', 'squadValue', 'nativeBiome', 'baseSid', 'upgradeSid', 'aiType'])

function DetailPane({
  item,
  mapCount,
  scriptCount,
  mapEntities,
  heroPlacements,
  creaturePlacements,
  artifactPlacements,
  isMapObject,
}: {
  item: CatalogItem & Record<string, unknown>
  isMapObject: boolean
  mapCount: number
  scriptCount: number
  mapEntities: { sid: string; type: string; x?: number; z?: number }[]
  heroPlacements: { heroSid: string; x: number; z: number }[]
  creaturePlacements: { unitSid: string; x: number; z: number }[]
  artifactPlacements: { sid: string; x: number; z: number }[]
}) {
  const { t } = useTranslation()
  useObjectRenderStore((s) => s.index) // redraw when a render job adds images
  const instancesOfType = mapEntities.filter((e) => e.type === item.id)
  const heroCoords = heroPlacements.filter((h) => h.heroSid === item.id)
  const creatureCoords = creaturePlacements.filter((c) => c.unitSid === item.id)
  const artifactCoords = artifactPlacements.filter((a) => a.sid === item.id)
  const creatureStats = item.stats as CreatureStats | undefined
  const creatureCost = item.cost as { resource: string; amount: number }[] | undefined

  return (
    <div className="flex flex-col gap-3 p-4 h-full overflow-y-auto text-sm">
      {/* Icon + name */}
      <div className="flex items-center gap-3">
        <PortraitThumb
          iconId={item.icon as string | undefined}
          name={item.name}
          size={40}
          previewSize={192}
          resolve={isMapObject ? (icon) => objectRender(item.id)?.src ?? thumbnailPath(icon) : undefined}
        />
        <div>
          <p className="font-semibold leading-tight">{item.name}</p>
          {item.subtitle && (
            <p className="text-xs text-muted-foreground">{item.subtitle}</p>
          )}
        </div>
      </div>

      {/* SID */}
      <div className="space-y-0.5">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t('shared.sID')}</p>
        <div className="flex items-center gap-1.5 font-mono text-xs bg-muted rounded px-2 py-1">
          <span className="flex-1 break-all">{item.id}</span>
          <CopyButton text={item.id} />
        </div>
      </div>

      {/* Instance counts */}
      <div className="space-y-0.5">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t('catalog.gameDatabaseDialog.usage')}</p>
        <div className="grid grid-cols-2 gap-1.5 text-xs">
          <div className="bg-muted rounded px-2 py-1">
            <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.mapPlacements')} </span>
            <span className="font-semibold">{mapCount}</span>
          </div>
          <div className="bg-muted rounded px-2 py-1">
            <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.scriptRefs')} </span>
            <span className="font-semibold">{scriptCount}</span>
          </div>
        </div>
      </div>

      {/* Creature stats */}
      {creatureStats && <CreatureStatsSection stats={creatureStats} />}

      {/* Creature cost + misc */}
      {(creatureCost || item.squadValue !== undefined || item.nativeBiome != null || item.aiType != null || item.baseSid != null || item.upgradeSid != null) && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t('catalog.gameDatabaseDialog.info')}</p>
          <div className="grid grid-cols-2 gap-1 text-xs">
            {creatureCost && creatureCost.map((c) => (
              <div key={c.resource} className="flex justify-between bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground capitalize">{c.resource}</span>
                <span className="font-semibold tabular-nums">{c.amount}</span>
              </div>
            ))}
            {item.squadValue !== undefined && (
              <div className="flex justify-between bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.squadValue')}</span>
                <span className="font-semibold tabular-nums">{String(item.squadValue)}</span>
              </div>
            )}
            {item.nativeBiome != null && (
              <div className="flex justify-between bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground">{t('tree.heroEditorDialog.nativeBiome')}</span>
                <span className="font-semibold">{String(item.nativeBiome)}</span>
              </div>
            )}
            {item.aiType != null && (
              <div className="flex justify-between bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.aIType')}</span>
                <span className="font-semibold">{String(item.aiType)}</span>
              </div>
            )}
          </div>
          {(item.baseSid != null || item.upgradeSid != null) && (
            <div className="flex flex-col gap-0.5 text-xs mt-1">
              {item.baseSid != null && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-20 shrink-0">{t('catalog.gameDatabaseDialog.upgradesFrom')}</span>
                  <span className="font-mono">
                    {UNIT_NAMES.get(String(item.baseSid)) ?? String(item.baseSid)}
                    {UNIT_NAMES.has(String(item.baseSid)) && (
                      <span className="text-muted-foreground"> ({String(item.baseSid)})</span>
                    )}
                  </span>
                </div>
              )}
              {item.upgradeSid != null && (
                <div className="flex gap-2">
                  <span className="text-muted-foreground w-20 shrink-0">{t('catalog.gameDatabaseDialog.upgradesTo')}</span>
                  <span className="font-mono">
                    {UNIT_NAMES.get(String(item.upgradeSid)) ?? String(item.upgradeSid)}
                    {UNIT_NAMES.has(String(item.upgradeSid)) && (
                      <span className="text-muted-foreground"> ({String(item.upgradeSid)})</span>
                    )}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Extra fields (generic — excludes creature-specific fields handled above) */}
      {item.description != null && (
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t('mapGrid.mapGameSettingsDialog.description')}</p>
          <p className="text-xs bg-muted rounded px-2 py-1.5 leading-relaxed">{String(item.description)}</p>
        </div>
      )}
      {Object.entries(item)
        .filter(([k]) => !['id', 'name', 'icon', 'subtitle', 'description', 'raw', ...CREATURE_HANDLED_FIELDS].includes(k))
        .map(([k, v]) => {
          if (v === undefined || v === null || v === '') return null
          // Plain objects/arrays (besides the excluded `raw`) would otherwise
          // hit the `String(v)` fallback below and render as "[object
          // Object]" — this generic dump only ever expects primitives.
          if (typeof v === 'object') return null
          return (
            <div key={k} className="flex gap-2 text-xs">
              <span className="text-muted-foreground capitalize w-20 shrink-0">{k}</span>
              <span className="font-mono break-all">{String(v)}</span>
            </div>
          )
        })}

      {/* Raw Core.zip JSON entry — shown as formatted JSON, not stringified
          (a plain object rendered via String() is literally "[object Object]"). */}
      {'raw' in item && item.raw != null && (
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{t('catalog.gameDatabaseDialog.raw')}</p>
          <pre className="text-xs bg-muted rounded px-2 py-1.5 leading-relaxed whitespace-pre-wrap break-all">
            {JSON.stringify(item.raw, null, 2)}
          </pre>
        </div>
      )}

      {/* Named map instances (map objects with entity SIDs) */}
      {instancesOfType.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {t('catalog.gameDatabaseDialog.namedInstances', { length: instancesOfType.length })}
          </p>
          <div className="flex flex-col gap-0.5">
            {instancesOfType.map((e) => (
              <div key={e.sid} className="flex items-center gap-1.5 font-mono text-xs bg-muted rounded px-2 py-0.5">
                <span className="flex-1 break-all">{e.sid}</span>
                {e.x !== undefined && e.z !== undefined && (
                  <span className="text-muted-foreground shrink-0">{e.x}, {e.z}</span>
                )}
                <CopyButton text={e.sid} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hero map placement */}
      {heroCoords.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {t('catalog.gameDatabaseDialog.mapPlacement', { length: heroCoords.length })}
          </p>
          <div className="flex flex-col gap-0.5">
            {heroCoords.map((h, i) => (
              <div key={i} className="flex items-center gap-1.5 text-xs bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground flex-1">{t('catalog.gameDatabaseDialog.mapCoords')}</span>
                <span className="font-semibold tabular-nums">{h.x}, {h.z}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Creature squad placements */}
      {creatureCoords.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {t('catalog.gameDatabaseDialog.mapPlacements2', { length: creatureCoords.length })}
          </p>
          <div className="grid grid-cols-2 gap-0.5">
            {creatureCoords.map((c, i) => (
              <div key={i} className="flex justify-between items-center text-xs bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.coords')}</span>
                <span className="font-semibold tabular-nums">{c.x}, {c.z}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Artifact map placements */}
      {artifactCoords.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
            {t('catalog.gameDatabaseDialog.mapPlacements2', { length: artifactCoords.length })}
          </p>
          <div className="grid grid-cols-2 gap-0.5">
            {artifactCoords.map((a, i) => (
              <div key={i} className="flex justify-between items-center text-xs bg-muted rounded px-2 py-0.5">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.coords')}</span>
                <span className="font-semibold tabular-nums">{a.x}, {a.z}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function GameDatabaseDialog({ open, onOpenChange, focusRequest }: Props) {
  const { t, i18n } = useTranslation()
  const rawCatalog = useCatalogStore((s) => s.catalog)
  useObjectRenderStore((s) => s.index) // redraw when a render job adds images
  const catalogChanges = useCatalogStore((s) => s.catalogChanges)
  const mapEntities = useMapContextStore((s) => s.context?.entities) ?? []
  const heroPlacements = useMapContextStore((s) => s.context?.heroPlacements) ?? []
  const creaturePlacements = useMapContextStore((s) => s.context?.creaturePlacements) ?? []
  const artifactPlacements = useMapContextStore((s) => s.context?.artifactPlacements) ?? []
  const scenario = useScenarioStore((s) => s.scenario)

  // When Core.zip is loaded but a specific entity array is empty (e.g. the zip
  // path didn't match), fall back to the bundled JSON data for that tab so the
  // Game Database is never fully blank.  When Core.zip is not loaded at all we
  // still build a partial catalog from the bundled JSON files — heroes,
  // creatures, and map objects are always available.
  //
  // Additionally, the Core.zip localization lookup for heroes/creatures/map-objects
  // often fails (raw SID-like keys instead of proper names). We overlay names from
  // the bundled static JSON whenever a matching SID exists there.
  const catalog = useMemo(() => {
    const base = rawCatalog

    // Build name-overlay maps from static data (sid → friendly name)
    const heroNames      = new Map(STATIC_HEROES.map(h => [h.id, h.name]))
    const creatureNames  = new Map(STATIC_CREATURES.map(c => [c.id, c.name]))
    const mapObjectNames = new Map(STATIC_MAP_OBJECTS.map(o => [o.id, o.name]))
    const artifactNames  = new Map(STATIC_ARTIFACTS.map(a => [a.id, a.name]))
    const spellNames     = new Map(STATIC_SPELLS.map(s => [s.id, s.name]))

    const heroes = (base && base.heroes.length > 0 ? base.heroes : STATIC_HEROES)
      .map(h => ({ ...h, name: heroNames.get(h.id) ?? h.name }))
    const creatures = (base && base.creatures.length > 0 ? base.creatures : STATIC_CREATURES)
      .map(c => ({ ...c, name: creatureNames.get(c.id) ?? c.name }))
    const mapObjects = (base && base.mapObjects.length > 0 ? base.mapObjects : STATIC_MAP_OBJECTS)
      .map(o => ({ ...o, name: mapObjectNames.get(o.id) ?? o.name }))

    // For artifacts: overlay name + description + slot + rarity from static data.
    const artifactStatic = new Map(STATIC_ARTIFACTS.map(a => [a.id, a]))
    const artifacts = (base && base.artifacts.length > 0 ? base.artifacts : STATIC_ARTIFACTS)
      .map(a => {
        const extra = artifactStatic.get(a.id)
        return {
          ...a,
          name:        artifactNames.get(a.id) ?? a.name,
          description: (a as typeof a & { description?: string }).description ?? extra?.description,
          slot:        a.slot    ?? extra?.slot,
          rarity:      a.rarity  ?? extra?.rarity,
        }
      })

    // For spells: overlay name + description + school + rank from static data.
    const spellStatic = new Map(STATIC_SPELLS.map(s => [s.id, s]))
    const spells = (base && base.spells.length > 0 ? base.spells : STATIC_SPELLS)
      .map(s => {
        const extra = spellStatic.get(s.id)
        return {
          ...s,
          name:        spellNames.get(s.id) ?? s.name,
          description: (s as typeof s & { description?: string }).description ?? extra?.description,
          school:      s.school ?? extra?.school,
          rank:        s.rank   ?? extra?.rank,
        }
      })

    return {
      ...(base ?? { skills: [], buffs: [], factions: [], dialogs: [] }),
      heroes,
      creatures,
      artifacts,
      spells,
      mapObjects,
    }
  }, [rawCatalog])

  const [activeTab, setActiveTab] = useState<TabId>('heroes')
  const [search, setSearch] = useState('')
  const [onlyUsed, setOnlyUsed] = useState(false)
  const [sortBy, setSortBy] = useState<'name' | 'valueHigh' | 'valueLow'>('name')
  const [onlyNew, setOnlyNew] = useState(false)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const favorites = useFavoritesStore((s) => s.favorites)
  const newIdsByTab = useMemo(() => {
    const byTab = new Map<string, Set<string>>()
    for (const kind of SNAPSHOT_KINDS) byTab.set(kind, new Set(catalogChanges?.added[kind] ?? []))
    return byTab
  }, [catalogChanges])
  const newCount = countAdded(catalogChanges)
  const newOnly = onlyNew && newCount > 0
  const newIds = newIdsByTab.get(activeTab)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [filterState, setFilterState] = useState<GameDatabaseFilterState>(loadSavedFilter)

  useEffect(() => {
    if (!focusRequest) return
    setActiveTab(focusRequest.tab as TabId)
    setSelectedId(focusRequest.id)
    setSearch('')
    setOnlyUsed(false)
    setFilterState(DEFAULT_FILTER) // the focused item must not be hidden by a saved filter
    // Only re-run on a genuinely new request (requestId), not on every
    // render — focusRequest is a fresh object each time by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest?.requestId])

  useEffect(() => {
    if (DEBUG.gameDatabase) {
      console.log('[GameDatabase] catalog state:', {
        rawCatalogLoaded: !!rawCatalog,
        heroesCount: catalog.heroes.length,
        creaturesCount: catalog.creatures.length,
        mapObjectsCount: catalog.mapObjects.length,
        artifactsCount: catalog.artifacts.length,
        spellsCount: catalog.spells.length,
      })
    }
  }, [catalog, rawCatalog])

  useEffect(() => {
    if (DEBUG.gameDatabase) {
      console.log('[GameDatabase] activeTab changed:', activeTab, 'items will be:', items.length)
    }
  // items depends on activeTab so this fires correctly
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab])

  // ── Build SID frequency maps ────────────────────────────────────────────────

  // Map placement counts: count catalog type SIDs from named map entities
  // (mapEntities[].type is the catalog item ID, e.g. "dragon_utopia")
  const mapCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const e of mapEntities) {
      if (e.type) counts[e.type] = (counts[e.type] ?? 0) + 1
    }
    return counts
  }, [mapEntities])

  // Script reference counts: traverse quests[*].subQuests[*].triggers[*].actions
  // and interruptions[*].actions, collecting all string params
  const scriptCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    const countActions = (actions: { p?: string[] }[]) => {
      for (const action of actions) {
        for (const p of action.p ?? []) {
          if (p) counts[p] = (counts[p] ?? 0) + 1
        }
      }
    }
    for (const quest of scenario.quests) {
      for (const sq of quest.subQuests) {
        for (const trigger of sq.triggers) {
          countActions(trigger.actions)
        }
      }
    }
    for (const interruption of scenario.interruptions) {
      countActions(interruption.actions)
    }
    return counts
  }, [scenario])

  const totalCount = (id: string) => (mapCounts[id] ?? 0) + (scriptCounts[id] ?? 0)

  // ── Build items for the active tab ──────────────────────────────────────────

  const items: CatalogItem[] = useMemo(() => {
    switch (activeTab) {
      case 'heroes':
        return catalog.heroes.map((h: CatalogHero) => ({
          ...h,
          name: localName(catalog, 'heroes', h),
          subtitle: [factionLabel(normalizeFaction(h.fraction), catalog), h.classType].filter(Boolean).join(' · '),
        }))
      case 'creatures':
        return catalog.creatures.map((c: CatalogCreature) => ({
          ...c,
          name: localName(catalog, 'creatures', c),
          subtitle: [factionLabel(normalizeFaction(c.fraction), catalog), c.tier ? t('catalog.gameDatabaseDialog.tierN', { n: c.tier }) : undefined].filter(Boolean).join(' · '),
        }))
      case 'artifacts':
        return catalog.artifacts.map((a: CatalogArtifact) => ({
          ...a,
          name: localName(catalog, 'artifacts', a),
          subtitle: [a.slot, a.rarity].filter(Boolean).join(' · '),
        }))
      case 'spells':
        return catalog.spells.map((s: CatalogSpell) => ({
          ...s,
          name: localName(catalog, 'spells', s),
          subtitle: [s.school, s.rank ? `Rank ${s.rank}` : undefined].filter(Boolean).join(' · '),
        }))
      case 'skills':
        return catalog.skills.map((s: CatalogSkill) => ({ ...s, name: localName(catalog, 'skills', s) }))
      case 'mapObjects':
        // Excludes category 'artifacts' — those are DB/map/objects/6_artifacts.json's
        // ground-placement entries, already shown (with their real item data) under
        // the Artifacts tab. Showing them again here duplicated every artifact.
        return catalog.mapObjects
          .filter((o: CatalogMapObject) => o.category !== 'artifacts')
          .map((o: CatalogMapObject) => ({
            ...o,
            name: localName(catalog, 'mapObjects', o),
            subtitle: [o.category, o.tag].filter(Boolean).join(' · '),
          }))
      default:
        return []
    }
  }, [catalog, activeTab])

  const sortable = activeTab === 'creatures' || activeTab === 'artifacts' || activeTab === 'mapObjects'

  // Each map object's footprint size bucket, worked out once per catalog.
  const mapSizeById = useMemo(() => new Map(catalog.mapObjects.map((o: CatalogMapObject) => [o.id, sizeKeyOf(objectSizeLabel(o))])), [catalog])

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    const fs = filterState

    const shown = items.filter((item) => {
      if (onlyUsed && totalCount(item.id) === 0) return false
      if (newOnly && !newIds?.has(item.id)) return false
      if (onlyFavorites && activeTab === 'mapObjects' && !isFavoriteObject(item as unknown as CatalogMapObject, favorites)) return false
      if (q && !item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q)) return false

      // Tab-specific filter logic
      if (activeTab === 'heroes' || activeTab === 'creatures') {
        if (!fs.factions.showAll) {
          const raw = (item as CatalogItem & { fraction?: string }).fraction ?? ''
          const faction = normalizeFaction(raw)
          if (fs.factions.enabled[faction] === false) return false
        }
        if (activeTab === 'creatures' && !fs.tiers.showAll) {
          const tier = String((item as CatalogItem & { tier?: number }).tier ?? '')
          if (fs.tiers.enabled[tier] === false) return false
        }
      }
      if (activeTab === 'artifacts') {
        if (!fs.slots.showAll) {
          const slot = (item as CatalogItem & { slot?: string }).slot ?? ''
          if (fs.slots.enabled[slot] === false) return false
        }
        if (!fs.rarities.showAll) {
          const rarity = (item as CatalogItem & { rarity?: string }).rarity ?? ''
          if (fs.rarities.enabled[rarity] === false) return false
        }
      }
      if (activeTab === 'spells' && !fs.schools.showAll) {
        const school = (item as CatalogItem & { school?: string }).school ?? ''
        if (fs.schools.enabled[school] === false) return false
      }
      if (activeTab === 'mapObjects') {
        const { category, biome } = item as CatalogItem & { category?: string; biome?: string }
        // Campaign and custom objects belong to their own switch, not to their category's.
        const key = sidHasWord(item.id, 'campaign') ? 'campaign' : sidHasWord(item.id, 'custom') ? 'custom' : mapCategoryKey(category ?? '')
        if (fs.mapCategories.enabled[key] === false) return false
        // The sub-category lists work as in the Map Grid object browser: all on is every object of the category, turning some off narrows it.
        if (category === 'environments' && fs.mapDecorationSubs.enabled[resolveDecorationSubcategory(item.id, category)] === false) return false
        if (category === 'interactables' && fs.mapInteractableSubs.enabled[resolveInteractableSubcategory(item.id)] === false) return false
        if (fs.mapSizes.enabled[mapSizeById.get(item.id) ?? '1x1'] === false) return false
        if (fs.mapBiomes.enabled[biome || 'none'] === false) return false
      }

      return true
    })
    if (!sortable || sortBy === 'name') return shown
    // Creatures use their squad value; items without one go last in either direction.
    const valueOf = (item: CatalogItem): number | undefined =>
      activeTab === 'creatures' ? (item as CatalogItem & { squadValue?: number }).squadValue : (item as CatalogItem & { value?: number }).value
    const dir = sortBy === 'valueHigh' ? -1 : 1
    return [...shown].sort((a, b) => {
      const va = valueOf(a)
      const vb = valueOf(b)
      if (va === undefined || vb === undefined) return va === vb ? 0 : va === undefined ? 1 : -1
      return (va - vb) * dir || a.name.localeCompare(b.name)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, onlyUsed, newOnly, newIds, filterState, activeTab, mapCounts, scriptCounts, sortBy, mapSizeById, onlyFavorites, favorites])

  // Heroes are shown grouped by faction, in the game's own faction order. Null for
  // every other tab, which keeps its flat list.
  const heroGroups = useMemo(() => {
    if (activeTab !== 'heroes') return null
    return groupByFaction(filtered, (item) =>
      factionDisplayName(
        (item as CatalogItem & { fraction?: string }).fraction ?? '',
        catalog.factions,
      ),
    )
  }, [activeTab, filtered, catalog.factions])

  /** One list row. Shared by the flat and faction-grouped renderings. */
  const renderListRow = (item: CatalogItem) => {
    const count = totalCount(item.id)
    // The enlarged image is the one the detail pane shows (map objects: their render, else the thumbnail).
    const previewSrc = activeTab === 'mapObjects' ? (objectRender(item.id)?.src ?? thumbnailPath(item.icon)) : thumbnailPath(item.icon)
    const row = (
      <button
        key={item.id}
        data-fav-object={activeTab === 'mapObjects' ? item.id : undefined}
        onClick={() => setSelectedId(item.id === selectedId ? null : item.id)}
        className={`flex items-center gap-2 w-full px-2.5 py-1.5 text-left hover:bg-accent transition-colors ${
          selectedId === item.id ? 'bg-accent' : ''
        }`}
      >
        <CatalogIcon iconId={item.icon} name={item.name} size={20} className="shrink-0" src={activeTab === 'mapObjects' ? (objectRender(item.id)?.src ?? undefined) : undefined} />
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium truncate leading-tight">{item.name}</p>
          <p className="text-[10px] text-muted-foreground truncate font-mono">{item.id}</p>
        </div>
        {activeTab === 'mapObjects' && favorites.some((f) => f.kind === 'object' && f.sid === item.id) && (
          <span title={t('mapGrid.favorites.sign')} className="shrink-0 text-amber-500"><BookBookmark className="h-3 w-3" /></span>
        )}
        {count > 0 && (
          <Badge variant="secondary" className="h-4 px-1 text-[10px] shrink-0">
            {count}
          </Badge>
        )}
      </button>
    )
    if (!previewSrc) return row
    return (
      <Tooltip key={item.id}>
        <TooltipTrigger asChild>{row}</TooltipTrigger>
        <TooltipContent side="right" align="start" collisionPadding={12} className="p-1 border-border bg-background">
          <img
            src={previewSrc}
            alt={item.name}
            className="block"
            style={{ maxWidth: 'min(192px, 90vw)', maxHeight: 'min(192px, 80vh)', objectFit: 'contain' }}
          />
        </TooltipContent>
      </Tooltip>
    )
  }

  const selectedItem = useMemo(
    () => (selectedId ? (items.find((i) => i.id === selectedId) ?? null) : null),
    [items, selectedId],
  ) as (CatalogItem & Record<string, unknown>) | null

  // Reset selection when tab changes
  const handleTabChange = (tab: string) => {
    setActiveTab(tab as TabId)
    setSelectedId(null)
    setSearch('')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DraggableDialogContent
        className="p-0 gap-0 overflow-hidden"
        defaultWidth={860}
        defaultHeight={580}
        minWidth={600}
        minHeight={400}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DialogTitle className="sr-only">{t('layout.toolbar.gameDatabase')}</DialogTitle>

        {/* ── Header / drag handle ── */}
        <DraggableDialogDragHandle className="flex items-center px-4 py-2.5 pr-10 border-b border-border shrink-0 gap-3">
          <span className="text-sm font-semibold">{t('layout.toolbar.gameDatabase')}</span>

          {/* Tab bar */}
          <div className="flex flex-1 gap-0.5 overflow-x-auto">
            {TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => handleTabChange(tab)}
                className={`h-6 px-2 text-xs rounded shrink-0 transition-colors ${
                  activeTab === tab
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t(`catalog.gameDatabaseDialog.tabs.${tab}`)}
              </button>
            ))}
          </div>

          {activeTab === 'mapObjects' && (
            <Button
              variant={onlyFavorites ? 'secondary' : 'ghost'}
              size="icon"
              className="h-6 w-6 shrink-0"
              title={t('mapGrid.favorites.onlyFavorites')}
              aria-pressed={onlyFavorites}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <BookBookmark className="h-3.5 w-3.5" />
            </Button>
          )}
          {newCount > 0 && (
            <Button
              variant={onlyNew ? 'secondary' : 'ghost'}
              size="icon"
              className="h-6 w-6 shrink-0"
              title={t('catalog.gameDatabaseDialog.onlyNewTitle', { count: newCount, kinds: SNAPSHOT_KINDS.filter((k) => (catalogChanges?.added[k]?.length ?? 0) > 0).map((k) => `${catalogChanges?.added[k]?.length} ${t(`catalog.gameDatabaseDialog.tabs.${k}`)}`).join(', '), date: new Date(catalogChanges?.detectedAt ?? '').toLocaleDateString(i18n.language) })}
              onClick={() => setOnlyNew((v) => !v)}
            >
              <Sparkles className="h-3.5 w-3.5" />
            </Button>
          )}
        </DraggableDialogDragHandle>

        {/* ── Body ── */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* ── List pane ── */}
            <div className="flex flex-col w-64 shrink-0 border-r border-border">
              {/* Search + filter */}
              <div className="flex items-center gap-1.5 px-2 py-2 border-b border-border">
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('catalog.gameDatabaseDialog.search')}
                  className="h-7 text-xs"
                />
                <Button
                  variant={onlyUsed ? 'secondary' : 'ghost'}
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  title={t('catalog.gameDatabaseDialog.onlyShowItemsPlacedOr')}
                  onClick={() => setOnlyUsed((v) => !v)}
                >
                  <Filter className="h-3.5 w-3.5" />
                </Button>
                {activeTab !== 'skills' && (
                  <GameDatabaseFilter
                    activeTab={activeTab}
                    catalog={catalog}
                    value={filterState}
                    onChange={setFilterState}
                  />
                )}
              </div>
              {sortable && (
                <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-border">
                  <span className="text-xs text-muted-foreground shrink-0">{t('catalog.gameDatabaseDialog.sortBy')}</span>
                  <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                    <SelectTrigger className="h-7 min-w-0 flex-1 px-1.5 py-0 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="name">{t('catalog.gameDatabaseDialog.sortName')}</SelectItem>
                      <SelectItem value="valueHigh">{t('catalog.gameDatabaseDialog.sortValueHigh')}</SelectItem>
                      <SelectItem value="valueLow">{t('catalog.gameDatabaseDialog.sortValueLow')}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Item list */}
              <ScrollArea className="flex-1 min-h-0">
                {filtered.length === 0 && (
                  <p className="text-xs text-muted-foreground text-center py-6 px-3">
                    {onlyUsed ? t('catalog.gameDatabaseDialog.noItemsPlacedOrUsed') : t('catalog.gameDatabaseDialog.noMatches')}
                  </p>
                )}
                {/* Heroes are grouped by faction; every other tab stays flat. The
                    groups are built from `filtered`, so search, the faction filter and
                    "only used" all still apply — empty factions simply drop out. */}
                {heroGroups
                  ? heroGroups.map(({ faction, items: groupItems }) => (
                      <div key={faction}>
                        <div className="sticky top-0 z-10 flex items-center gap-1.5 border-b border-border/60 bg-card px-2.5 py-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            {factionLabel(faction, catalog)}
                          </span>
                          <span className="text-[10px] text-muted-foreground/60">
                            ({groupItems.length})
                          </span>
                        </div>
                        {groupItems.map(renderListRow)}
                      </div>
                    ))
                  : filtered.map(renderListRow)}
              </ScrollArea>

              {/* Footer: item count + Core.zip hint when using built-in data */}
              <div className="px-2.5 py-1.5 border-t border-border text-[10px] text-muted-foreground">
                {t('catalog.gameDatabaseDialog.itemsCount', { shown: filtered.length, total: items.length })}
                {onlyUsed && t('catalog.gameDatabaseDialog.filtered')}
                {newOnly && (newIds?.size ?? 0) > filtered.length && activeTab === 'mapObjects' && (
                  t('catalog.gameDatabaseDialog.hiddenNewObjects', { count: (newIds?.size ?? 0) - filtered.length })
                )}
              </div>
              {!rawCatalog && (
                <div className="px-2.5 py-1.5 border-t border-border text-[10px] text-muted-foreground italic">
                  {t('catalog.gameDatabaseDialog.showingBuiltInDataLoad')}
                </div>
              )}
            </div>

            {/* ── Detail pane ── */}
            <div className="flex-1 min-w-0">
              {selectedItem ? (
                <DetailPane
                  item={selectedItem}
                  mapCount={mapCounts[selectedItem.id] ?? 0}
                  scriptCount={scriptCounts[selectedItem.id] ?? 0}
                  mapEntities={mapEntities}
                  heroPlacements={heroPlacements}
                  creaturePlacements={creaturePlacements}
                  artifactPlacements={artifactPlacements}
                  isMapObject={activeTab === 'mapObjects'}
                />
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                  {t('catalog.gameDatabaseDialog.selectAnItemToSee')}
                </div>
              )}
            </div>
          </div>
      </DraggableDialogContent>
    </Dialog>
  )
}
