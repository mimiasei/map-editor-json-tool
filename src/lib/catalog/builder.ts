// ─── Game Data Catalog builder ────────────────────────────────────────────────
// Extracts all relevant game entities from a loaded Core.zip (JSZip instance).
// All names resolved in English only.

import JSZip from 'jszip'
import { readZipEntry } from './zip-loader'
import type {
  GameCatalog,
  CatalogHero,
  CatalogCreature,
  CreatureStats,
  CatalogArtifact,
  CatalogSpell,
  CatalogSkill,
  CatalogBuff,
  CatalogMapObject,
  CatalogFaction,
  CatalogSpecialization,
  CatalogSquadTemplate,
  CatalogObjectLogic,
  CatalogDialog,
  CatalogDialogSlide,
  CatalogZoneTemplate,
  CatalogCityBuilding,
  CatalogContentList,
  CatalogContentListEntry,
  CatalogContentPool,
  CatalogEnvironmentBiome,
  CatalogGeneratorConfig,
  CatalogRmgZoneLayout,
} from './types'
import { CATALOG_SCHEMA_VERSION } from './types'
import { fillArtifactDescription, fillBonusText, fillDescriptionPlaceholders, objectValue } from './description-values'

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns data.array from a zip entry JSON, or [] on missing/malformed entry. */
async function readJsonArray(zip: JSZip, path: string): Promise<Record<string, unknown>[]> {
  try {
    const text = await readZipEntry(zip, path)
    const parsed = JSON.parse(text) as { array?: unknown[] }
    if (Array.isArray(parsed?.array)) return parsed.array as Record<string, unknown>[]
  } catch {
    // missing entry or parse error — caller handles gracefully
  }
  return []
}

/** Reads all JSON entries matching a glob-like prefix inside the zip. */
function zipFilesUnder(zip: JSZip, prefix: string): string[] {
  return Object.keys(zip.files).filter(
    (name) => name.startsWith(prefix) && name.endsWith('.json') && !zip.files[name].dir,
  )
}

/** Reads one zip entry as arbitrary parsed JSON, or undefined on missing/
 *  malformed entry — for Core/generator/ files, which (unlike most DB/ files)
 *  are a mix of bare top-level arrays and plain objects, never `{"array":[]}`. */
async function readJsonFile<T>(zip: JSZip, path: string): Promise<T | undefined> {
  try {
    const text = await readZipEntry(zip, path)
    return JSON.parse(text) as T
  } catch {
    return undefined
  }
}

/** Returns a zip entry's bare top-level JSON array, or [] on missing/
 *  malformed/non-array entry. */
async function readBareJsonArray(zip: JSZip, path: string): Promise<Record<string, unknown>[]> {
  const parsed = await readJsonFile<unknown>(zip, path)
  return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : []
}

// ─── Localization loader ──────────────────────────────────────────────────────

/**
 * Merges all `Lang/<language>/texts/*.json` files into a single Map<sid, text>.
 * Keys are lower-cased for case-insensitive lookup.
 * This is used by all collectors for name resolution.
 * A language other than English is laid over `into` (the English map), so a token the language lacks keeps its English text.
 */
async function loadLocalization(zip: JSZip, language = 'english', into = new Map<string, string>()): Promise<Map<string, string>> {
  const loc = into
  const langFiles = zipFilesUnder(zip, `Lang/${language}/texts/`)
  for (const path of langFiles) {
    try {
      const text = await readZipEntry(zip, path)
      const obj = JSON.parse(text) as Record<string, unknown>
      // Format 1: { tokens: [{ sid, text }, ...] }
      if (Array.isArray(obj.tokens)) {
        for (const token of obj.tokens as Record<string, unknown>[]) {
          const sid = typeof token.sid === 'string' ? token.sid : undefined
          const val = typeof token.text === 'string' ? token.text : undefined
          if (sid && val) loc.set(sid.toLowerCase(), val)
        }
      } else {
        // Format 2: flat { key: "value", ... }
        for (const [key, val] of Object.entries(obj)) {
          if (typeof val === 'string') {
            loc.set(key.toLowerCase(), val)
          }
        }
      }
    } catch {
      // skip malformed file
    }
  }
  return loc
}

function loc(map: Map<string, string>, sid: string | undefined): string | undefined {
  if (!sid) return undefined
  return map.get(sid.toLowerCase())
}

function str(val: unknown): string {
  return typeof val === 'string' ? val : ''
}

function num(val: unknown): number {
  return typeof val === 'number' ? val : 0
}

// ─── Collectors ───────────────────────────────────────────────────────────────

async function collectHeroes(zip: JSZip, locMap: Map<string, string>): Promise<CatalogHero[]> {
  const paths = zipFilesUnder(zip, 'DB/heroes/')
  const heroes: CatalogHero[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      const nameSid = str(entry.name || entry.id)
      const name = loc(locMap, nameSid) ?? loc(locMap, id) ?? nameSid
      heroes.push({
        id,
        name,
        fraction: str(entry.fraction || entry.fractionId || ''),
        icon: str(entry.icon || entry.id),
        classType: str(entry.classType || entry.class || '') || undefined,
        raw: entry,
      })
    }
  }
  return heroes.sort((a, b) => a.name.localeCompare(b.name))
}

async function collectCreatures(zip: JSZip, locMap: Map<string, string>): Promise<CatalogCreature[]> {
  const paths = zipFilesUnder(zip, 'DB/units/units_logics/')
  const creatures: CatalogCreature[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      // Name pattern: {id}_name in unitsAbility.json
      const name = loc(locMap, `${id}_name`) ?? loc(locMap, id) ?? id

      // ── Stats ──────────────────────────────────────────────────────────────
      const s: Record<string, unknown> = (entry.stats as Record<string, unknown>) ?? {}
      const stats: CreatureStats | undefined = (
        s.hp !== undefined || s.offence !== undefined
      ) ? {
        hp:               num(s.hp),
        offence:          num(s.offence),
        defence:          num(s.defence),
        damageMin:        num(s.damageMin),
        damageMax:        num(s.damageMax),
        initiative:       num(s.initiative),
        speed:            num(s.speed),
        luck:             s.luck   !== undefined ? num(s.luck)   : undefined,
        moral:            s.moral  !== undefined ? num(s.moral)  : undefined,
        actionPoints:     s.actionPoints        !== undefined ? num(s.actionPoints)        : undefined,
        numCounters:      s.numCounters         !== undefined ? num(s.numCounters)         : undefined,
        energyPerCast:    s.energyPerCast       !== undefined ? num(s.energyPerCast)       : undefined,
        energyPerRound:   s.energyPerRound      !== undefined ? num(s.energyPerRound)      : undefined,
        energyPerTakeDamage: s.energyPerTakeDamage !== undefined ? num(s.energyPerTakeDamage) : undefined,
      } : undefined

      // ── Cost ───────────────────────────────────────────────────────────────
      const unitCost = entry.unitCost as Record<string, unknown> | undefined
      const costArr = unitCost?.costResArray
      const cost: { resource: string; amount: number }[] | undefined =
        Array.isArray(costArr) && costArr.length > 0
          ? costArr.map((c: Record<string, unknown>) => ({ resource: str(c.name), amount: num(c.cost) }))
          : undefined

      creatures.push({
        id,
        name,
        fraction: str(entry.fraction || entry.fractionId || ''),
        tier: num(entry.tier || entry.level),
        icon: str(entry.icon || entry.id) || undefined,
        stats,
        cost,
        squadValue:  entry.squadValue  !== undefined ? num(entry.squadValue)  : undefined,
        nativeBiome: entry.nativeBiome !== undefined ? str(entry.nativeBiome) : undefined,
        baseSid:     entry.baseSid     !== undefined ? str(entry.baseSid)     : undefined,
        upgradeSid:  entry.upgradeSid  !== undefined ? str(entry.upgradeSid)  : undefined,
        aiType:      entry.ai          !== undefined ? str(entry.ai)          : undefined,
      })
    }
  }
  return creatures.sort((a, b) => a.name.localeCompare(b.name))
}

async function collectArtifacts(zip: JSZip, locMap: Map<string, string>): Promise<CatalogArtifact[]> {
  const paths = zipFilesUnder(zip, 'DB/items/items/')
  const artifacts: CatalogArtifact[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      const nameSid = str(entry.name || entry.id)
      const name = loc(locMap, nameSid) ?? loc(locMap, id) ?? nameSid
      const description = loc(locMap, str(entry.description)) ?? loc(locMap, `${id}_description`)
      artifacts.push({
        id,
        name,
        icon: str(entry.icon || entry.id),
        // Real field is "slot_" (trailing underscore) — was reading the
        // wrong key (issue #150 audit); fixed alongside adding `raw` below.
        slot: str(entry.slot_ || '') || undefined,
        rarity: str(entry.rarity || '') || undefined,
        description: description ? fillArtifactDescription(description, entry) : undefined,
        value: typeof entry.goodsValue === 'number' ? entry.goodsValue : undefined,
        raw: entry,
      })
    }
  }
  return artifacts.sort((a, b) => a.name.localeCompare(b.name))
}

async function collectSpells(zip: JSZip, locMap: Map<string, string>): Promise<CatalogSpell[]> {
  const paths = zipFilesUnder(zip, 'DB/magics/')
  const spells: CatalogSpell[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      const nameSid = str(entry.name || entry.id)
      const name = loc(locMap, nameSid) ?? loc(locMap, id) ?? nameSid
      // The text sids are a list (the plain text first, then the variants shown with upgrades); the plain one is the spell's description.
      const descSid = Array.isArray(entry.description) ? str(entry.description[0]) : str(entry.description)
      spells.push({
        id,
        name,
        icon: str(entry.icon || entry.id),
        // The real field is "school_" (trailing underscore, like "slot_"): day, night, space, primal or neutral.
        school: str(entry.school_ || '') || undefined,
        rank: typeof entry.rank === 'number' ? entry.rank : undefined,
        description: loc(locMap, descSid) ?? loc(locMap, `${id}_description`),
      })
    }
  }
  return spells.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The texture a skill's icon is stored under. Verified against Core.zip (Dec 2026): the base game's Logistics names a path
 * (heroes/heroes_skills_icons/logistic), not a texture, so it missed; the first level's icon (skill_logistic, skill_luck, ...)
 * is a real texture for every skill.
 */
function skillIcon(entry: Record<string, unknown>, id: string): string | undefined {
  const levels = entry.parametersPerLevel
  const first = Array.isArray(levels) ? str((levels[0] as Record<string, unknown> | undefined)?.icon) : ''
  const own = str(entry.icon)
  return first || own.split('/').pop() || id || undefined
}

async function collectSkills(zip: JSZip, locMap: Map<string, string>): Promise<CatalogSkill[]> {
  const paths = zipFilesUnder(zip, 'DB/heroes_skills/skills/')
  const skills: CatalogSkill[] = []
  const seen = new Set<string>()
  const subSkillEntries = new Map<string, Record<string, unknown>>()
  for (const path of zipFilesUnder(zip, 'DB/heroes_skills/sub_skills/')) {
    for (const sub of await readJsonArray(zip, path)) {
      const subId = str(sub.id)
      if (subId) subSkillEntries.set(subId, sub)
    }
  }
  const asList = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? (v as Record<string, unknown>[]) : [])

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      // skills_arena.json holds an arena_ copy of each base skill (same name and icon) that only the Arena mode rolls (its
      // arenaGame_* tables); on a normal map they would only show up as duplicates.
      if (!id || id.startsWith('arena_') || seen.has(id)) continue
      seen.add(id)
      const nameSid = str(entry.name || entry.id)
      const name = loc(locMap, nameSid) ?? loc(locMap, id) ?? nameSid
      const levelEntries = asList(entry.parametersPerLevel)
      const levelBonuses = levelEntries.map((l) => asList(l.bonuses))
      const levelText = (level: Record<string, unknown>) => loc(locMap, str(level.desc || entry.desc)) ?? loc(locMap, str(entry.desc))
      const generic = levelText(levelEntries[0] ?? {})
      const levels = levelEntries.flatMap((level, i) => {
        const text = levelText(level)
        const levelName = loc(locMap, str(level.name))
        return text ? [{ name: levelName ?? `${name} ${i + 1}`, description: fillBonusText(text, [levelBonuses[i]]) }] : []
      })
      const subSkills = levelEntries.flatMap((level, i) =>
        (Array.isArray(level.subSkills) ? (level.subSkills as string[]) : []).flatMap((subId) => {
          const sub = subSkillEntries.get(subId)
          if (!sub) return []
          const subName = loc(locMap, str(sub.name)) ?? loc(locMap, `${subId}_name`)
          const subText = loc(locMap, str(sub.desc)) ?? loc(locMap, `${subId}_desc`)
          if (!subName || !subText) return []
          return [{ id: subId, name: subName, description: fillBonusText(subText, [asList(sub.bonuses)]), level: i + 1 }]
        }),
      )
      skills.push({
        id,
        name,
        icon: skillIcon(entry, id),
        description: generic ? fillBonusText(generic, levelBonuses, true) : undefined,
        levels: levels.length > 0 ? levels : undefined,
        subSkills: subSkills.length > 0 ? subSkills : undefined,
        raw: entry,
      })
    }
  }
  return skills.sort((a, b) => a.name.localeCompare(b.name))
}

async function collectBuffs(zip: JSZip, locMap: Map<string, string>): Promise<CatalogBuff[]> {
  const paths = zipFilesUnder(zip, 'DB/buffs/')
  const buffs: CatalogBuff[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      const nameSid = str(entry.name_ || entry.name || entry.id)
      const name = loc(locMap, nameSid) ?? loc(locMap, id) ?? nameSid
      buffs.push({
        id,
        name,
        icon: str(entry.icon || entry.id) || undefined,
        raw: entry,
      })
    }
  }
  return buffs.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Hero specializations (issue #141) — one file per faction under
 * DB/heroes_specializations/, plus campaign/tutorial/test variants; all read
 * uniformly here rather than filtering by filename (fragile), since a
 * specialization that doesn't resolve to a known hero just falls back to
 * showing its raw sid at the UI layer instead of being hidden.
 */
// The texts of the hero editor's Game view: class names and descriptions, artifact slots and sort labels, mana and movement.
const HERO_WINDOW_TEXT =
  /^((might|magic)(_[a-z]+_name|_desc|_name)|artifactslot_[a-z]+|hero_window_ui_artifactslot_sort_\d|hero_window_mass_select|hero_ui_(mana|movement)(_description)?|base_class_tt_sub_class)$/

/** The numbers for a specialization description's {0}, {1}, ...: see CatalogSpecialization.values. */
function specDescriptionValues(bonuses: Record<string, unknown>[]): number[] {
  const seen = new Set<string>()
  const out: number[] = []
  const add = (type: string, tag: string, value: number) => {
    const key = `${type}|${tag}|${value}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(value)
  }
  for (const b of bonuses) {
    const type = str(b.type)
    const upgrade = b.upgrade as { increment?: unknown; levelStep?: unknown } | undefined
    if (upgrade) {
      add(type, 'inc', Math.abs(Number(upgrade.increment) || 0))
      add(type, 'step', Number(upgrade.levelStep) || 0)
      continue
    }
    const params = Array.isArray(b.parameters) ? (b.parameters as unknown[]) : []
    const v = Math.abs(Number(params[params.length - 1]))
    if (!Number.isFinite(v)) continue
    // A fraction is shown as a percentage in the texts ("{2}% HP" for 0.2).
    add(type, 'v', v > 0 && v < 1 ? Math.round(v * 100) : v)
  }
  return out
}

async function collectSpecializations(zip: JSZip, locMap: Map<string, string>): Promise<CatalogSpecialization[]> {
  const paths = zipFilesUnder(zip, 'DB/heroes_specializations/')
  const specializations: CatalogSpecialization[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      const bonuses = Array.isArray(entry.bonuses) ? (entry.bonuses as Record<string, unknown>[]) : []
      specializations.push({
        id,
        forHeroSid: id.replace(/_specialization$/, ''),
        name: loc(locMap, str(entry.name)),
        description: loc(locMap, str(entry.desc)),
        values: specDescriptionValues(bonuses),
      })
    }
  }
  return specializations.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * Squad templates (issue #143) — Core/DB/squads/**\/*.json, ~4200 files
 * across every faction plus neutral, campaign, and custom_maps variants.
 * This is what objectsProperties.propRandomSquads.sids on a city/portal
 * actually references for its garrison (confirmed against real shipped
 * maps, e.g. Thirst_for_Power.map's random-city references
 * "squad_m5_mega_guard_3") — NOT a raw creature sid. Read uniformly, same
 * "don't filter by filename" reasoning as collectSpecializations — a
 * template only meant for one campaign map is still a real, resolvable
 * pick, just one the searchable combobox will rank low unless typed for.
 */
/** Core/DB/map/trigger_zones/zones.json — a single file, 17 real fixed zone
 *  shapes (issue #193 Phase 3's Zones tool). No localization entry exists
 *  for these ids (confirmed: they're not `${id}_name`-style tokens like
 *  every other DB/map/objects/* category), so `id` is used verbatim as the
 *  display label, matching what every real sample map's markers[].sid
 *  already contains. */
async function collectZoneTemplates(zip: JSZip): Promise<CatalogZoneTemplate[]> {
  const entries = await readJsonArray(zip, 'DB/map/trigger_zones/zones.json')
  const templates: CatalogZoneTemplate[] = []
  for (const entry of entries) {
    const id = str(entry.id)
    if (!id) continue
    const nodes = Array.isArray(entry.nodes) ? entry.nodes.map((n) => num(n)) : undefined
    templates.push({ id, sizeX: num(entry.sizeX) || 1, sizeZ: num(entry.sizeZ) || 1, nodes })
  }
  return templates
}

async function collectSquadTemplates(zip: JSZip): Promise<CatalogSquadTemplate[]> {
  const paths = zipFilesUnder(zip, 'DB/squads/')
  const templates: CatalogSquadTemplate[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      const randomSquad = entry.randomSquad as Record<string, unknown> | undefined
      const units = Array.isArray(randomSquad?.units) ? randomSquad.units as Record<string, unknown>[] : []
      const unitSids = units.map((u) => str(u.s)).filter(Boolean)
      const dynamicSquad = entry.dynamicSquad as Record<string, unknown> | undefined
      templates.push({
        id,
        fraction: str(entry.fraction),
        tier: num(entry.tier),
        unitSids,
        rollChance: num(entry.rollChance),
        requiredValue: num(dynamicSquad?.requiredValue),
        maxValue: num(randomSquad?.maxValue),
        unitMaxValues: units.filter((u) => str(u.s)).map((u) => ({ sid: str(u.s), maxValue: num(u.v) })),
      })
    }
  }
  return templates.sort((a, b) => a.id.localeCompare(b.id))
}

/**
 * Object behavior/logic definitions (Core/DB/objects_logic/**\/*.json), issue
 * #146 — read uniformly across every family subfolder (chests, event_banks,
 * res_mines, cities, ~26 others; field shapes vary wildly between them), same
 * "don't filter by folder name, read everything" reasoning as
 * collectSquadTemplates. `sourcePath` captures which subfolder a given
 * entry's own file lives directly in — confirmed required by live in-game
 * testing: shipping a cloned logic file back to any subfolder other than the
 * exact one its source lives in (even a plausible-looking shared "custom"
 * one) silently breaks the object. Every real file here sits exactly one
 * subfolder deep — nothing sits directly at DB/objects_logic/'s own top level.
 */
async function collectObjectLogics(zip: JSZip): Promise<CatalogObjectLogic[]> {
  const prefix = 'DB/objects_logic/'
  const paths = zipFilesUnder(zip, prefix)
  const logics: CatalogObjectLogic[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const rest = path.slice(prefix.length)
    const slash = rest.indexOf('/')
    if (slash === -1) continue
    const sourcePath = rest.slice(0, slash)

    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      logics.push({ id, sourcePath, raw: entry })
    }
  }
  return logics.sort((a, b) => a.id.localeCompare(b.id))
}

// All 9 DB/map/objects/*.json category files (issue #122) — every one carries
// the same `prefs[]` field the icon-derivation logic below reads, so none are
// skipped for icons the way they used to be.
const MAP_OBJECT_FILES: Array<{
  file: string
  category: CatalogMapObject['category']
  isInteractable: boolean
}> = [
  { file: 'DB/map/objects/1_environments.json',  category: 'environments',  isInteractable: false },
  { file: 'DB/map/objects/2_animals.json',       category: 'animals',       isInteractable: false },
  { file: 'DB/map/objects/3_resources.json',     category: 'resources',     isInteractable: false },
  { file: 'DB/map/objects/4_interactables.json', category: 'interactables', isInteractable: true },
  { file: 'DB/map/objects/5_fxs.json',           category: 'fxs',           isInteractable: false },
  { file: 'DB/map/objects/6_artifacts.json',     category: 'artifacts',     isInteractable: true },
  { file: 'DB/map/objects/7_spawns.json',        category: 'spawns',        isInteractable: false },
  { file: 'DB/map/objects/8_test.json',          category: 'test',          isInteractable: false },
  { file: 'DB/map/objects/9_blocks.json',        category: 'blocks',        isInteractable: false },
]

// Categories whose entries carry their own per-entry isInteractable override
// (e.g. some artifact containers are interactable, some aren't) rather than
// a fixed default for the whole category.
const PER_ENTRY_INTERACTABLE_CATEGORIES = new Set<CatalogMapObject['category']>([
  'interactables', 'artifacts',
])

async function collectMapObjects(zip: JSZip, locMap: Map<string, string>): Promise<CatalogMapObject[]> {
  const mapObjects: CatalogMapObject[] = []
  const seen = new Set<string>()

  for (const { file, category, isInteractable: defaultInteractable } of MAP_OBJECT_FILES) {
    const entries = await readJsonArray(zip, file)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      // Most entries have no explicit `name` field at all — their in-game name
      // comes purely from the `{id}_name` convention (e.g. mine_gold ->
      // mine_gold_name). But ~105 custom_*/campaign_* entries in
      // 4_interactables.json alone DO set an explicit `name` sid that doesn't
      // follow that convention (e.g. custom_alvars_eye -> "alvars_eye_name") —
      // check that first, matching how collectHeroes/collectSpells/etc.
      // already do it. Previously only the `{id}_name` convention was checked,
      // so every one of those ~105 objects displayed its raw id everywhere
      // this app lists map objects instead of its real name (issue #146).
      const nameSid = str(entry.name) || `${id}_name`
      const name = loc(locMap, nameSid) ?? loc(locMap, id) ?? id
      // No `entry.description` field exists the way `entry.name` sometimes
      // does — every real entry with a description uses the plain
      // `${id}_description` convention (confirmed: mine_crystals ->
      // mine_crystals_description), so no fallback chain needed here.
      // 84 of the 128 objects that fail that convention (the custom_* and campaign variants) name their text in `entry.description`, and a
      // further 12 share the text of the object they copy (custom_x -> x). ~32 internal blocks, cities and test objects have no text at all.
      const baseId = id.replace(/^custom_/, '').replace(/_campaign$/, '')
      const description = loc(locMap, str(entry.description)) ?? loc(locMap, `${id}_description`) ?? loc(locMap, `${baseId}_description`)
      const lore = loc(locMap, str(entry.narrativeDescription)) ?? loc(locMap, `${id}_narrativeDescription`) ?? loc(locMap, `${baseId}_narrativeDescription`)
      const entryInteractable = PER_ENTRY_INTERACTABLE_CATEGORIES.has(category)
        ? entry.isInteractable !== false
        : defaultInteractable
      // Derive the icon from the first prefab path stem (e.g.
      // "interactive/mine_gold" → "mine_gold") when no explicit icon field is
      // set. This matches the Texture2D m_Name in the Unity assets, same as
      // ignis-sec's approach — every category file carries this same
      // `prefs[]` shape, so this applies uniformly now rather than being
      // limited to interactables/resources.
      let icon: string | undefined = str(entry.icon || '') || undefined
      if (!icon) {
        const prefs = Array.isArray(entry.prefs) ? entry.prefs : []
        const firstPref = typeof prefs[0] === 'string' ? prefs[0] : ''
        icon = firstPref ? firstPref.split('/').pop() : undefined
      }

      mapObjects.push({
        id,
        name,
        tag: str(entry.tag || entry.objectType || '') || undefined,
        category,
        isInteractable: Boolean(entryInteractable),
        icon,
        sizeX: typeof entry.sizeX === 'number' ? entry.sizeX : undefined,
        sizeZ: typeof entry.sizeZ === 'number' ? entry.sizeZ : undefined,
        nodes: Array.isArray(entry.nodes) ? (entry.nodes as number[]) : undefined,
        pivotX: typeof entry.pivotX === 'number' ? entry.pivotX : undefined,
        pivotZ: typeof entry.pivotZ === 'number' ? entry.pivotZ : undefined,
        biome: str(entry.biome || '') || undefined,
        description,
        lore,
        randomRotation: typeof entry.randomRotation === 'boolean' ? entry.randomRotation : undefined,
        raw: entry,
      })
    }
  }
  return mapObjects.sort((a, b) => a.name.localeCompare(b.name))
}

async function collectFactions(zip: JSZip, locMap: Map<string, string>): Promise<CatalogFaction[]> {
  const paths = zipFilesUnder(zip, 'DB/fractions/')
  const factions: CatalogFaction[] = []
  const seen = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)
      // Faction name field is already a localized string per the plan
      const name = str(entry.name || id)
      factions.push({
        id,
        name: loc(locMap, name) ?? name,
        icon: str(entry.icon || '') || undefined,
        biome: str(entry.biome || '') || undefined,
      })
    }
  }
  return factions.sort((a, b) => a.name.localeCompare(b.name))
}

// A faction dwelling's sid uses "necropolis" (barracks_necropolis_1..7)
// while the faction's own id is "undead" (Core/DB/fractions/2_undead.json,
// undead_city) — the only sid/id mismatch found across all 6 factions.
const FACTION_SID_ALIASES: Record<string, string> = { necropolis: 'undead' }

/**
 * Interactable map objects (dwellings, city halls, mines, shrines, ...)
 * carry no `biome` field of their own in the game's data — unlike
 * decorations/animals, which do. But a faction's barracks/city-hall sid
 * always embeds that faction's id as an underscore-delimited token (e.g.
 * `barracks_unfrozen_3`, `human_city`), and each faction's own DB entry
 * declares its native `biome` directly (confirmed: human→Grass,
 * undead→Deathland, dungeon→Dirt, nature→Autumn, demon→Lava,
 * unfrozen→Snow) — so that's a cheap, first-party lookup, not a guess.
 * Deliberately narrow: only a sid token that's an actual faction id (or its
 * one known alias) matches, so the ~90% of interactables that are
 * genuinely terrain-agnostic by design (mines, markets, portals, neutral
 * dwellings, ...) are correctly left untagged rather than guessed at.
 */
function inferInteractableBiomes(mapObjects: CatalogMapObject[], factions: CatalogFaction[]): void {
  const biomeByFactionId = new Map(
    factions.filter((f): f is CatalogFaction & { biome: string } => !!f.biome).map((f) => [f.id, f.biome]),
  )
  for (const obj of mapObjects) {
    if (obj.category !== 'interactables' || obj.biome) continue
    for (const token of obj.id.split('_')) {
      const factionId = FACTION_SID_ALIASES[token] ?? token
      const biome = biomeByFactionId.get(factionId)
      if (biome) {
        obj.biome = biome
        break
      }
    }
  }
}

// Each Core/DB/objects_logic/cities/*_city.json entry groups its buildings
// into category arrays. Confirmed via a full survey of all 6 faction files:
// the generic categories (main/tavern/market/dwelling/magicGuild/bank/wall)
// recur identically (by sid) across every faction; artifactMarket is shared
// by 4/6; the rest are each faction's one unique extra building, with no
// shared category name worth modeling individually.
const CITY_BUILDING_CATEGORIES: Record<string, string> = {
  mains: 'main',
  taverns: 'tavern',
  markets: 'market',
  artifactMarkets: 'artifactMarket',
  hires: 'dwelling',
  magicGuilds: 'magicGuild',
  banks: 'bank',
  walls: 'wall',
  intelligences: 'intelligence',
  trainingRanges: 'trainingRange',
  graals: 'graal',
  heroBonusBanks: 'other',
  rebirthShrines: 'other',
  artifactChangers: 'other',
  myceliumRoots: 'other',
  manaFountains: 'other',
  unitsConverters: 'other',
  portalSummonings: 'other',
}

async function collectCityBuildings(zip: JSZip, locMap: Map<string, string>): Promise<CatalogCityBuilding[]> {
  const paths = zipFilesUnder(zip, 'DB/objects_logic/cities/')
  const buildings: CatalogCityBuilding[] = []

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const fraction = str(entry.fraction)
      if (!fraction) continue
      for (const [key, category] of Object.entries(CITY_BUILDING_CATEGORIES)) {
        const list = Array.isArray(entry[key]) ? (entry[key] as Record<string, unknown>[]) : []
        for (const b of list) {
          const sid = str(b.sid)
          if (!sid) continue
          const nameSids = Array.isArray(b.names) ? (b.names as unknown[]).map(str) : []
          const levelNames =
            nameSids.length > 0
              ? nameSids.map((nameSid, i) => loc(locMap, nameSid) ?? `${sid} ${i + 1}`)
              : [sid]
          buildings.push({ sid, fraction, category, levelNames })
        }
      }
    }
  }
  return buildings
}

/** Result of the single pass over DB/dialogs/dialogs/. */
interface DialogCollection {
  dialogs: CatalogDialog[]
  /** Distinct avatar icon paths used by shipped dialogs (~123). */
  avatarIcons: string[]
  /** Distinct speaker title SIDs with their resolved English names (~90). */
  speakerTitles: { sid: string; name: string }[]
}

async function collectDialogs(
  zip: JSZip,
  locMap: Map<string, string>,
): Promise<DialogCollection> {
  const paths = zipFilesUnder(zip, 'DB/dialogs/dialogs/')
  const dialogs: CatalogDialog[] = []
  const seen = new Set<string>()
  const avatarIcons = new Set<string>()
  const titleSids = new Set<string>()

  for (const path of paths) {
    const entries = await readJsonArray(zip, path)
    for (const entry of entries) {
      const id = str(entry.id)
      if (!id || seen.has(id)) continue
      seen.add(id)

      const slides: CatalogDialogSlide[] = []
      const rawSlides = Array.isArray(entry.slides) ? (entry.slides as Record<string, unknown>[]) : []

      for (const slide of rawSlides) {
        const slideId = str(slide.id || '')
        // Resolve speaker from title.sid
        const titleObj = slide.title as Record<string, unknown> | undefined
        const speakerSid = str(titleObj?.sid || '')
        if (speakerSid) titleSids.add(speakerSid)
        const speakerName = speakerSid ? (loc(locMap, speakerSid) ?? speakerSid) : undefined
        // `text` is a plain localization SID string in the game format
        const textSid = str(slide.text || '')
        const text = textSid ? (loc(locMap, textSid) ?? undefined) : undefined

        if (Array.isArray(slide.avatars)) {
          for (const av of slide.avatars as Record<string, unknown>[]) {
            const icon = str(av?.icon || '')
            if (icon) avatarIcons.add(icon)
            if (Array.isArray(av?.icons)) {
              for (const extra of av.icons as unknown[]) {
                const s = str(extra || '')
                if (s) avatarIcons.add(s)
              }
            }
          }
        }

        slides.push({ id: slideId, text, speakerName })
      }

      const firstText = slides.find((s) => s.text)?.text
      dialogs.push({
        id,
        slideCount: slides.length,
        firstText,
        slides,
      })
    }
  }

  const speakerTitles = Array.from(titleSids)
    .map((sid) => ({ sid, name: loc(locMap, sid) ?? sid }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return {
    dialogs: dialogs.sort((a, b) => a.id.localeCompare(b.id)),
    avatarIcons: Array.from(avatarIcons).sort(),
    speakerTitles,
  }
}

// ─── RMG Core/generator data (issue #240 Phase 0) ─────────────────────────────
// Generic/non-template subset only. Deliberately an explicit file allowlist,
// not a prefix/pattern exclusion — `content_pools/templates_square_pools.json`
// looks generic (no `template_` prefix) but is confirmed per-template data for
// the "Fair'n Square" map, and `generator_content_pools.json` looks generic by
// filename alone but is confirmed Jebus-Cross-specific. A pattern match would
// silently leak these in; an allowlist can't.

const RMG_CONTENT_LIST_FILES = [
  'generator/content_lists/basic_content_lists.json',
  'generator/content_lists/basic_content_lists_variants_table.json',
  'generator/content_lists/generator_content_lists.json',
  'generator/content_lists/test_content_lists.json',
]

const RMG_GENERIC_CONTENT_POOL_FILES = [
  'generator/content_pools/test_content_pool.json',
  'generator/content_pools/default_content_pools.json',
  'generator/content_pools/basic_pools_default.json',
  'generator/content_pools/basic_pools_resources.json',
]

/** The 24 `content_pools/random_pools/**` files: t0-t5 x guarded/unguarded x
 *  classic/normal. Every tier shares byte-identical group/content/ban data —
 *  only valueDistribution.weights changes — confirmed via
 *  plans/rmg-core-generator-data-research.md §2. */
function rmgRandomPoolFiles(): string[] {
  const files: string[] = []
  for (const classic of [false, true]) {
    for (const guarded of [true, false]) {
      for (let tier = 0; tier <= 5; tier++) {
        const base = `template_pools_random${guarded ? '' : '_unguarded'}_t${tier}.json`
        files.push(
          classic
            ? `generator/content_pools/random_pools/classic_version/classic_${base}`
            : `generator/content_pools/random_pools/${base}`,
        )
      }
    }
  }
  return files
}

function parseContentListEntry(entry: Record<string, unknown>): CatalogContentListEntry {
  return {
    sid: str(entry.sid),
    weight: num(entry.weight),
    biome: str(entry.biome || '') || undefined,
    variant: str(entry.variant || '') || undefined,
  }
}

async function collectRmgContentLists(zip: JSZip): Promise<CatalogContentList[]> {
  const lists: CatalogContentList[] = []
  const seen = new Set<string>()

  for (const path of RMG_CONTENT_LIST_FILES) {
    const entries = await readBareJsonArray(zip, path)
    for (const entry of entries) {
      const name = str(entry.name)
      if (!name || seen.has(name)) continue
      seen.add(name)
      const content = Array.isArray(entry.content)
        ? (entry.content as Record<string, unknown>[]).map(parseContentListEntry)
        : []
      lists.push({ name, content })
    }
  }
  return lists
}

function parseContentPoolEntry(entry: Record<string, unknown>): CatalogContentPool | undefined {
  const name = str(entry.name)
  if (!name) return undefined

  const vd = entry.valueDistribution as Record<string, unknown> | undefined
  const valueDistribution =
    vd && Array.isArray(vd.priceBounds) && Array.isArray(vd.weights)
      ? { priceBounds: vd.priceBounds as number[], weights: vd.weights as number[] }
      : undefined

  const groups = Array.isArray(entry.groups)
    ? (entry.groups as Record<string, unknown>[]).map((g) => ({
        weight: num(g.weight),
        includeLists: Array.isArray(g.includeLists) ? (g.includeLists as string[]) : undefined,
        content: Array.isArray(g.content)
          ? (g.content as Record<string, unknown>[]).map(parseContentListEntry)
          : undefined,
      }))
    : []

  const bans = Array.isArray(entry.bans)
    ? (entry.bans as Record<string, unknown>[]).map((b) => ({ sid: str(b.sid) }))
    : undefined

  return { name, valueDistribution, groups, bans }
}

/** Every list/pool file the generic collectors above skip: random_pools/** are already in the generic pools, the allowlisted files too. */
async function collectRmgTemplateContent(zip: JSZip): Promise<{ lists: CatalogContentList[]; pools: CatalogContentPool[] }> {
  const generic = new Set<string>([...RMG_CONTENT_LIST_FILES, ...RMG_GENERIC_CONTENT_POOL_FILES])
  const lists: CatalogContentList[] = []
  const pools: CatalogContentPool[] = []
  const seenLists = new Set<string>()
  const seenPools = new Set<string>()
  const isTemplateFile = (path: string): boolean => !generic.has(path) && !path.startsWith('generator/content_pools/random_pools/')
  for (const path of zipFilesUnder(zip, 'generator/content_lists/').filter(isTemplateFile)) {
    for (const entry of await readBareJsonArray(zip, path)) {
      const name = str(entry.name)
      if (!name || seenLists.has(name)) continue
      seenLists.add(name)
      lists.push({ name, content: Array.isArray(entry.content) ? (entry.content as Record<string, unknown>[]).map(parseContentListEntry) : [] })
    }
  }
  for (const path of zipFilesUnder(zip, 'generator/content_pools/').filter(isTemplateFile)) {
    for (const entry of await readBareJsonArray(zip, path)) {
      const pool = parseContentPoolEntry(entry)
      if (!pool || seenPools.has(pool.name)) continue
      seenPools.add(pool.name)
      pools.push(pool)
    }
  }
  return { lists, pools }
}

async function collectRmgContentPools(zip: JSZip): Promise<CatalogContentPool[]> {
  const pools: CatalogContentPool[] = []
  const seen = new Set<string>()
  const files = [...RMG_GENERIC_CONTENT_POOL_FILES, ...rmgRandomPoolFiles()]

  for (const path of files) {
    const entries = await readBareJsonArray(zip, path)
    for (const entry of entries) {
      const pool = parseContentPoolEntry(entry)
      if (!pool || seen.has(pool.name)) continue
      seen.add(pool.name)
      pools.push(pool)
    }
  }
  return pools
}

async function collectRmgEnvironmentAssets(zip: JSZip): Promise<CatalogEnvironmentBiome[]> {
  const parsed = await readJsonFile<{ biomes?: Record<string, unknown>[] }>(
    zip,
    'generator/generator_environment_assets.json',
  )
  const biomes = Array.isArray(parsed?.biomes) ? parsed.biomes : []
  return biomes.map((biome) => ({
    sid: str(biome.sid),
    tilesets: Array.isArray(biome.tilesets)
      ? (biome.tilesets as Record<string, unknown>[]).map((t) => ({
          sid: str(t.sid),
          weight: num(t.weight),
          skirtFill: num(t.skirtFill),
          tags: Array.isArray(t.tags) ? (t.tags as string[]) : [],
          obstacles: Array.isArray(t.obstacles) ? (t.obstacles as Record<string, unknown>[]) : [],
          skirt: Array.isArray(t.skirt) ? (t.skirt as Record<string, unknown>[]) : [],
        }))
      : [],
  }))
}

async function collectRmgGeneratorConfig(zip: JSZip): Promise<CatalogGeneratorConfig | undefined> {
  const parsed = await readJsonFile<Record<string, unknown>>(zip, 'generator/generator_config.json')
  if (!parsed) return undefined

  const metaObjects = Array.isArray(parsed.metaObjects)
    ? (parsed.metaObjects as Record<string, unknown>[]).map((m) => ({
        sid: str(m.sid),
        value: num(m.value),
        guardValue: typeof m.guardValue === 'number' ? m.guardValue : undefined,
        type: str(m.type),
        args: Array.isArray(m.args) ? (m.args as string[]) : undefined,
      }))
    : []

  const toMap = (arr: unknown): Record<string, string> => {
    const out: Record<string, string> = {}
    if (Array.isArray(arr)) {
      for (const e of arr as Record<string, unknown>[]) {
        const key = str(e.key)
        if (key) out[key] = str(e.val)
      }
    }
    return out
  }

  return {
    metaObjects,
    portals: Array.isArray(parsed.portals) ? (parsed.portals as string[]) : [],
    waterForBiome: toMap(parsed.waterForBiome),
    resourceByMine: toMap(parsed.resourceByMine),
  }
}

async function collectRmgStatSids(zip: JSZip): Promise<string[]> {
  const parsed = await readJsonFile<{ statSids?: string[] }>(zip, 'generator/generator_stats_config.json')
  return Array.isArray(parsed?.statSids) ? parsed.statSids : []
}

async function collectRmgZoneLayout(zip: JSZip): Promise<CatalogRmgZoneLayout | undefined> {
  const entries = await readBareJsonArray(zip, 'generator/zone_layouts/default_zone_layouts.json')
  const entry = entries[0]
  if (!entry) return undefined

  const ambient = entry.ambientPickupDistribution as Record<string, unknown> | undefined

  return {
    name: str(entry.name),
    obstaclesFill: num(entry.obstaclesFill),
    lakesFill: num(entry.lakesFill),
    minLakeArea: num(entry.minLakeArea),
    elevationClusterScale: num(entry.elevationClusterScale),
    elevationModes: Array.isArray(entry.elevationModes)
      ? (entry.elevationModes as Record<string, unknown>[]).map((m) => ({
          weight: num(m.weight),
          minElevatedFraction: num(m.minElevatedFraction),
          maxElevatedFraction: num(m.maxElevatedFraction),
        }))
      : [],
    roadClusterArea: num(entry.roadClusterArea),
    guardedEncounterDencity: num(entry.guardedEncounterDencity),
    guardedEncounterSizeDistribution: Array.isArray(entry.guardedEncounterSizeDistribution)
      ? (entry.guardedEncounterSizeDistribution as number[])
      : [],
    unguardedEncounterDencity: num(entry.unguardedEncounterDencity),
    unguardedEncounterSizeDistribution: Array.isArray(entry.unguardedEncounterSizeDistribution)
      ? (entry.unguardedEncounterSizeDistribution as number[])
      : [],
    ambientPickupDensity: num(entry.ambientPickupDensity),
    ambientPickupDistribution: {
      repulsion: num(ambient?.repulsion),
      noise: num(ambient?.noise),
      roadAttraction: num(ambient?.roadAttraction),
      obstacleAttraction: num(ambient?.obstacleAttraction),
      groupSizeWeights: Array.isArray(ambient?.groupSizeWeights) ? (ambient.groupSizeWeights as number[]) : [],
    },
  }
}

/**
 * sid -> real gold value, issue #240 Phase 0 — read from the top-level
 * `goodsValue` field found pervasively (578 occurrences, confirmed this
 * session) across Core/DB/objects_logic/**\/*.json and
 * Core/DB/items/items/*.json entries. Both prefixes use the standard
 * `{"array": [...]}` wrapper (readJsonArray), unlike the bare-array
 * Core/generator/ files above.
 */
async function collectGoodsValueBySid(zip: JSZip): Promise<Record<string, number>> {
  const result: Record<string, number> = {}
  for (const prefix of ['DB/objects_logic/', 'DB/items/items/']) {
    const paths = zipFilesUnder(zip, prefix)
    for (const path of paths) {
      const entries = await readJsonArray(zip, path)
      for (const entry of entries) {
        const id = str(entry.id)
        if (!id || typeof entry.goodsValue !== 'number') continue
        result[id] = entry.goodsValue
      }
    }
  }
  return result
}

// ─── Main build function ──────────────────────────────────────────────────────

export async function buildCatalog(
  zip: JSZip,
  sourceHint: string,
): Promise<GameCatalog> {
  const locMap = await loadLocalization(zip)

  const [
    heroes, creatures, artifacts, spells, skills, buffs, mapObjects, factions, specializations,
    squadTemplates, objectLogics, dialogData, zoneTemplates, cityBuildings,
    rmgContentLists, rmgContentPools, rmgEnvironmentAssets, rmgGeneratorConfig, rmgStatSids,
    rmgZoneLayout, goodsValueBySid, rmgTemplateContent,
  ] =
    await Promise.all([
      collectHeroes(zip, locMap),
      collectCreatures(zip, locMap),
      collectArtifacts(zip, locMap),
      collectSpells(zip, locMap),
      collectSkills(zip, locMap),
      collectBuffs(zip, locMap),
      collectMapObjects(zip, locMap),
      collectFactions(zip, locMap),
      collectSpecializations(zip, locMap),
      collectSquadTemplates(zip),
      collectObjectLogics(zip),
      collectDialogs(zip, locMap),
      collectZoneTemplates(zip),
      collectCityBuildings(zip, locMap),
      collectRmgContentLists(zip),
      collectRmgContentPools(zip),
      collectRmgEnvironmentAssets(zip),
      collectRmgGeneratorConfig(zip),
      collectRmgStatSids(zip),
      collectRmgZoneLayout(zip),
      collectGoodsValueBySid(zip),
      collectRmgTemplateContent(zip),
    ])

  inferInteractableBiomes(mapObjects, factions)

  // "Gives the first visiting hero {0} XP." -> the numbers from objects_logic (and hero buffs), as a range where variants differ.
  const heroBuffs = new Map<string, Record<string, unknown>>()
  for (const path of zipFilesUnder(zip, 'DB/heroes_buffs/')) {
    for (const entry of await readJsonArray(zip, path)) {
      const id = str(entry.id)
      if (id) heroBuffs.set(id, entry)
    }
  }
  const logicById = new Map(objectLogics.map((l) => [l.id, l.raw]))
  for (const obj of mapObjects) {
    if (obj.description) obj.description = fillDescriptionPlaceholders(obj.description, obj.id, logicById.get(obj.id), heroBuffs)
    const price = objectValue(logicById.get(obj.id))
    if (price) { obj.value = Math.round(price.value); obj.valueMin = price.min; obj.valueMax = price.max }
  }

  const rmgTemplateStrings: Record<string, string> = {}
  for (const [sid, text] of locMap) {
    if (sid.startsWith('templates_')) rmgTemplateStrings[sid] = text
  }

  const heroWindowTexts: Record<string, string> = {}
  for (const [sid, text] of locMap) {
    if (HERO_WINDOW_TEXT.test(sid)) heroWindowTexts[sid] = text
  }

  // What a clone of a hero, artifact, buff or object starts with: the original's name and description text.
  const coreTexts: Record<string, string> = {}
  const addCoreTexts = (raw: Record<string, unknown> | undefined, keys: string[]) => {
    for (const key of keys) {
      const sid = str(raw?.[key])
      const text = sid ? loc(locMap, sid) : undefined
      if (text) coreTexts[sid.toLowerCase()] = text
    }
  }
  for (const h of heroes) addCoreTexts(h.raw, ['name', 'description'])
  for (const a of artifacts) addCoreTexts(a.raw, ['name', 'description'])
  for (const b of buffs) addCoreTexts(b.raw, ['name_', 'description_'])
  for (const o of mapObjects) addCoreTexts(o.raw, ['name', 'description'])

  return {
    version: CATALOG_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    sourceHint,
    heroWindowTexts,
    coreTexts,
    heroes,
    creatures,
    artifacts,
    spells,
    skills,
    buffs,
    mapObjects,
    factions,
    specializations,
    squadTemplates,
    objectLogics,
    dialogs: dialogData.dialogs,
    dialogAvatarIcons: dialogData.avatarIcons,
    speakerTitles: dialogData.speakerTitles,
    zoneTemplates,
    cityBuildings,
    rmgTemplateStrings,
    rmgContentLists,
    rmgContentPools,
    rmgTemplateContentLists: rmgTemplateContent.lists,
    rmgTemplateContentPools: rmgTemplateContent.pools,
    rmgEnvironmentAssets,
    rmgGeneratorConfig,
    rmgStatSids,
    rmgZoneLayout,
    goodsValueBySid,
  }
}

// ─── Localized display names ──────────────────────────────────────────────────

/**
 * Names of heroes, creatures, artifacts and the like in `language`, for display only. The catalog itself stays English: its
 * `name` fields are written into the map's own text (speaker tokens, prefilled editors, generated stories), where English is
 * the base language. Returns only the entries whose text differs from the English one in `catalog`.
 */
export async function buildLocalNames(zip: JSZip, language: string, catalog: GameCatalog): Promise<GameCatalog['localNames']> {
  if (language === 'english') return undefined
  // A UI language the game has no texts for (Norwegian): nothing to localize, names stay English.
  if (zipFilesUnder(zip, `Lang/${language}/texts/`).length === 0) return undefined
  const english = await loadLocalization(zip)
  const locMap = await loadLocalization(zip, language, new Map(english))
  const [heroes, creatures, artifacts, spells, skills, buffs, mapObjects, factions] = await Promise.all([
    collectHeroes(zip, locMap),
    collectCreatures(zip, locMap),
    collectArtifacts(zip, locMap),
    collectSpells(zip, locMap),
    collectSkills(zip, locMap),
    collectBuffs(zip, locMap),
    collectMapObjects(zip, locMap),
    collectFactions(zip, locMap),
  ])
  const diff = (local: { id: string; name: string }[], english: { id: string; name: string }[]): Record<string, string> => {
    const englishById = new Map(english.map((e) => [e.id, e.name]))
    const out: Record<string, string> = {}
    for (const e of local) if (e.name && e.name !== englishById.get(e.id)) out[e.id] = e.name
    return out
  }
  return {
    heroes: diff(heroes, catalog.heroes),
    creatures: diff(creatures, catalog.creatures),
    artifacts: diff(artifacts, catalog.artifacts),
    spells: diff(spells, catalog.spells),
    skills: diff(skills, catalog.skills),
    buffs: diff(buffs, catalog.buffs),
    mapObjects: diff(mapObjects, catalog.mapObjects),
    factions: diff(factions, catalog.factions),
    // RMG template descriptions: keyed by localization sid, not by entity id. The template names are not localized in the game.
    templateStrings: Object.fromEntries([...locMap].filter(([sid, text]) => sid.startsWith('templates_') && english.get(sid) !== text)),
  }
}
