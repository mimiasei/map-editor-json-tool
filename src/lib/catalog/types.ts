// ─── Game Data Catalog — TypeScript interfaces ────────────────────────────────
// All catalog types include an `icon` SID for future thumbnail support (issue #62).
// The `thumbnailPath()` utility (thumbnails.ts) will resolve these to PNG paths
// once thumbnails are extracted — no UI changes needed at that point.

import type { RmgSchema } from '@/lib/rmg/rmg-schema'

export interface CatalogHero {
  id: string
  name: string       // resolved English name from heroInfo.json
  fraction: string   // e.g. "human", "undead"
  icon: string       // icon SID — used by thumbnailPath() in issue #62
  classType?: string
  /** The untouched hero definition JSON entry (Core/DB/heroes/**\/*.json),
   *  kept as a clone template for custom hero identities (issue #139) — a
   *  real map-authored hero, e.g. Core/DB/heroes/custom_maps/cm_fun_hero_1.json,
   *  is just this same shape with different name/description/motto sids.
   *  Only present when built from a real Core.zip — absent from the static
   *  fallback catalog (src/lib/catalog/static-catalog.ts). */
  raw?: Record<string, unknown>
}

export interface CreatureStats {
  hp: number
  offence: number
  defence: number
  damageMin: number
  damageMax: number
  initiative: number
  speed: number
  luck?: number
  moral?: number
  actionPoints?: number
  numCounters?: number
  energyPerCast?: number
  energyPerRound?: number
  energyPerTakeDamage?: number
}

export interface CatalogCreature {
  id: string
  name: string       // resolved via {id}_name in unitsAbility.json
  fraction: string
  tier: number
  icon?: string
  stats?: CreatureStats
  cost?: { resource: string; amount: number }[]
  squadValue?: number
  nativeBiome?: string
  baseSid?: string
  upgradeSid?: string
  aiType?: string
}

export interface CatalogArtifact {
  id: string
  name: string
  icon: string
  slot?: string
  rarity?: string
  description?: string
  /** DB/items goodsValue: the game's price for the artifact. */
  value?: number
  /** The untouched Core/DB/items/items/*.json array entry, kept as a clone
   *  template for custom artifact identities (issue #150) — same "raw here,
   *  resolved where shown" split as CatalogHero.raw/CatalogMapObject.raw.
   *  Only present when built from a real Core.zip — absent from the static
   *  fallback catalog. */
  raw?: Record<string, unknown>
}

export interface CatalogSpell {
  id: string
  name: string
  icon: string
  school?: string
  rank?: number
  description?: string
}

export interface CatalogSkill {
  id: string
  name: string
  icon?: string
  /** The skill's text with its amounts across the levels ("The hero gains 1 / 2 / 3 Luck."). */
  description?: string
  /** One entry per skill level (Basic, Advanced, Expert, ...) with that level's own name and amounts. */
  levels?: { name: string; description: string }[]
  /** The sub-skills a hero can pick when the skill reaches `level` (DB/heroes_skills/sub_skills). */
  subSkills?: { id: string; name: string; description: string; level: number }[]
  /** The untouched Core/DB/heroes_skills/skills entry (shown as the Game Database's raw data). */
  raw?: Record<string, unknown>
}

export interface CatalogBuff {
  id: string
  name: string
  icon?: string
  /** The untouched Core/DB/buffs/*.json array entry, kept as a clone
   *  template for custom buff identities (issue #165) — same "raw here,
   *  resolved where shown" split as CatalogArtifact.raw. Only present when
   *  built from a real Core.zip — absent from the static fallback catalog. */
  raw?: Record<string, unknown>
}

export interface CatalogMapObject {
  id: string
  name: string
  tag?: string
  category: 'interactables' | 'resources' | 'environments' | 'spawns'
    | 'animals' | 'fxs' | 'artifacts' | 'test' | 'blocks'
  isInteractable: boolean
  icon?: string
  /** Raw biome string from the object's own catalog entry (e.g. "Grass",
   *  "Desert", "Snow") — only `environments` (all 296) and most `animals`
   *  (27/33) entries carry this; every other category has none. Used by the
   *  Map Grid's object browser (issue #167) to filter decorations/units by
   *  terrain type. Confirmed distinct values: Grass, Desert, Deathland,
   *  Snow, Autumn, Lava, Dirt — the same 7 biomes tiles use
   *  (terrain-colors.ts's BIOME_NAMES), just "Desert" here vs. "Sand" there. */
  biome?: string
  /** Resolved via `${id}_description` in Core/Lang/english/texts/mapObjects.json
   *  (e.g. mine_crystals -> mine_crystals_description, "Produces {0} Crystals
   *  daily.") — only interactables/resources/spawns real entries carry one;
   *  pure decorations/fx/animals/blocks generally don't. Used by the Map
   *  Grid's object browser hover tooltip. */
  description?: string
  /** The object's flavour text (`narrativeDescription`), shown under the description in the Game Database. */
  lore?: string
  /** The game's price for the object (objects_logic variants' `value`, roll-weighted mean; else `goodsValue`). `valueMin`/`valueMax` are set when
   *  variants differ. Absent for objects with no logic entry or no price (decorations, mines, resource piles). */
  value?: number
  valueMin?: number
  valueMax?: number
  /** Footprint width/depth in tiles (Map Grid multi-tile rendering + blocked-
   *  tile overlay research) — promoted out of `raw` since most real objects
   *  are NOT 1×1 (confirmed: ~73% of 858 real templates are bigger). Default
   *  1×1 when absent, matching every real template that omits these. */
  sizeX?: number
  sizeZ?: number
  /** Per-cell footprint values, row-major, length `sizeX*sizeZ`: `1` = solid/
   *  blocked, `2` = walkable interaction cell, `0` = empty/unused. */
  nodes?: number[]
  /** Local `nodes[]` grid coordinate that aligns with wherever this object is
   *  actually placed on the map — default `0, 0` when absent, matching every
   *  real template that omits these (confirmed via `CustomObjectEditorDialog`'s
   *  already-tested `CORNER_1X1_PATTERNS`). */
  pivotX?: number
  pivotZ?: number
  /** The untouched Core/DB/map/objects/*.json entry, kept as a clone template
   *  for custom map object identities (issue #146) — same "raw here, resolved
   *  where shown" split as CatalogHero.raw. Only present when built from a
   *  real Core.zip — absent from the static fallback catalog. */
  raw?: Record<string, unknown>
  /** Whether this template supports rotation at all, and if so whether a
   *  freshly-placed instance should get a random initial facing rather than
   *  always defaulting to 0. Confirmed via a full survey of every
   *  Core/DB/map/objects/*.json entry: only `environments` (274/296, mostly
   *  natural scatter like trees/rocks — the 19 `false` exceptions are fixed-
   *  orientation set-pieces like bridges/campaign props) and `animals`
   *  (27/27) carry this field with any regularity; `interactables` has it on
   *  just 3 sids (beer_fountain/block/block_2, all `false`); every other
   *  category (resources, fxs, artifacts, spawns) never carries it at all.
   *  `undefined` here means the object structurally can't be rotated in-game
   *  — the Map Grid's rotate UI (chevrons + drag handle) is gated on this
   *  field being present, not on `true` specifically. */
  randomRotation?: boolean
}

export interface CatalogFaction {
  id: string
  name: string
  icon?: string
  /** Native terrain (e.g. "Grass", "Snow") from the faction's own DB entry.
   *  Used to backfill CatalogMapObject.biome for faction dwellings/city
   *  halls, which carry no biome field of their own. */
  biome?: string
}

/** A hero specialization (Core/DB/heroes_specializations/*.json), issue #141.
 *  No display name of its own worth resolving here — `name`/`desc` on the raw
 *  entry are just more loc sids for the specialization's own text, not a
 *  hero's identity. `forHeroSid` (the hero id embedded in this sid's own
 *  prefix, e.g. "human_hero_1_specialization" -> "human_hero_1") is what
 *  lets a consumer show "the actual hero display name" the sid was written
 *  for, by looking it up in `GameCatalog.heroes` — done at the UI layer
 *  rather than here, same "raw here, resolved where it's shown" split used
 *  elsewhere (e.g. src/lib/map-grid/reward-params.ts). */
export interface CatalogSpecialization {
  id: string
  forHeroSid: string
  /** English name and description from the hero's texts (the description still has its {n} placeholders and style tags). */
  name?: string
  description?: string
  /** The numbers for the description's {0}, {1}, ...: the distinct (bonus type, value) pairs in bonus order, an upgrade
   *  contributing its increment and its level step. Matches the one specialization checked against the game ("Salt of the
   *  Earth"); an assumption for the others. */
  values?: number[]
}

/** A pre-built squad template (Core/DB/squads/**\/*.json), issue #143 — what
 *  objectsProperties.propRandomSquads.sids on a city/portal actually
 *  references for its garrison, NOT a raw creature sid. Has no display name
 *  of its own; `unitSids` (from randomSquad.units[].s) lets a consumer
 *  compose one by resolving real unit names via GameCatalog.creatures at
 *  render time, same "raw here, resolved where shown" split as
 *  CatalogSpecialization/reward-params.ts. */
export interface CatalogSquadTemplate {
  id: string
  fraction: string
  tier: number
  unitSids: string[]
  /** Weight when the game picks among the templates that fit (the file's `rollChance`). */
  rollChance: number
  /** Smallest army value the template is used for (`dynamicSquad.requiredValue`) and the largest (`randomSquad.maxValue`). */
  requiredValue: number
  maxValue: number
  /** Per unit: the most army value that unit may take up (`randomSquad.units[].v`). */
  unitMaxValues: { sid: string; maxValue: number }[]
}

/** An object behavior/logic definition (Core/DB/objects_logic/**\/*.json),
 *  issue #146 — the matching half of a CatalogMapObject template, read from a
 *  wildly non-uniform set of ~29 family subfolders (chests, event_banks,
 *  res_mines, cities, etc. — field shapes barely overlap between them, e.g.
 *  chests has `variants`, res_mines has `guardUnits`/`resValue`). Kept as an
 *  opaque raw bag here, same as CatalogHero.raw/CatalogMapObject.raw — a
 *  custom object clone only repoints `id` and ships the rest verbatim.
 *  `sourcePath` is the family subfolder the source file itself lives in
 *  (e.g. "event_banks") — confirmed required for a clone to actually work
 *  in-game: shipping it to a different/shared subfolder breaks the object
 *  (see issue #146 plan). Not every map object has a matching logic entry
 *  (pure decorations/environment objects may not); consumers handle absence. */
export interface CatalogObjectLogic {
  id: string
  sourcePath: string
  raw: Record<string, unknown>
}

export interface CatalogDialogSlide {
  id: string
  text?: string        // resolved English text
  speakerName?: string // resolved from title.sid via dialogues.json
}

export interface CatalogDialog {
  id: string
  slideCount: number
  firstText?: string   // first slide text preview for search
  slides: CatalogDialogSlide[]
}

/** A speaker title SID with its resolved English display name. */
export interface CatalogSpeakerTitle {
  sid: string
  name: string
}

/** A real city building line (Core/DB/objects_logic/cities/*_city.json),
 *  issue #(subject-first building dropdown) — one entry per (fraction, sid)
 *  pair since the same sid (e.g. Build_Main) recurs across factions with its
 *  own flavor text per faction. `levelNames[0]` is the building's base name
 *  (e.g. "Griffin Rookery"); later entries are that same line's upgrades
 *  (e.g. "Griffin Rookery II") — confirmed via Core/Lang/english/texts/
 *  cities.json's `_name_level_N` convention. `levelNames.length` is the real
 *  number of levels this specific building supports (Main: 3, Magic Guild: 5,
 *  dwellings: 2, most others: 1) — do NOT assume a uniform 1-5 range. */
export interface CatalogCityBuilding {
  sid: string
  fraction: string
  /** 'main' | 'tavern' | 'market' | 'artifactMarket' | 'dwelling' | 'magicGuild'
   *  | 'bank' | 'wall' | 'intelligence' | 'trainingRange' | 'graal' | 'other'
   *  ('other' covers each faction's one unique extra building — Beelzebub's
   *  Hand, Mycelium Roots, etc. — which have no shared category across factions). */
  category: string
  levelNames: string[]
}

/** A trigger-zone (marker) shape template — Core/DB/map/trigger_zones/
 *  zones.json, id 17 fixed real shapes (issue #193 Phase 3's Zones tool).
 *  No name/description strings exist for these in Lang/ — the id itself
 *  ("Zone 3x3", "Zone 2x2 full", ...) is the only real label, confirmed
 *  against every real sample map's markers[].sid. */
export interface CatalogZoneTemplate {
  id: string
  sizeX: number
  sizeZ: number
  /** Row-major cells of the shape, 1 = part of the zone (a few shapes have holes). */
  nodes?: number[]
}

/** A content_list entry (Core/generator/content_lists/*.json) — issue #240
 *  Phase 0. A `biome`-tagged entry is an additional, biome-gated weight
 *  override alongside the sid's own flat entry (confirmed: the engine
 *  appears to prefer the biome-matching entry when the current zone's
 *  biome matches, otherwise falls back to the flat one — see
 *  plans/rmg-core-generator-data-research.md §1). `variant` picks a
 *  specific sub-skin of a multi-variant object (e.g. Pandora Box). */
export interface CatalogContentListEntry {
  sid: string
  weight: number
  biome?: string
  variant?: string
}

/** A named, weighted sid pick-table (Core/generator/content_lists/*.json) —
 *  the real RMG's "ingredients" layer, referenced by CatalogContentPool's
 *  `groups[].includeLists`. Generic/non-template files only — see
 *  CATALOG_SCHEMA_VERSION's v14 doc comment for the exact file list. */
export interface CatalogContentList {
  name: string
  content: CatalogContentListEntry[]
}

/** A named pool (Core/generator/content_pools/*.json + content_pools/
 *  random_pools/**) — issue #240 Phase 0, the real RMG's "recipe" layer:
 *  a real weighted gold-value price histogram (`valueDistribution`, not
 *  every pool has one — e.g. the zone-richness pools in
 *  basic_pools_resources.json don't) plus weighted references into
 *  CatalogContentList by name. `groups[].content` is an inline weight
 *  override/extension of specific sids within an `includeLists`-referenced
 *  list, not a replacement of the list itself. `bans` is a hard, pool-wide
 *  exclusion, separate from weight-zeroing. Generic/non-template pools
 *  only — see CATALOG_SCHEMA_VERSION's v14 doc comment. */
export interface CatalogContentPool {
  name: string
  valueDistribution?: { priceBounds: number[]; weights: number[] }
  groups: { weight: number; includeLists?: string[]; content?: CatalogContentListEntry[] }[]
  bans?: { sid: string }[]
}

/** One real per-biome decoration/obstacle tileset
 *  (generator_environment_assets.json's `biomes[].tilesets[]`) — issue #240
 *  Phase 0. `obstacles`/`skirt` kept as opaque raw bags (each entry is
 *  `{name, sids[], weight, rules[]}`) since the consuming scatter logic
 *  needs the whole shape, not a reshaped subset. `tags` includes
 *  `zone_border` (confirmed: e.g. `mountains_border` is always weight 0 but
 *  tagged zone_border — placed only at zone boundaries, never randomly
 *  rolled) and `filler`. */
export interface CatalogEnvironmentTileset {
  sid: string
  weight: number
  skirtFill: number
  tags: string[]
  obstacles: Record<string, unknown>[]
  skirt: Record<string, unknown>[]
}

export interface CatalogEnvironmentBiome {
  sid: string
  tilesets: CatalogEnvironmentTileset[]
}

/** One entry of generator_config.json's `metaObjects[]` — issue #240 Phase 0,
 *  real gold-value economy anchors: the 4 `random_item_*` tiers (value only)
 *  and the 7 `random_hire_N` tiers (value + a separate, strictly-increasing
 *  guardValue). TSE's own generator currently places only a flat, untiered
 *  `random-hire` placeholder with no tiering at all. */
export interface CatalogGeneratorMetaObject {
  sid: string
  value: number
  guardValue?: number
  type: string
  args?: string[]
}

/** generator_config.json's real global economy/config anchors — issue #240
 *  Phase 0. `waterForBiome`/`resourceByMine` are sid->sid maps; TSE already
 *  hardcodes the same resourceByMine facts elsewhere, this is the first-party
 *  source for them. */
export interface CatalogGeneratorConfig {
  metaObjects: CatalogGeneratorMetaObject[]
  portals: string[]
  waterForBiome: Record<string, string>
  resourceByMine: Record<string, string>
}

/** zone_layouts/default_zone_layouts.json's single generic parameter bundle
 *  — issue #240 Phase 0. `obstaclesFill`/`lakesFill`/`minLakeArea` are
 *  already parsed by rmg-template-import.ts; every other field here is not
 *  parsed anywhere yet (see plans/rmg-core-generator-data-research.md §3).
 *  `elevationModes` is a real bimodal "mostly flat" vs "mostly elevated"
 *  choice (weighted bands), not a continuous range. */
export interface CatalogRmgZoneLayout {
  name: string
  obstaclesFill: number
  lakesFill: number
  minLakeArea: number
  elevationClusterScale: number
  elevationModes: { weight: number; minElevatedFraction: number; maxElevatedFraction: number }[]
  roadClusterArea: number
  guardedEncounterDencity: number
  guardedEncounterSizeDistribution: number[]
  unguardedEncounterDencity: number
  unguardedEncounterSizeDistribution: number[]
  ambientPickupDensity: number
  ambientPickupDistribution: {
    repulsion: number
    noise: number
    roadAttraction: number
    obstacleAttraction: number
    groupSizeWeights: number[]
  }
}

/** Entity kinds whose display name can differ per UI language. */
export type LocalNameKind = 'heroes' | 'creatures' | 'artifacts' | 'spells' | 'skills' | 'buffs' | 'mapObjects' | 'factions' | 'templateStrings'

export interface GameCatalog {
  /** Schema version — bump on breaking changes */
  version: number
  generatedAt: string
  /** Human-readable hint about where Core.zip was found */
  sourceHint: string
  /** Display names in the UI language, by entity id — only entries that differ from the English `name`. Display only: `name`
   *  stays English everywhere text is written into the map (see `localName`). Absent when the UI language is English.
   *  Not part of the schema version: nothing persists a built catalog. */
  localNames?: Partial<Record<LocalNameKind, Record<string, string>>>
  heroes: CatalogHero[]
  creatures: CatalogCreature[]
  artifacts: CatalogArtifact[]
  spells: CatalogSpell[]
  skills: CatalogSkill[]
  buffs: CatalogBuff[]
  mapObjects: CatalogMapObject[]
  factions: CatalogFaction[]
  specializations: CatalogSpecialization[]
  /** Game texts the custom hero editor's Game view shows (class names and descriptions, artifact slot names, mana and
   *  movement tooltips), by lower-cased sid, English. */
  heroWindowTexts?: Record<string, string>
  /** English name and description texts of the heroes, artifacts, buffs and map objects, by lower-cased sid: what a clone starts with. */
  coreTexts?: Record<string, string>
  squadTemplates: CatalogSquadTemplate[]
  objectLogics: CatalogObjectLogic[]
  dialogs: CatalogDialog[]
  /** Avatar icon paths used by shipped dialogs — feeds the avatar strip combobox. */
  dialogAvatarIcons: string[]
  /** Known `dialogue_title_*` speaker SIDs with resolved English names. */
  speakerTitles: CatalogSpeakerTitle[]
  zoneTemplates: CatalogZoneTemplate[]
  /** Real per-faction city building lines (Core/DB/objects_logic/cities/), for
   *  a faction-aware "Building SID" dropdown on BuildingConstruct/BuildingOwn/
   *  UnlockBuildingCity/CreateBuildingCity instead of free-text. */
  cityBuildings: CatalogCityBuilding[]
  /** Every loaded localization entry whose sid starts with `templates_`
   *  (lowercased sid -> resolved English text) — resolves a bundled game
   *  RMG template's own `description` field, which is a sid, not literal
   *  text (see `CATALOG_SCHEMA_VERSION`'s v11 doc comment). */
  rmgTemplateStrings: Record<string, string>
  /** Real RMG content lists/pools (Core/generator/content_lists|content_pools/,
   *  generic/non-template subset only — excludes the ~48 content_pools/
   *  template_*_pools.json + templates_*_pools.json files, the 15
   *  content_lists/custom_content_lists_*.json files, and
   *  content_pools/generator_content_pools.json, which despite its generic
   *  filename is Jebus-Cross-specific), issue #240 Phase 0. Pool/list names
   *  are globally unique strings — resolved by name at the consuming layer,
   *  same "raw here, resolved where shown" split used elsewhere. */
  rmgContentLists: CatalogContentList[]
  rmgContentPools: CatalogContentPool[]
  /** The per-template pools and lists the generic arrays above leave out (template_pools_*, templates_*_pools, custom_content_lists_*,
   *  generator_content_pools). Names are unique per template; a game template zone references them by name (`guardedContentPool` etc.). */
  rmgTemplateContentLists?: CatalogContentList[]
  rmgTemplateContentPools?: CatalogContentPool[]
  /** generator_environment_assets.json's real per-biome decoration/obstacle
   *  weights, issue #240 Phase 0 — all 7 biomes. */
  rmgEnvironmentAssets: CatalogEnvironmentBiome[]
  /** generator_config.json's real global economy anchors, issue #240 Phase 0.
   *  undefined only if the file is missing/malformed in the source Core.zip. */
  rmgGeneratorConfig: CatalogGeneratorConfig | undefined
  /** generator_stats_config.json's `statSids[]` — a flat whitelist of every
   *  "contentful" placeable sid, issue #240 Phase 0. Likely the real game's
   *  own map-balance/stats-scoring input list. */
  rmgStatSids: string[]
  /** zone_layouts/default_zone_layouts.json's single entry, issue #240
   *  Phase 0. undefined only if the file is missing/malformed. */
  rmgZoneLayout: CatalogRmgZoneLayout | undefined
  /** The game's own RMG schema (map_schemas/Default.mrmg.json, next to
   *  Core.zip) — elevation layouts and difficulty values. Attached by the
   *  catalog store after building; consumers fall back to
   *  `BUILTIN_RMG_SCHEMA` when absent (rmg-schema.ts). */
  rmgSchema?: RmgSchema
  /** sid -> real gold value, read from the top-level `goodsValue` field
   *  found pervasively across Core/DB/objects_logic/**\/*.json and
   *  Core/DB/items/items/*.json entries — issue #240 Phase 0. This is the
   *  real backing data for rmgContentPools' valueDistribution price-bucket
   *  gating (confirmed this session: several of TSE's own
   *  INTERACTABLE_RARE_SIDS carry a goodsValue landing in the priciest
   *  bucket of the t5 pools). Only entries that actually carry the field
   *  are present — most objects_logic entries (event banks, etc.) don't. */
  goodsValueBySid: Record<string, number>
}

// v3: mapObjects now covers all 9 DB/map/objects/*.json category files
// (previously only 4), and derives icons for every category, not just
// interactables/resources (issue #122).
// v4: added specializations (issue #141) — nothing persists/caches a built
// catalog across sessions, so this bump is hygiene only, not a migration.
// v5: added squadTemplates (issue #143), same hygiene-only reasoning.
// v6: added objectLogics + CatalogMapObject.raw, and fixed collectMapObjects
// to read an entry's own explicit `name` field before falling back to the
// `${id}_name` convention (issue #146) — hygiene-only bump, same reasoning.
// v7: added CatalogArtifact.raw, kept as a clone template for custom
// artifact identities (issue #150) — same hygiene-only reasoning.
// v8: added CatalogFaction.biome, and backfilled CatalogMapObject.biome for
// faction dwellings/city halls (interactables never had a biome field of
// their own) via a sid-token → faction-id → fractions.json.biome lookup —
// same hygiene-only reasoning.
// v9: added CatalogMapObject.description, resolved from the already-loaded
// Lang/english/texts/mapObjects.json via the `${id}_description` convention
// — same hygiene-only reasoning.
// v10: added zoneTemplates, parsed from Core/DB/map/trigger_zones/zones.json
// (issue #193 Phase 3's Zones tool) — same hygiene-only reasoning.
// v11: added rmgTemplateStrings — every already-loaded localization entry
// whose sid starts with `templates_` (the real game's own RMG template
// name/description sids, e.g. `templates_description_pve_all_around`),
// needed to show a human-readable description for the bundled
// `resources/templates/*.rmg.json` game templates (issue #210, Stage 1's
// template picker) since a template's own `description` field is a sid,
// not literal text — confirmed via Core/Lang/english/texts/ui.json.
// v12: added CatalogMapObject.randomRotation — promoted out of raw so the
// Map Grid can gate rotation UI on it directly (only templates that carry
// this field at all support rotation in-game; interactables/artifacts/
// spawns/resources/fxs essentially never do — confirmed via a full survey
// of Core/DB/map/objects/*.json, see the field's own doc comment above).
// v13: added cityBuildings, parsed from Core/DB/objects_logic/cities/*.json
// (6 faction files) — feeds a faction-aware Building SID dropdown, with real
// per-building level counts, on the 4 building-related condition/action
// types — same hygiene-only reasoning.
// v14: added rmgContentLists/rmgContentPools/rmgEnvironmentAssets/
// rmgGeneratorConfig/rmgStatSids/rmgZoneLayout/goodsValueBySid — the real
// game's own Core/generator/ RMG data (issue #240 Phase 0), parsed for the
// first time this session. content_lists/content_pools are the generic/
// non-template subset only (see rmgContentPools' own doc comment for the
// exact exclusion list — this includes templates_square_pools.json, which
// despite not matching the `template_*` naming pattern the rest of the
// per-template files use, is confirmed per-template data for the "Fair'n
// Square" map). Nothing persists a built catalog across sessions, so this
// bump is hygiene-only, not a migration, same as v3-v13.
// v15: squad templates also carry rollChance, requiredValue, maxValue and per-unit max values (random-squad example preview).
// v16: rmgTemplateContentLists/rmgTemplateContentPools hold the per-template Core/generator pools and lists excluded from
// the generic arrays above (they would skew interactable-rarity stats), looked up by name by the template-driven RMG content pass.
// v17: CatalogMapObject.description has its {0}/{1} numbers filled in from objects_logic (ranges where variants differ).
// v18: artifact descriptions (numbers filled in) and `value` on artifacts and map objects.
// v19: specializations carry their name, description and description numbers; heroWindowTexts (Game view of the hero editor).
export const CATALOG_SCHEMA_VERSION = 25
// v23: map objects resolve their description from `entry.description` and the base object's text, and carry `lore`.
