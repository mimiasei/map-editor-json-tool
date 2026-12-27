// ─── Game Database view ───────────────────────────────────────────────────────
// Full-pane view of all game data from Core.zip, organised by tabs: filter sidebar, item list and details.
// Shows live instance counts (map placements + script references) and can narrow to placed/used items.

import { localName } from '@/lib/catalog/local-name'
import { useMemo, useState, useEffect } from 'react'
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
import { Copy, Check, Sparkles, BookBookmark, BookOpen, ChevronRight, ChevronUp, ChevronDown, Database, Search, ArrowUpDown, X } from '@/components/ui/icons'
import { Checkbox } from '@/components/ui/checkbox'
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
import { cn } from '@/lib/utils'
import GameText, { hasUnknownAmount } from '@/components/common/GameText'
import ArtifactEffects from '@/components/catalog/ArtifactEffects'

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
  onClose: () => void
  /** Jumps to a specific tab + item — e.g. a hero/object sid clicked from a
   *  Card view condition/action sentence (useViewBridgeStore's
   *  pendingDatabaseFocus). requestId makes re-clicking the same sid while
   *  the view is already open still re-apply the focus. */
  focusRequest?: DatabaseFocusRequest | null
}

// ─── Tab config ───────────────────────────────────────────────────────────────

// The app's own name (not translated).
const BRAND = 'Olden Era Scenario Editor'

const FILTERS_COLLAPSED_KEY = 'oe-game-database-filters-collapsed'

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

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{children}</p>
}

function DetailPane({
  item,
  mapCount,
  scriptCount,
  mapEntities,
  heroPlacements,
  creaturePlacements,
  artifactPlacements,
  isMapObject,
  kind,
  tab,
}: {
  item: CatalogItem & Record<string, unknown>
  isMapObject: boolean
  kind: string
  tab: TabId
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
  const skillLevels = item.levels as CatalogSkill['levels']
  const subSkills = item.subSkills as CatalogSkill['subSkills']

  const properties = Object.entries(item).filter(([k, v]) => {
    if (['id', 'name', 'icon', 'subtitle', 'description', 'lore', 'raw', 'levels', 'subSkills', ...CREATURE_HANDLED_FIELDS].includes(k)) return false
    // Plain objects/arrays would render as "[object Object]"; the table only holds primitives.
    return v !== undefined && v !== null && v !== '' && typeof v !== 'object'
  })
  const rawText = 'raw' in item && item.raw != null ? JSON.stringify(item.raw, null, 2) : null
  // Collapsed by default, and again for every entry: the dump is for checking, the sections above are for reading.
  const [rawOpen, setRawOpen] = useState(false)
  useEffect(() => setRawOpen(false), [item.id])
  const [copied, setCopied] = useState(false)
  const copySid = () => {
    navigator.clipboard.writeText(item.id).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }
  const RawChevron = rawOpen ? ChevronUp : ChevronDown

  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto px-8 py-6 text-sm">
      <div className="flex items-center justify-between gap-3">
        <Eyebrow>{t('catalog.gameDatabaseDialog.details')}</Eyebrow>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">{kind}</span>
      </div>

      {/* Icon + name */}
      <div className="flex items-center gap-4">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <PortraitThumb
            iconId={item.icon as string | undefined}
            name={item.name}
            size={52}
            previewSize={192}
            resolve={isMapObject ? (icon) => objectRender(item.id)?.src ?? thumbnailPath(icon) : undefined}
          />
        </span>
        <div className="min-w-0">
          <h2 className="text-3xl font-bold leading-tight tracking-tight">{item.name}</h2>
          {item.subtitle && <p className="text-sm text-muted-foreground">{item.subtitle}</p>}
        </div>
      </div>

      {/* SID */}
      <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
        <span className="text-[11px] font-semibold tracking-[0.12em] text-muted-foreground">{t('shared.sID')}</span>
        <span className="min-w-0 flex-1 break-all font-mono text-sm">{item.id}</span>
        <button type="button" onClick={copySid} className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-primary hover:underline">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? t('catalog.gameDatabaseDialog.copied') : t('catalog.gameDatabaseDialog.copy')}
        </button>
      </div>

      {/* What an artifact gives, read from its bonuses: the game's own text hides the numbers in ranges and icon tags. */}
      {tab === 'artifacts' && <ArtifactEffects artifact={item as unknown as CatalogArtifact} />}

      {item.description != null && item.description !== '' && (
        <div className="space-y-1.5">
          <Eyebrow>{tab === 'artifacts' ? t('catalog.gameDatabaseDialog.inGameText') : t('mapGrid.mapGameSettingsDialog.description')}</Eyebrow>
          <p className={tab === 'artifacts' ? 'leading-relaxed text-muted-foreground' : 'leading-relaxed'}><GameText text={String(item.description)} /></p>
          {hasUnknownAmount(String(item.description)) && <p className="text-xs text-muted-foreground">{t('catalog.gameDatabaseDialog.unknownAmountNote')}</p>}
        </div>
      )}

      {tab === 'mapObjects' && typeof item.lore === 'string' && item.lore !== '' && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.lore')}</Eyebrow>
          <p className="italic leading-relaxed text-muted-foreground">{item.lore}</p>
        </div>
      )}

      {/* A skill's levels (what each grants) and the sub-skills it offers. */}
      {tab === 'skills' && skillLevels && skillLevels.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.levelsTitle')}</Eyebrow>
          <ol className="space-y-1.5">
            {skillLevels.map((l, i) => (
              <li key={i} className="rounded-lg border border-border bg-card px-4 py-2.5">
                <p className="font-semibold">{l.name}</p>
                <p className="text-muted-foreground"><GameText text={l.description} /></p>
              </li>
            ))}
          </ol>
        </div>
      )}
      {tab === 'skills' && subSkills && subSkills.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.subSkillsTitle')}</Eyebrow>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {subSkills.map((x) => (
              <li key={x.id} className="rounded-lg border border-border bg-card px-4 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{x.name}</p>
                  <span className="shrink-0 text-[11px] text-muted-foreground">{t('catalog.gameDatabaseDialog.subSkillLevel', { level: x.level })}</span>
                </div>
                <p className="text-sm text-muted-foreground"><GameText text={x.description} /></p>
              </li>
            ))}
          </ul>
          {[...skillLevels ?? [], ...subSkills].some((x) => hasUnknownAmount(x.description)) && <p className="text-xs text-muted-foreground">{t('catalog.gameDatabaseDialog.unknownAmountNote')}</p>}
        </div>
      )}

      {/* Instance counts */}
      <div className="space-y-1.5">
        <Eyebrow>{t('catalog.gameDatabaseDialog.usage')}</Eyebrow>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-2.5">
            <span>{t('catalog.gameDatabaseDialog.mapPlacements')}</span>
            <span className="text-base font-semibold tabular-nums">{mapCount}</span>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-2.5">
            <span>{t('catalog.gameDatabaseDialog.scriptRefs')}</span>
            <span className="text-base font-semibold tabular-nums">{scriptCount}</span>
          </div>
        </div>
      </div>

      {/* Creature stats */}
      {creatureStats && <CreatureStatsSection stats={creatureStats} cellClassName="bg-primary/10" />}

      {/* Creature cost + misc */}
      {(creatureCost || item.squadValue !== undefined || item.nativeBiome != null || item.aiType != null || item.baseSid != null || item.upgradeSid != null) && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.info')}</Eyebrow>
          <div className="grid grid-cols-2 gap-2 text-sm">
            {creatureCost && creatureCost.map((c) => (
              <div key={c.resource} className="flex justify-between rounded-lg border border-border bg-card px-3 py-1.5">
                <span className="capitalize text-muted-foreground">{c.resource}</span>
                <span className="font-semibold tabular-nums">{c.amount}</span>
              </div>
            ))}
            {item.squadValue !== undefined && (
              <div className="flex justify-between rounded-lg border border-border bg-card px-3 py-1.5">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.squadValue')}</span>
                <span className="font-semibold tabular-nums">{String(item.squadValue)}</span>
              </div>
            )}
            {item.nativeBiome != null && (
              <div className="flex justify-between rounded-lg border border-border bg-card px-3 py-1.5">
                <span className="text-muted-foreground">{t('tree.heroEditorDialog.nativeBiome')}</span>
                <span className="font-semibold">{String(item.nativeBiome)}</span>
              </div>
            )}
            {item.aiType != null && (
              <div className="flex justify-between rounded-lg border border-border bg-card px-3 py-1.5">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.aIType')}</span>
                <span className="font-semibold">{String(item.aiType)}</span>
              </div>
            )}
          </div>
          {(item.baseSid != null || item.upgradeSid != null) && (
            <div className="mt-1 flex flex-col gap-0.5 text-sm">
              {item.baseSid != null && (
                <div className="flex gap-2">
                  <span className="w-28 shrink-0 text-muted-foreground">{t('catalog.gameDatabaseDialog.upgradesFrom')}</span>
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
                  <span className="w-28 shrink-0 text-muted-foreground">{t('catalog.gameDatabaseDialog.upgradesTo')}</span>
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

      {/* Everything else the entry holds, as a table of its plain values */}
      {properties.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.properties')}</Eyebrow>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-px overflow-hidden rounded-lg border border-border bg-border">
            {properties.map(([k, v]) => (
              <div key={k} className="min-w-0 bg-card px-3 py-2">
                <p className="truncate text-xs text-muted-foreground">{k}</p>
                <p className="break-all font-mono text-xs">{String(v)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Raw Core.zip JSON entry, shown as formatted JSON */}
      {rawText && (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <button type="button" aria-expanded={rawOpen} onClick={() => setRawOpen((v) => !v)} className="flex w-full items-center justify-between px-4 py-2.5 text-left">
            <span className="font-semibold">{t('catalog.gameDatabaseDialog.rawData')}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">{t('catalog.gameDatabaseDialog.jsonPreview')}<RawChevron aria-hidden className="h-3.5 w-3.5" /></span>
          </button>
          {rawOpen && (
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all border-t border-border bg-muted/50 px-4 py-3 font-mono text-xs leading-relaxed">{rawText}</pre>
          )}
        </div>
      )}

      {/* Named map instances (map objects with entity SIDs) */}
      {instancesOfType.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.namedInstances', { length: instancesOfType.length })}</Eyebrow>
          <div className="flex flex-col gap-1">
            {instancesOfType.map((e) => (
              <div key={e.sid} className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 font-mono text-xs">
                <span className="flex-1 break-all">{e.sid}</span>
                {e.x !== undefined && e.z !== undefined && (
                  <span className="shrink-0 text-muted-foreground">{e.x}, {e.z}</span>
                )}
                <CopyButton text={e.sid} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hero map placement */}
      {heroCoords.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.mapPlacement', { length: heroCoords.length })}</Eyebrow>
          <div className="flex flex-col gap-1">
            {heroCoords.map((h, i) => (
              <div key={i} className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs">
                <span className="flex-1 text-muted-foreground">{t('catalog.gameDatabaseDialog.mapCoords')}</span>
                <span className="font-semibold tabular-nums">{h.x}, {h.z}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Creature squad placements */}
      {creatureCoords.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.mapPlacements2', { length: creatureCoords.length })}</Eyebrow>
          <div className="grid grid-cols-2 gap-1">
            {creatureCoords.map((c, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-1.5 text-xs">
                <span className="text-muted-foreground">{t('catalog.gameDatabaseDialog.coords')}</span>
                <span className="font-semibold tabular-nums">{c.x}, {c.z}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Artifact map placements */}
      {artifactCoords.length > 0 && (
        <div className="space-y-1.5">
          <Eyebrow>{t('catalog.gameDatabaseDialog.mapPlacements2', { length: artifactCoords.length })}</Eyebrow>
          <div className="grid grid-cols-2 gap-1">
            {artifactCoords.map((a, i) => (
              <div key={i} className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-1.5 text-xs">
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

export default function GameDatabaseView({ onClose, focusRequest }: Props) {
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
  const [filtersCollapsed, setFiltersCollapsed] = useState(() => { try { return localStorage.getItem(FILTERS_COLLAPSED_KEY) === '1' } catch { return false } })
  const toggleFiltersCollapsed = () => setFiltersCollapsed((v) => {
    try { localStorage.setItem(FILTERS_COLLAPSED_KEY, v ? '0' : '1') } catch { /* private mode: not remembered */ }
    return !v
  })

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
            subtitle: [o.category, o.tag].filter(Boolean).join(' / '),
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
        className={cn(
          'flex w-full items-center gap-3 border-b border-l-[3px] border-b-border/60 px-4 py-2 text-left transition-colors hover:bg-accent',
          selectedId === item.id ? 'border-l-primary bg-[var(--column-left)] hover:bg-[var(--column-left)] dark:bg-card dark:hover:bg-card' : 'border-l-transparent',
        )}
      >
        <CatalogIcon iconId={item.icon} name={item.name} size={32} className="shrink-0 rounded-md" src={activeTab === 'mapObjects' ? (objectRender(item.id)?.src ?? undefined) : undefined} />
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{item.name}</p>
          <p className="truncate font-mono text-xs text-muted-foreground">{item.id}</p>
        </div>
        {activeTab === 'mapObjects' && favorites.some((f) => f.kind === 'object' && f.sid === item.id) && (
          <span title={t('mapGrid.favorites.sign')} className="shrink-0 text-amber-500"><BookBookmark className="h-3 w-3" /></span>
        )}
        {count > 0 && (
          <Badge variant="secondary" className="h-5 shrink-0 px-1.5 text-xs">
            {count}
          </Badge>
        )}
        {selectedId === item.id && <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-primary" />}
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

  const tabLabel = t(`catalog.gameDatabaseDialog.tabs.${activeTab}`)

  // Escape closes the view, unless a menu (the sort list) is open and takes it first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[role="listbox"], [role="dialog"], [role="menu"]')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-card">
      {/* ── Header ── */}
      <div className="shrink-0 px-6 pt-5">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Database aria-hidden className="h-5 w-5" /></span>
          <h1 className="text-2xl font-semibold tracking-tight">{t('layout.toolbar.gameDatabase')}</h1>
          <div className="ml-auto flex items-center gap-2">
            <span className="mr-2 hidden text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground sm:inline">{BRAND}</span>
            <Button variant="ghost" size="icon" className="h-9 w-9" title={t('hotkeys.actions.manual')} aria-label={t('hotkeys.actions.manual')} onClick={() => window.dispatchEvent(new Event('oe:manual'))}>
              <BookOpen className="h-4 w-4" />
            </Button>
            {newCount > 0 && (
              <Button
                variant={onlyNew ? 'secondary' : 'ghost'}
                size="icon"
                className="h-9 w-9"
                aria-pressed={onlyNew}
                title={t('catalog.gameDatabaseDialog.onlyNewTitle', { count: newCount, kinds: SNAPSHOT_KINDS.filter((k) => (catalogChanges?.added[k]?.length ?? 0) > 0).map((k) => `${catalogChanges?.added[k]?.length} ${t(`catalog.gameDatabaseDialog.tabs.${k}`)}`).join(', '), date: new Date(catalogChanges?.detectedAt ?? '').toLocaleDateString(i18n.language) })}
                onClick={() => setOnlyNew((v) => !v)}
              >
                <Sparkles className="h-4 w-4" />
              </Button>
            )}
            <Button variant="secondary" size="icon" className="h-10 w-10 rounded-xl" title={t('ui.close')} aria-label={t('ui.close')} onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-4 flex flex-wrap gap-1 border-b border-border" role="tablist">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => handleTabChange(tab)}
              className={cn(
                '-mb-px shrink-0 rounded-t-lg border-b-2 px-5 py-2.5 text-sm transition-colors',
                activeTab === tab ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t(`catalog.gameDatabaseDialog.tabs.${tab}`)}
            </button>
          ))}
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {activeTab !== 'skills' && (
          <GameDatabaseFilter
            activeTab={activeTab}
            catalog={catalog}
            value={filterState}
            onChange={setFilterState}
            onReset={() => { setOnlyUsed(false); setOnlyFavorites(false) }}
            collapsed={filtersCollapsed}
            onToggleCollapsed={toggleFiltersCollapsed}
          >
            <section className="space-y-2 border-b border-border/70 px-4 py-3">
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <Checkbox className="mt-0.5" checked={onlyUsed} onCheckedChange={(v) => setOnlyUsed(v === true)} />
                <span>{t('catalog.gameDatabaseDialog.onlyShowItemsPlacedOr')}</span>
              </label>
            </section>
          </GameDatabaseFilter>
        )}

        {/* ── List pane ── */}
        <div className="flex w-[22rem] shrink-0 flex-col border-r border-border xl:w-[26rem]">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <div className="relative min-w-0 flex-1">
              <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('catalog.gameDatabaseDialog.search')}
                className="h-10 pl-9 text-sm"
              />
            </div>
            {activeTab === 'mapObjects' && (
              <Button
                variant={onlyFavorites ? 'secondary' : 'outline'}
                size="icon"
                className="h-10 w-10 shrink-0"
                title={t('mapGrid.favorites.onlyFavorites')}
                aria-pressed={onlyFavorites}
                onClick={() => setOnlyFavorites((v) => !v)}
              >
                <BookBookmark className="h-4 w-4" />
              </Button>
            )}
            {sortable && (
              <Select value={sortBy} onValueChange={(v) => setSortBy(v as typeof sortBy)}>
                <SelectTrigger className="h-10 w-auto shrink-0 gap-2 px-3 text-sm" aria-label={t('catalog.gameDatabaseDialog.sortBy')}>
                  <ArrowUpDown aria-hidden className="h-4 w-4 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="name">{t('catalog.gameDatabaseDialog.sortName')}</SelectItem>
                  <SelectItem value="valueHigh">{t('catalog.gameDatabaseDialog.sortValueHigh')}</SelectItem>
                  <SelectItem value="valueLow">{t('catalog.gameDatabaseDialog.sortValueLow')}</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="flex items-center justify-between border-b border-border bg-primary/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            <span>{tabLabel}</span>
            <span className="normal-case tracking-normal">{t('catalog.gameDatabaseDialog.listCount', { count: filtered.length })}</span>
          </div>

          {/* Item list */}
          <ScrollArea className="min-h-0 flex-1">
            {filtered.length === 0 && (
              <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                {onlyUsed ? t('catalog.gameDatabaseDialog.noItemsPlacedOrUsed') : t('catalog.gameDatabaseDialog.noMatches')}
              </p>
            )}
            {/* Heroes are grouped by faction; every other tab stays flat. The
                groups are built from `filtered`, so search, the faction filter and
                "only used" all still apply — empty factions simply drop out. */}
            {heroGroups
              ? heroGroups.map(({ faction, items: groupItems }) => (
                  <div key={faction}>
                    <div className="sticky top-0 z-10 flex items-center gap-1.5 border-b border-border/60 bg-card px-4 py-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {factionLabel(faction, catalog)}
                      </span>
                      <span className="text-[11px] text-muted-foreground/60">
                        ({groupItems.length})
                      </span>
                    </div>
                    {groupItems.map(renderListRow)}
                  </div>
                ))
              : filtered.map(renderListRow)}
          </ScrollArea>

          {!rawCatalog && (
            <div className="border-t border-border px-4 py-2 text-xs italic text-muted-foreground">
              {t('catalog.gameDatabaseDialog.showingBuiltInDataLoad')}
            </div>
          )}
        </div>

        {/* ── Detail pane ── */}
        <div className="min-w-0 flex-1">
          {selectedItem ? (
            <DetailPane
              item={selectedItem}
              kind={t(`catalog.gameDatabaseDialog.kinds.${activeTab}`)}
              mapCount={mapCounts[selectedItem.id] ?? 0}
              scriptCount={scriptCounts[selectedItem.id] ?? 0}
              mapEntities={mapEntities}
              heroPlacements={heroPlacements}
              creaturePlacements={creaturePlacements}
              artifactPlacements={artifactPlacements}
              isMapObject={activeTab === 'mapObjects'}
              tab={activeTab}
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              {t('catalog.gameDatabaseDialog.selectAnItemToSee')}
            </div>
          )}
        </div>
      </div>

      {/* ── Footer ── */}
      <div className="flex shrink-0 items-center justify-between border-t border-border px-6 py-2.5 text-xs text-muted-foreground">
        <span>
          {t('catalog.gameDatabaseDialog.itemsCount', { shown: filtered.length, total: items.length })}
          {onlyUsed && t('catalog.gameDatabaseDialog.filtered')}
          {newOnly && (newIds?.size ?? 0) > filtered.length && activeTab === 'mapObjects' && (
            t('catalog.gameDatabaseDialog.hiddenNewObjects', { count: (newIds?.size ?? 0) - filtered.length })
          )}
        </span>
        <span>{tabLabel} / {t('layout.toolbar.gameDatabase')}</span>
      </div>
    </div>
  )
}
