import { localName } from '@/lib/catalog/local-name'
import { useState, useMemo, useRef } from 'react'
import { ENTITY_REGISTRIES, toTitleCase } from '@/schema/entities'
import type { EntityCategory, EntityEntry } from '@/schema/entities'
import { useCatalogStore } from '@/store/useCatalogStore'
import { useScenarioStore } from '@/store/useScenarioStore'
import type { CatalogMapObject } from '@/lib/catalog/types'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { ChevronsUpDown, LayoutGrid, SlidersHorizontal, X } from '@/components/ui/icons'
import MapObjectFilter, { type MapObjectFilterState, loadSavedFilter, passesGroupFilter } from '@/components/catalog/MapObjectFilter'
import { CatalogIcon, PortraitThumb, heroPortraitPath } from '@/lib/catalog/thumbnails'
import HeroPickerDialog from '@/components/catalog/HeroPickerDialog'
import SquadPickerDialog from '@/components/catalog/SquadPickerDialog'
import { humanizeFxId } from '@/lib/vfx-options'
import { describeArtifactEffects, summarizeArtifactEffects } from '@/lib/artifact-effects'
import GridPicker from '@/components/common/GridPicker'
import { plainGameText } from '@/components/common/GameText'
import { useTranslation } from 'react-i18next'
import i18n from '@/lib/i18n'

// ─── Types ───────────────────────────────────────────────────────────────────

interface Props {
  value: string
  onChange: (value: string) => void
  category: EntityCategory
  placeholder?: string
  /** Optional: restrict results to ids in this set, applied after the
   *  built-in map object category/interactable filter (e.g. "only map
   *  objects that have a matching objects_logic entry" — CustomObjectEditorDialog's
   *  from-scratch native-behavior picker). Undefined means no restriction. */
  restrictToIds?: Set<string>
  /** Ids that are taken already and are left out of the choices (a hero can hold an artifact only once). */
  excludeIds?: string[]
  /** Group results by each entry's `group` label (map objects: their
   *  catalog category, e.g. "Decoration"/"Interactive"/"Artifact" — see
   *  MAP_OBJECT_CATEGORY_GROUP_LABELS) and sort both the groups and the
   *  entries within each group alphabetically ascending. Opt-in per call
   *  site (CustomObjectEditorDialog's Visual/Native-behavior pickers) —
   *  every other EntityCombobox usage keeps today's unsorted catalog order. */
  groupByCategory?: boolean
  /** Choices listed before the category's own entries (the Random choice of a squad picker). */
  extraEntries?: EntityEntry[]
  /** Show the choices as the grid picker (large cards, paged) instead of the plain list. Used by the custom hero, artifact, object and buff tools. */
  grid?: boolean
}

// Excludes any id that looks campaign/tutorial-specific — used by the vfx/
// interactiveObject/decoration entity categories below, each of which wants
// "everything a custom map maker could plausibly use," not the ~90 real
// Core.zip entries (confirmed: 24 environments, 61 interactables, 3
// artifacts, 1 block) that only make sense inside Unfrozen's own campaign
// missions/tutorial. None of DB/map/objects/5_fxs.json's 22 entries match
// this today, but the check stays in place for vfx too as a guard against a
// future Core.zip adding some — same instinct as HIDDEN_CONDITION_TYPES/
// HIDDEN_ACTION_TYPES elsewhere in this codebase.
const CAMPAIGN_OR_TUTORIAL_ID = /campaign|tutorial/i

// Friendly labels for CatalogMapObject.category (shared.mapObjectCategories), used only when a caller
// opts into `groupByCategory` — the keys are exhaustive against
// CatalogMapObject['category'] in src/lib/catalog/types.ts.
const mapObjectCategoryLabel = (category: CatalogMapObject['category']): string => i18n.t(`shared.mapObjectCategories.${category}`)

// ─── Hook: build the entry list from catalog or static fallback ───────────────

export function useCatalogEntries(category: EntityCategory): EntityEntry[] {
  const catalog = useCatalogStore((s) => s.catalog)
  // Custom artifacts (issue #150) aren't part of the Core.zip-built catalog —
  // they're scenario-local, so their display name resolves against this
  // project's own localization map, not the catalog's (game-wide) one.
  const customArtifacts = useScenarioStore((s) => s.customArtifacts)
  // Custom buffs (issue #165) — same reasoning as custom artifacts above:
  // scenario-local, resolved against this project's own localization map.
  const customBuffs = useScenarioStore((s) => s.customBuffs)
  const customHeroes = useScenarioStore((s) => s.customHeroes)
  const localization = useScenarioStore((s) => s.localization)

  return useMemo(() => {
    // Scenario-local clones are in neither the catalog nor the static registry.
    const customHeroEntries = (): EntityEntry[] =>
      Object.values(customHeroes).map((def) => {
        const nameSid = typeof def.definition.name === 'string' ? def.definition.name : def.heroSid
        const icon = typeof def.definition.icon === 'string' ? def.definition.icon : undefined
        return { id: def.heroSid, label: localization[nameSid] ?? def.heroSid, icon }
      })
    if (!catalog) return category === 'hero' ? [...ENTITY_REGISTRIES.hero, ...customHeroEntries()] : ENTITY_REGISTRIES[category]

    switch (category) {
      case 'hero':
        return [...catalog.heroes.map((h) => ({ id: h.id, label: localName(catalog, 'heroes', h), icon: h.icon, detail: [h.fraction && toTitleCase(h.fraction), h.classType && toTitleCase(h.classType)].filter(Boolean).join(' · ') || undefined })), ...customHeroEntries()]
      case 'creature':
        return catalog.creatures.map((c) => ({ id: c.id, label: localName(catalog, 'creatures', c), icon: c.icon, group: c.fraction ? (catalog.factions.find((f) => f.id === c.fraction)?.name ?? toTitleCase(c.fraction)) : undefined }))
      case 'artifact': {
        // The card shows what the artifact grants (its bonuses), falling back to rarity and slot for the few without any.
        const names = {
          spell: (id: string) => { const sp = catalog.spells.find((x) => x.id === id); return sp ? localName(catalog, 'spells', sp) : id },
          skill: (id: string) => { const sk = catalog.skills.find((x) => x.id === id); return sk ? localName(catalog, 'skills', sk) : id },
        }
        const real = catalog.artifacts.map((a) => ({
          id: a.id,
          label: localName(catalog, 'artifacts', a),
          icon: a.icon,
          detail: summarizeArtifactEffects(describeArtifactEffects(a.raw, names)) || [a.rarity && toTitleCase(a.rarity), a.slot && toTitleCase(a.slot)].filter(Boolean).join(' · ') || undefined,
        }))
        const custom = Object.values(customArtifacts).map((def) => {
          const nameSid = typeof def.template.name === 'string' ? def.template.name : def.id
          const icon = typeof def.template.icon === 'string' ? def.template.icon : undefined
          return { id: def.id, label: localization[nameSid] ?? nameSid, icon, detail: summarizeArtifactEffects(describeArtifactEffects(def.template, names)) || undefined }
        })
        return [...real, ...custom]
      }
      case 'mapObject':
        return catalog.mapObjects.map((o) => ({
          id: o.id,
          label: localName(catalog, 'mapObjects', o),
          icon: o.icon,
          group: mapObjectCategoryLabel(o.category),
        }))
      case 'vfx':
        return catalog.mapObjects
          .filter((o) => o.category === 'fxs' && !CAMPAIGN_OR_TUTORIAL_ID.test(o.id))
          .map((o) => ({ id: o.id, label: humanizeFxId(o.id), icon: o.icon }))
      case 'interactiveObject':
        // SpawnObject ("Spawn Interactive Object") isn't limited to the
        // 'interactables' category file — some 'artifacts' entries are
        // interactive too (per-entry isInteractable, same field the
        // 'mapObject' filter's "Interactive only" toggle already uses) — so
        // this filters on that flag directly rather than by category.
        return catalog.mapObjects
          .filter((o) => o.isInteractable && !CAMPAIGN_OR_TUTORIAL_ID.test(o.id))
          .map((o) => ({ id: o.id, label: localName(catalog, 'mapObjects', o), icon: o.icon }))
      case 'decoration':
        // SpawnMapObject ("Spawn Decoration Object") is explicitly
        // non-interactive per its own description — DB/map/objects/
        // 1_environments.json (CatalogMapObject category 'environments') is
        // the one category file that's non-interactive for every entry.
        return catalog.mapObjects
          .filter((o) => o.category === 'environments' && !CAMPAIGN_OR_TUTORIAL_ID.test(o.id))
          .map((o) => ({ id: o.id, label: localName(catalog, 'mapObjects', o), icon: o.icon }))
      case 'spell': {
        // Several real spells share one name and icon (the Summon Avatar ones exist per faction: bonus_magic_astral_summon_2,
        // _unfrozen_2, _nature_2), so those cards show the id to tell them apart.
        const nameCount = new Map<string, number>()
        for (const s of catalog.spells) nameCount.set(s.name, (nameCount.get(s.name) ?? 0) + 1)
        return catalog.spells.map((s) => ({ id: s.id, label: localName(catalog, 'spells', s), icon: s.icon, group: s.school ? (SPELL_SCHOOL_NAMES[s.school] ?? toTitleCase(s.school)) : undefined, detail: (nameCount.get(s.name) ?? 0) > 1 ? s.id : undefined, description: s.description }))
      }
      case 'skill':
        // The skill's own text tells apart the entries that share a name (the pseudo "Attribute Bonus" skills).
        return catalog.skills.map((s) => ({ id: s.id, label: localName(catalog, 'skills', s), icon: s.icon, detail: s.description ? plainGameText(s.description) : undefined }))
      case 'buff': {
        const real = catalog.buffs.map((b) => ({ id: b.id, label: localName(catalog, 'buffs', b), icon: b.icon }))
        const custom = Object.values(customBuffs).map((def) => {
          const nameSid = typeof def.template.name_ === 'string' ? def.template.name_ : def.id
          const icon = typeof def.template.icon === 'string' ? def.template.icon : undefined
          return { id: def.id, label: localization[nameSid] ?? nameSid, icon }
        })
        return [...real, ...custom]
      }
      case 'squadTemplate': {
        // Squad templates have no display name of their own — compose one
        // from fraction/tier plus the real unit names inside it (issue #143),
        // resolved via a Map rather than a per-template .find() since there
        // are ~4200 templates.
        const creatureNameById = new Map(catalog.creatures.map((c) => [c.id, localName(catalog, 'creatures', c)]))
        return catalog.squadTemplates.map((t) => {
          const units = t.unitSids.map((sid) => creatureNameById.get(sid) ?? sid).join(', ')
          const fraction = t.fraction ? t.fraction.charAt(0).toUpperCase() + t.fraction.slice(1) : 'Unknown'
          return { id: t.id, label: `${fraction} T${t.tier} — ${units || t.id}` }
        })
      }
      default:
        return ENTITY_REGISTRIES[category] ?? []
    }
  }, [catalog, category, customArtifacts, customBuffs, customHeroes, localization])
}

// ─── Map object filter helpers ────────────────────────────────────────────────

function applyMapObjectFilter(
  entries: EntityEntry[],
  rawObjects: CatalogMapObject[] | undefined,
  filter: MapObjectFilterState,
): EntityEntry[] {
  if (!rawObjects) return entries

  const allowed = new Set(
    rawObjects
      .filter((o) => {
        if (!filter.categories[o.category]) return false
        if (!passesGroupFilter(o.id, filter.onlyGroups)) return false
        return true
      })
      .map((o) => o.id),
  )

  return entries.filter((e) => allowed.has(e.id))
}

function renderEntityItem(entry: EntityEntry, onChange: (value: string) => void, setOpen: (open: boolean) => void) {
  return (
    <CommandItem
      key={entry.id}
      value={entry.id}
      onSelect={() => {
        onChange(entry.id)
        setOpen(false)
      }}
      className="flex justify-between gap-2 text-xs py-1"
    >
      <span className="flex items-center gap-1.5 min-w-0">
        {entry.icon && (
          <CatalogIcon size={16} iconId={entry.icon} name={entry.label} />
        )}
        <span className="truncate">{entry.label}</span>
      </span>
      <span className="text-xs text-muted-foreground font-mono truncate max-w-[45%]">
        {entry.id}
      </span>
    </CommandItem>
  )
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * Searchable combobox backed by catalog data (when loaded) or static fallbacks.
 * For the `mapObject` category a filter button (⚙) is shown to narrow results
 * by interactability and category.
 *
 * Display format: "Entity Name" visible, ID written to JSON.
 * Free-text entry is always accepted for forward-compatibility.
 */
// The game's own names for the spell schools (ui.json: "Daylight Magic", "Nightshade Magic", "Arcane Magic", "Primal Magic").
const SPELL_SCHOOL_NAMES: Record<string, string> = { day: 'Daylight', night: 'Nightshade', space: 'Arcane', primal: 'Primal', neutral: 'Neutral' }

export default function EntityCombobox({ value, onChange, category, placeholder, restrictToIds, excludeIds, groupByCategory, extraEntries, grid }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [filterOpen, setFilterOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const [filter, setFilter] = useState<MapObjectFilterState>(() => loadSavedFilter())

  const categoryEntries = useCatalogEntries(category)
  const allEntries = useMemo(() => (extraEntries ? [...extraEntries, ...categoryEntries] : categoryEntries), [extraEntries, categoryEntries])
  const catalog = useCatalogStore((s) => s.catalog)
  const rawMapObjects = category === 'mapObject' ? catalog?.mapObjects : undefined

  // Speaker portrait of the currently selected hero, if one is set and its PNG has
  // been extracted. Resolved from the hero record so a typed SID also shows art.
  const portraitIcon = useMemo(() => {
    if (category !== 'hero' || !value) return undefined
    const hero = catalog?.heroes?.find((h) => h.id === value)
    return hero?.icon ?? value
  }, [category, value, catalog])
  const portraitSrc = portraitIcon ? heroPortraitPath(portraitIcon) : null

  const filteredByMapFilter = useMemo(
    () =>
      category === 'mapObject'
        ? applyMapObjectFilter(allEntries, rawMapObjects, filter)
        : allEntries,
    [allEntries, rawMapObjects, filter, category],
  )

  const restricted = useMemo(
    () => filteredByMapFilter.filter((e) => (!restrictToIds || restrictToIds.has(e.id)) && !excludeIds?.includes(e.id)),
    [filteredByMapFilter, restrictToIds, excludeIds],
  )

  const filtered = useMemo(() => {
    if (!value) return restricted
    const q = value.toLowerCase()
    return restricted.filter(
      (e) => e.id.toLowerCase().includes(q) || e.label.toLowerCase().includes(q),
    )
  }, [restricted, value])

  // Grouped view for callers that opt in (groupByCategory) — buckets by
  // each entry's `group` label and sorts both the bucket order and the
  // entries within each bucket alphabetically ascending. `null` when not
  // requested, so the render below falls back to today's flat list.
  const groupedEntries = useMemo(() => {
    if (!groupByCategory) return null
    const byGroup = new Map<string, EntityEntry[]>()
    for (const entry of filtered) {
      const group = entry.group ?? 'Other'
      const bucket = byGroup.get(group)
      if (bucket) bucket.push(entry)
      else byGroup.set(group, [entry])
    }
    return Array.from(byGroup.entries())
      .map(([group, entries]) => [group, entries.slice().sort((a, b) => a.label.localeCompare(b.label))] as const)
      .sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtered, groupByCategory])

  const isFiltered =
    category === 'mapObject' &&
    (Object.values(filter.onlyGroups).some(Boolean) ||
      !Object.values(filter.categories).every(Boolean))

  const filterBadge =
    category === 'mapObject' && catalog
      ? `${filteredByMapFilter.length}/${allEntries.length}`
      : undefined

  // Portrait of the selected hero, shown only when there is one to show.
  //
  // It is deliberately a preview, not a button: an image beside a text field reads as
  // status, so making it the way into the browser was the same mistake as the 12px icon
  // before it — an affordance with no name. The browser is opened by the labelled
  // "Browse" button after the input. Rendering nothing when there is no portrait also
  // keeps the input full width, which matters in the dense parameter grid.
  const heroPortrait = category === 'hero' && portraitSrc && (
    <PortraitThumb
      iconId={portraitIcon}
      name={value}
      size={26}
      previewSize={224}
      resolve={heroPortraitPath}
      className="flex h-7 w-7 items-center justify-center rounded border border-border bg-card"
    />
  )

  return (
    <>
      <div className="flex items-center gap-1.5">
        {heroPortrait}
        {/* The grid browser is a dialog in the middle of the window, never a list hanging off the field (it ran off the screen from the lower rows). */}
        <Popover open={open && !grid} onOpenChange={setOpen}>
          <div className="relative flex-1 min-w-0">
            <PopoverAnchor asChild>
              <Input
                ref={inputRef}
                value={grid ? (allEntries.find((e) => e.id === value)?.label ?? value) : value}
                // In the grid mode the field only shows the choice (by its display name, the id when the entry is unknown); picking and searching happen in the dialog.
                readOnly={grid}
                onClick={grid ? () => setOpen(true) : undefined}
                onKeyDown={grid ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true) } } : undefined}
                onChange={(e) => {
                  onChange(e.target.value)
                  setOpen(true)
                }}
                onFocus={grid ? undefined : () => setOpen(true)}
                placeholder={placeholder}
                className={`h-7 text-xs ${grid ? 'cursor-pointer' : ''} ${
                  category === 'mapObject' ? (value ? 'pr-20' : 'pr-14') : value ? 'pr-14' : 'pr-7'
                }`}
              />
            </PopoverAnchor>

            {value && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onChange('')
                }}
                className={`absolute ${category === 'mapObject' ? 'right-12' : 'right-7'} top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground`}
                title={t('shared.clear')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Map object filter button */}
            {category === 'mapObject' && (
              <button
                type="button"
                className={`absolute right-7 top-1/2 -translate-y-1/2 h-5 flex items-center gap-0.5 px-1 rounded text-[10px] font-medium transition-colors ${
                  isFiltered
                    ? 'text-primary hover:text-primary/80'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title={filterBadge ? t('common.entityCombobox.filterMapObjectsActive', { filter: filterBadge }) : t('common.entityCombobox.filterMapObjects')}
                onClick={(e) => { e.stopPropagation(); setFilterOpen(true) }}
              >
                <SlidersHorizontal className="h-3 w-3" />
                {filterBadge && <span>{filterBadge}</span>}
              </button>
            )}

            <ChevronsUpDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none opacity-60" />
          </div>

          {/* A named button outside the input, because two rounds of subtler
              affordances (a 12px glyph, then the portrait itself) both went unnoticed,
              and the row inside the dropdown only helps once the dropdown is open. */}
          {category === 'hero' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 shrink-0 gap-1 px-2 text-xs"
              onClick={() => setPickerOpen(true)}
              title={t('common.entityCombobox.browseHeroesGroupedByFaction')}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {t('common.entityCombobox.browse')}
            </Button>
          )}

          <PopoverContent
            className="p-0"
            style={{ width: 'var(--radix-popover-anchor-width)' }}
            onOpenAutoFocus={(e) => e.preventDefault()}
            // Radix's own outside-interaction detection is what actually
            // closes this now — a click on the input itself needs to stay
            // excluded (without it, focusing/re-clicking the input while
            // open registers as "outside" and immediately re-closes the
            // popover Radix just opened, since the anchor is a sibling of
            // PopoverContent, not inside it). Everything else — a genuine
            // outside click, Escape, tabbing away — closes normally.
            // Previously this blanket-prevented ALL outside interaction and
            // relied on the input's onBlur (with a setTimeout) as the only
            // close path instead; that also fired on any focus loss,
            // including dragging the list's own scrollbar or, in some
            // browsers, mouse-wheel scrolling over it, closing the dropdown
            // mid-scroll — the only way left to browse it was to type a
            // search term. Scrolling never reaches this handler at all
            // (it's an interaction inside PopoverContent), so it can no
            // longer close the popover either way.
            onInteractOutside={(e) => {
              if (e.target === inputRef.current) e.preventDefault()
            }}
          >
            <Command shouldFilter={false}>
              <CommandList>
                {/* Named entry point for the picker, pinned above the results.
                    Clicking a hero field already opens this list, so putting the
                    browser here costs no screen space and needs no tooltip — the
                    previous icon-only affordances were simply never found. Outside
                    the filtered group, so typing cannot hide it. */}
                {category === 'hero' && (
                  <CommandGroup className="border-b border-border">
                    <CommandItem
                      value="__browse_heroes__"
                      onSelect={() => {
                        setOpen(false)
                        setPickerOpen(true)
                      }}
                      className="flex items-center gap-1.5 text-xs py-1.5 font-medium"
                    >
                      <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      {t('common.entityCombobox.browseHeroesByFaction')}
                    </CommandItem>
                  </CommandGroup>
                )}

                {category === 'squadTemplate' && (
                  <CommandGroup className="border-b border-border">
                    <CommandItem
                      value="__browse_squads__"
                      onSelect={() => {
                        setOpen(false)
                        setPickerOpen(true)
                      }}
                      className="flex items-center gap-1.5 text-xs py-1.5 font-medium"
                    >
                      <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      {t('common.entityCombobox.browseSquads')}
                    </CommandItem>
                  </CommandGroup>
                )}

                <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
                  {filtered.length === 0 && allEntries.length > 0
                    ? t(`common.entityCombobox.noMatching.${category}`)
                    : t(`common.entityCombobox.noneLoaded.${category}`)}
                </CommandEmpty>
                {groupedEntries ? (
                  groupedEntries.map(([group, entries]) => (
                    <CommandGroup key={group} heading={group}>
                      {entries.map((entry) => renderEntityItem(entry, onChange, setOpen))}
                    </CommandGroup>
                  ))
                ) : (
                  <CommandGroup>
                    {filtered.map((entry) => renderEntityItem(entry, onChange, setOpen))}
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {grid && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="max-h-[calc(100vh-24px)] w-[min(660px,calc(100vw-24px))] max-w-none overflow-y-auto p-3">
              <DialogTitle className="sr-only">{placeholder ?? category}</DialogTitle>
              <GridPicker
                entries={restricted}
                value={value}
                onPick={onChange}
                close={() => setOpen(false)}
                hideClose
              />
            </DialogContent>
          </Dialog>
        )}
      </div>

      {/* Hero picker. Hero mode (the default) lists only primary hero tiles, so heroId is
          always set; the fallback keeps this honest rather than writing `undefined`. */}
      {category === 'hero' && (
        <HeroPickerDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          value={value}
          onSelect={(entry) => onChange(entry.heroId ?? entry.sublabel)}
        />
      )}

      {category === 'squadTemplate' && (
        <SquadPickerDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          value={value}
          onSelect={onChange}
          extraEntries={extraEntries}
        />
      )}

      {/* Map object filter dialog */}
      {category === 'mapObject' && (
        <MapObjectFilter
          open={filterOpen}
          onOpenChange={setFilterOpen}
          filter={filter}
          onApply={setFilter}
          totalCount={allEntries.length}
          filteredCount={filteredByMapFilter.length}
        />
      )}
    </>
  )
}
