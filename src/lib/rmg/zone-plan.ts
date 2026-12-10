// ─── Zone plan: a small, closed description of a map's zones and how they connect ──
// The AI (issue #332) never writes game template JSON. It returns this plan, picked from fixed lists; `zonePlanToGameTemplate`
// turns it into a game `.rmg.json` that the generator already reads (`gameTemplateJson`), copying every pool, layout and mandatory
// set from one bundled skeleton template so nothing is invented. Not played in the game.

import { BIOME_NAMES } from '@/lib/map-grid/terrain-colors'
import { cleanSettings, type PlanSettings } from './plan-settings'
import type { StoryDraft } from '@/lib/text-writer'

export const PLAN_BIOMES = Object.values(BIOME_NAMES) as string[]
/** The game's names for the factions and the ids the map files use. */
export const PLAN_FACTIONS = { Temple: 'human', Necropolis: 'undead', Dungeon: 'dungeon', Grove: 'nature', Hive: 'demon', Schism: 'unfrozen' } as const
export type PlanFaction = keyof typeof PLAN_FACTIONS
export const PLAN_ROLES = ['start', 'neutral', 'treasure', 'goal'] as const
export const PLAN_SIZES = ['small', 'medium', 'large'] as const
export const PLAN_LINKS = ['road', 'guarded', 'portal'] as const
export const PLAN_MAP_SIZES = { S: 96, M: 128, L: 160, XL: 192 } as const
/** How the map is won: take the goal zone's town, defeat the guards of the goal zone, defeat the enemy player's hero (the goal zone is then that player's start zone), or defeat every enemy (the game's Classic rule; no goal quest). */
export const PLAN_ITEM_KINDS = ['weapon', 'offhand', 'helmet', 'armor', 'cloak', 'boots', 'ring', 'belt'] as const
export const PLAN_ITEM_RARITIES = ['common', 'rare', 'epic', 'legendary'] as const
/** How full a zone is compared with others of its role (richness: guarded loot and sites) or how many free resource piles, chests and campfires it holds (resources); "normal" is left out of a plan. */
export const PLAN_AMOUNTS = ['few', 'normal', 'many'] as const
export type PlanAmount = (typeof PLAN_AMOUNTS)[number]
export const PLAN_GOALS = ['capture', 'defeat', 'hero', 'enemies'] as const
export type PlanGoalKind = (typeof PLAN_GOALS)[number]
export const MAX_PLAN_ZONES = 14
export const MAX_PLAN_PLAYERS = 8

export type PlanRole = (typeof PLAN_ROLES)[number]
export type PlanLink = (typeof PLAN_LINKS)[number]

export interface PlanZone {
  id: string
  name: string
  role: PlanRole
  biomes: string[]
  size: (typeof PLAN_SIZES)[number]
  /** 1 (quiet) to 5 (deadly): scales the guards inside the zone and on its links. */
  danger: number
  /** Start zones only: the name of that player's hero. */
  hero?: string
  /** Only for a plan made from a picture: the zone's centre on it, 0 to 1000 from the left and from the top. */
  at?: { x: number; y: number }
  /** Start zones only: the faction of the player's city and hero. */
  faction?: PlanFaction
  /** Not for start zones: more or less guarded loot and sites than the role's usual (absent = the usual). */
  richness?: Exclude<PlanAmount, 'normal'>
  /** Not for start zones: more or fewer free resource piles, chests and campfires (absent = the role's usual). */
  resources?: Exclude<PlanAmount, 'normal'>
}

export interface ZonePlan {
  title: string
  mapSize: keyof typeof PLAN_MAP_SIZES
  zones: PlanZone[]
  links: { a: string; b: string; kind: PlanLink }[]
  goal: { zone: string; kind: PlanGoalKind }
  /** The description's wishes for the generator (see plan-settings.ts). */
  settings?: PlanSettings
  /** Wishes about the map that no field could express, for the player to read. */
  ignored?: string[]
  /** Monsters that arrive on the map every week: tiers 1 (weakest) to 7, how many a week, and optionally one faction's. */
  weeklyMonsters?: { tierMin: number; tierMax: number; count: number; faction?: PlanFaction }
  /** A boss with no city of its own: it stands alone in its zone, which is walled in and entered by a one-way portal. A boss with a city is a start zone's hero instead. */
  boss?: { name: string; zone: string; at?: { x: number; y: number }; faction?: PlanFaction }
  /** Extra named heroes standing beside a start zone's city (a lackey); they belong to that zone's player. */
  heroes?: { name: string; zone: string }[]
  /** Custom items (artifacts) a named hero carries from the start; the app copies a real item of that kind under the new name. */
  items?: { hero: string; name: string; kind: (typeof PLAN_ITEM_KINDS)[number]; rarity?: (typeof PLAN_ITEM_RARITIES)[number]; description?: string }[]
  /** The quests the description asks for (acts, steps); each slot names the zone it lives in. */
  story?: StoryDraft
}

/** An id is only a label the links point at (a model writes "nord_øy"): any short text without control characters. */
const idOk = (id: string): boolean => id.length >= 1 && id.length <= 40 && ![...id].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)

/** A position on the picture, kept inside it. */
function pointOf(v: unknown): { at?: { x: number; y: number } } {
  const p = v as { x?: unknown; y?: unknown } | undefined
  if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return {}
  const clamp = (n: number) => Math.min(1000, Math.max(0, Math.round(n)))
  return { at: { x: clamp(p.x), y: clamp(p.y) } }
}

/** Names become zone names in the template and show in the UI: plain letters, digits, spaces and a few marks. */
export function cleanName(s: unknown, max: number): string {
  const text = typeof s === 'string' ? s : ''
  return text.replace(/[^\p{L}\p{N} '’\-.,]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** Returns the plan with names cleaned, or the first problem found. Everything the converter relies on is checked here. */
export function validateZonePlan(input: unknown): { plan: ZonePlan } | { error: string } {
  if (!input || typeof input !== 'object') return { error: 'the plan is not an object' }
  const p = input as Record<string, unknown>
  const mapSize = p.mapSize as keyof typeof PLAN_MAP_SIZES
  if (!(mapSize in PLAN_MAP_SIZES)) return { error: `mapSize must be one of ${Object.keys(PLAN_MAP_SIZES).join(', ')}` }
  if (!Array.isArray(p.zones) || p.zones.length < 2 || p.zones.length > MAX_PLAN_ZONES) return { error: `zones must hold 2 to ${MAX_PLAN_ZONES} entries` }
  const zones: PlanZone[] = []
  const ids = new Set<string>()
  for (const raw of p.zones as Record<string, unknown>[]) {
    if (!raw || typeof raw !== 'object') return { error: 'a zone is not an object' }
    const id = String(raw.id ?? '')
    if (!idOk(id)) return { error: `zone id "${id.slice(0, 30)}" must be 1 to 40 characters` }
    if (ids.has(id)) return { error: `zone id "${id}" is used twice` }
    ids.add(id)
    if (!(PLAN_ROLES as readonly string[]).includes(raw.role as string)) return { error: `zone "${id}": role must be one of ${PLAN_ROLES.join(', ')}` }
    if (!(PLAN_SIZES as readonly string[]).includes(raw.size as string)) return { error: `zone "${id}": size must be one of ${PLAN_SIZES.join(', ')}` }
    const danger = Number(raw.danger)
    if (!Number.isInteger(danger) || danger < 1 || danger > 5) return { error: `zone "${id}": danger must be a whole number from 1 to 5` }
    const biomes = Array.isArray(raw.biomes) ? raw.biomes : []
    if (biomes.length < 1 || biomes.length > 3 || !biomes.every((b) => typeof b === 'string' && PLAN_BIOMES.includes(b))) return { error: `zone "${id}": biomes must hold 1 to 3 of ${PLAN_BIOMES.join(', ')}` }
    zones.push({ id, name: cleanName(raw.name, 30) || id, role: raw.role as PlanRole, biomes: [...new Set(biomes as string[])], size: raw.size as PlanZone['size'], danger, ...(raw.role === 'start' && cleanName(raw.hero, 30) ? { hero: cleanName(raw.hero, 30) } : {}), ...pointOf(raw.at), ...(raw.role === 'start' && typeof raw.faction === 'string' && raw.faction in PLAN_FACTIONS ? { faction: raw.faction as PlanFaction } : {}), ...(raw.role !== 'start' && (raw.richness === 'few' || raw.richness === 'many') ? { richness: raw.richness } : {}), ...(raw.role !== 'start' && (raw.resources === 'few' || raw.resources === 'many') ? { resources: raw.resources } : {}) })
  }
  const players = zones.filter((z) => z.role === 'start').length
  if (players < 1 || players > MAX_PLAN_PLAYERS) return { error: `the plan needs 1 to ${MAX_PLAN_PLAYERS} zones with role start, one per player` }
  if (!Array.isArray(p.links) || p.links.length < 1 || p.links.length > 40) return { error: 'links must hold 1 to 40 entries' }
  const links: ZonePlan['links'] = []
  const seen = new Set<string>()
  for (const raw of p.links as Record<string, unknown>[]) {
    const a = String(raw?.a ?? ''), b = String(raw?.b ?? '')
    if (!ids.has(a) || !ids.has(b) || a === b) return { error: `a link joins "${a.slice(0, 30)}" and "${b.slice(0, 30)}": both must be different declared zones` }
    if (!(PLAN_LINKS as readonly string[]).includes(raw.kind as string)) return { error: `link ${a}-${b}: kind must be one of ${PLAN_LINKS.join(', ')}` }
    const key = [a, b].sort().join('|')
    if (seen.has(key)) return { error: `zones ${a} and ${b} are linked twice` }
    seen.add(key)
    links.push({ a, b, kind: raw.kind as PlanLink })
  }
  // Every zone must be reachable from the first one over any link (a portal counts as a way across).
  const adj = new Map<string, string[]>(zones.map((z) => [z.id, []]))
  for (const l of links) { adj.get(l.a)!.push(l.b); adj.get(l.b)!.push(l.a) }
  const reached = new Set<string>([zones[0].id])
  const queue = [zones[0].id]
  while (queue.length) for (const n of adj.get(queue.pop()!)!) if (!reached.has(n)) { reached.add(n); queue.push(n) }
  const lost = zones.filter((z) => !reached.has(z.id))
  if (lost.length) return { error: `zone "${lost[0].id}" is not connected to the rest` }
  // Players must be able to walk to each other without a portal only if no portal is needed: a start zone linked by portals alone is cut off at the start.
  const rawGoal = (p.goal ?? {}) as Record<string, unknown>
  const goalZone = String(rawGoal.zone ?? '')
  const goalKind = (rawGoal.kind ?? 'capture') as PlanGoalKind
  if (!ids.has(goalZone)) return { error: `goal.zone "${goalZone.slice(0, 30)}" is not a declared zone` }
  if (!(PLAN_GOALS as readonly string[]).includes(goalKind)) return { error: `goal.kind must be one of ${PLAN_GOALS.join(', ')}` }
  const goalIsStart = zones.find((z) => z.id === goalZone)!.role === 'start'
  const rawBoss = p.boss as Record<string, unknown> | undefined
  const bossName = cleanName(rawBoss?.name, 30)
  const bossZone = String(rawBoss?.zone ?? '')
  const boss: ZonePlan['boss'] = bossName && bossZone === goalZone && goalKind === 'hero' && !goalIsStart
    ? { name: bossName, zone: bossZone, ...pointOf(rawBoss?.at), ...(typeof rawBoss?.faction === 'string' && rawBoss.faction in PLAN_FACTIONS ? { faction: rawBoss.faction as PlanFaction } : {}) }
    : undefined
  // A boss with no city is walled in: every way into its zone is a portal (one-way, the dress step switches off the boss's end).
  if (boss) for (const l of links) if (l.a === boss.zone || l.b === boss.zone) l.kind = 'portal'
  if (goalKind === 'hero' && !boss && (!goalIsStart || players < 2)) return { error: 'a goal of kind hero needs two start zones and the goal zone must be the enemy start zone' }
  if (goalKind !== 'hero' && goalIsStart) return { error: 'the goal cannot be a start zone' }
  const settings = cleanSettings(p.settings)
  const ignored = Array.isArray(p.ignored) ? p.ignored.filter((x): x is string => typeof x === 'string' && x.trim() !== '').slice(0, 8).map((x) => x.trim().slice(0, 120)) : []
  const heroes = (Array.isArray(p.heroes) ? (p.heroes as Record<string, unknown>[]) : [])
    .flatMap((h) => {
      const name = cleanName(h?.name, 30)
      const zone = String(h?.zone ?? '')
      return name && zones.some((z) => z.id === zone && z.role === 'start') ? [{ name, zone }] : []
    })
    .slice(0, 6)
  const heroNames = [...zones.flatMap((z) => (z.hero ? [z.hero] : [])), ...heroes.map((h) => h.name), ...(boss ? [boss.name] : [])]
  const items = (Array.isArray(p.items) ? (p.items as Record<string, unknown>[]) : [])
    .flatMap((i) => {
      const hero = heroNames.find((n) => n.toLowerCase() === cleanName(i?.hero, 30).toLowerCase())
      const name = cleanName(i?.name, 40)
      if (!hero || !name || !(PLAN_ITEM_KINDS as readonly string[]).includes(i.kind as string)) return []
      const rarity = (PLAN_ITEM_RARITIES as readonly string[]).includes(i.rarity as string) ? (i.rarity as (typeof PLAN_ITEM_RARITIES)[number]) : undefined
      const description = typeof i.description === 'string' ? i.description.replace(/\s+/g, ' ').trim().slice(0, 160) : ''
      return [{ hero, name, kind: i.kind as (typeof PLAN_ITEM_KINDS)[number], ...(rarity ? { rarity } : {}), ...(description ? { description } : {}) }]
    })
    .slice(0, 6)
  const rawWeekly = p.weeklyMonsters as Record<string, unknown> | undefined
  const weekly = rawWeekly && Number.isFinite(Number(rawWeekly.tierMin)) && Number.isFinite(Number(rawWeekly.tierMax)) && Number.isFinite(Number(rawWeekly.count))
    ? (() => {
        const tierMin = Math.min(7, Math.max(1, Math.round(Number(rawWeekly.tierMin))))
        return { tierMin, tierMax: Math.min(7, Math.max(tierMin, Math.round(Number(rawWeekly.tierMax)))), count: Math.min(40, Math.max(1, Math.round(Number(rawWeekly.count)))), ...(typeof rawWeekly.faction === 'string' && rawWeekly.faction in PLAN_FACTIONS ? { faction: rawWeekly.faction as PlanFaction } : {}) }
      })()
    : undefined
  const rawStory = p.story as StoryDraft | undefined
  const story = rawStory && Array.isArray(rawStory.beats) && Array.isArray(rawStory.slots) && rawStory.beats.length > 0
    ? { ...rawStory, slots: rawStory.slots.map((sl) => (sl.zone && !ids.has(sl.zone) ? { ...sl, zone: undefined } : sl)) }
    : undefined
  return { plan: { title: cleanName(p.title, 40) || 'Generated map', mapSize, zones, links, goal: { zone: goalZone, kind: goalKind }, ...(settings ? { settings } : {}), ...(ignored.length > 0 ? { ignored } : {}), ...(boss ? { boss } : {}), ...(weekly ? { weeklyMonsters: weekly } : {}), ...(heroes.length > 0 ? { heroes } : {}), ...(items.length > 0 ? { items } : {}), ...(story ? { story } : {}) } }
}

// ─── Converter ──────────────────────────────────────────────────────────────

type Json = Record<string, unknown>

const SIZE_FACTOR = { small: 0.6, medium: 0.9, large: 1.3 } as const
const GUARD_BY_DANGER = [1500, 3000, 6000, 10000, 16000]
const MULTIPLIER_BY_DANGER = [0.6, 0.8, 1, 1.3, 1.6]
/** How strong the guards at the entrances of a zone are, by its danger: the generator's own gate guards are 20 000 to 50 000 before this. */
const GATE_SCALE_BY_DANGER = [0.15, 0.3, 0.6, 1, 1.6]
/** A guarded link is a way with strong guards: its gate guards are this much stronger. */
const GUARDED_LINK_SCALE = 1.5
/** The zone that holds the enemy hero the story is won by: a stronghold, so its danger counts although it is a start zone. */
export const isBossZone = (plan: ZonePlan, z: PlanZone): boolean => plan.goal.kind === 'hero' && plan.goal.zone === z.id
/** Guard strengths the generator applies on top of its own: by the zone entered (zone order = plan order) and by link (key `min:max` of the zone indices). */
export function planGuardScale(plan: ZonePlan): { byZone: number[]; byEdge: Record<string, number> } {
  const guards = LEVEL_FACTOR[plan.settings?.guards ?? 'normal']
  const byZone = plan.zones.map((z) => (z.role === 'start' && !isBossZone(plan, z) ? GATE_SCALE_BY_DANGER[0] : GATE_SCALE_BY_DANGER[z.danger - 1]) * guards)
  const byEdge: Record<string, number> = {}
  for (const l of plan.links) {
    const a = plan.zones.findIndex((z) => z.id === l.a)
    const b = plan.zones.findIndex((z) => z.id === l.b)
    if (l.kind === 'guarded') byEdge[`${Math.min(a, b)}:${Math.max(a, b)}`] = GUARDED_LINK_SCALE
  }
  return { byZone, byEdge }
}
/** What the description's levels for treasure, sites and guards multiply (none keeps a little, so a zone is never bare). */
const LEVEL_FACTOR = { none: 0.1, few: 0.5, normal: 1, many: 2.2 } as const
/** How full a zone is when the description says nothing: the skeleton's own density per tile, and then half as much again (a plan with the
 *  skeleton's own density still read as sparse when played). */
const DEFAULT_RICHNESS = 1.5
const BUDGET_FIELDS = ['guardedContentValue', 'guardedContentValuePerArea', 'unguardedContentValue', 'unguardedContentValuePerArea', 'resourcesValue', 'resourcesValuePerArea'] as const
/** Which skeleton zone each role copies (by its own layout name and whether it is a start zone). */
const PROTOTYPE_LAYOUT: Record<PlanRole, string> = {
  start: 'zone_layout_spawns', neutral: 'zone_layout_sides', treasure: 'zone_layout_center', goal: 'zone_layout_center',
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T

function prototypeFor(zones: Json[], role: PlanRole): Json {
  const layout = PROTOTYPE_LAYOUT[role]
  const ofLayout = zones.filter((z) => z.layout === layout)
  // the goal is the zone with the biggest content budget, a plain treasure zone the smallest one
  const byBudget = [...ofLayout].sort((a, b) => Number(a.guardedContentValue ?? 0) - Number(b.guardedContentValue ?? 0))
  const pick = role === 'goal' ? byBudget[byBudget.length - 1] : byBudget[0]
  if (!pick) throw new Error(`the skeleton template has no ${layout} zone for role ${role}`)
  return pick
}

/**
 * Builds a game template (as JSON text) from a validated plan and a parsed skeleton template (`Expanse.rmg.json`).
 * Top-level tables (pools, lists, layouts, mandatory sets, rules) stay the skeleton's own; only the zone graph is replaced.
 */
export function zonePlanToGameTemplate(plan: ZonePlan, skeleton: Json): string {
  const variant = (skeleton.variants as Json[])[0]
  const skeletonZones = variant.zones as Json[]
  const nameOf = new Map<string, string>()
  const cityEntry = skeletonZones.flatMap((z) => (z.mainObjects as Json[] | undefined) ?? []).find((mo) => mo.type === 'City')
  if (!cityEntry) throw new Error('the skeleton template has no City main object to copy')
  let player = 0
  const planWeight = plan.zones.reduce((sum, z) => sum + (z.role === 'start' ? 1 : SIZE_FACTOR[z.size]), 0)
  const skeletonWeight = skeletonZones.reduce((sum, z) => sum + Number(z.size ?? 1), 0)
  const zones: Json[] = plan.zones.map((pz, i) => {
    const prototype = prototypeFor(skeletonZones, pz.role)
    const z = clone(prototype)
    // Template zone names are ids in the template's own tables: ASCII, unique, never the model's text.
    const name = pz.role === 'start' ? `Spawn-${String.fromCharCode(65 + player)}` : `Zone-${i + 1}`
    nameOf.set(pz.id, name)
    z.name = name
    z.size = pz.role === 'start' ? 1 : SIZE_FACTOR[pz.size]
    if (pz.role === 'start') {
      player++
      for (const mo of (z.mainObjects as Json[]) ?? []) if (mo.type === 'Spawn') mo.spawn = `Player${player}`
    } else {
      z.zoneBiome = { type: 'FromList', args: pz.biomes }
    }
    const mult = MULTIPLIER_BY_DANGER[pz.danger - 1]
    if (pz.role !== 'start' || isBossZone(plan, pz)) z.guardMultiplier = Number(z.guardMultiplier ?? 1) * mult * LEVEL_FACTOR[plan.settings?.guards ?? 'normal']
    // The skeleton's budgets are per zone, for the zones of its own 25-zone, 192x192 map (and the generator does not rescale a template that
    // declares the map's own size): a plan's few, large zones would get a quarter of the skeleton's content per tile. Scale each zone's budgets
    // by its share of the plan's map relative to the prototype's share of the skeleton's map, and the area relative to the skeleton's.
    const share = (pz.role === 'start' ? 1 : SIZE_FACTOR[pz.size]) / planWeight
    const protoShare = Number(prototype.size ?? 1) / skeletonWeight
    const areaRatio = (PLAN_MAP_SIZES[plan.mapSize] ** 2) / (Number(skeleton.sizeX) * Number(skeleton.sizeZ))
    const budgetScale = Math.min(6, Math.max(0.5, (share / protoShare) * areaRatio)) * DEFAULT_RICHNESS
    // treasure: resource piles and the guarded loot; interactables: the sites that stand free
    const factor = { resources: LEVEL_FACTOR[plan.settings?.treasure ?? 'normal'], guarded: LEVEL_FACTOR[plan.settings?.treasure ?? 'normal'], unguarded: LEVEL_FACTOR[plan.settings?.interactables ?? 'normal'] }
    // The zone's own wishes. Resources: a treasure zone has none by default, so a wish swaps in a resource pool and budget that a shipped template really pairs
    // (treasure_zone_poor @10000 in 8 templates, treasure_zone_rich_no_scrolls @50000 in 12); the pool is where the piles, chests and campfires come from.
    const rich = pz.richness ? LEVEL_FACTOR[pz.richness] : 1
    if (pz.resources) {
      z.resourcesContentPool = [pz.resources === 'many' ? 'content_pool_general_resources_treasure_zone_rich_no_scrolls' : 'content_pool_general_resources_treasure_zone_poor']
      z.resourcesValue = pz.resources === 'many' ? 50000 : 10000
      delete z.resourcesValuePerArea
    }
    for (const f of BUDGET_FIELDS) {
      if (typeof z[f] !== 'number') continue
      const kind = (f.startsWith('resources') ? factor.resources : f.startsWith('guarded') ? factor.guarded : factor.unguarded) * (f.startsWith('resources') ? 1 : rich)
      z[f] = Math.round((z[f] as number) * budgetScale * kind)
    }
    // every named place gets a town to carry its name (a shipped treasure zone's own town entry, copied whole)
    if (pz.role !== 'start' && !((z.mainObjects as Json[] | undefined) ?? []).some((mo) => mo.type === 'City')) z.mainObjects = [...((z.mainObjects as Json[] | undefined) ?? []), clone(cityEntry)]
    delete z.roads
    return z
  })
  const connections: Json[] = plan.links.map((l) => {
    const dangerA = plan.zones.find((z) => z.id === l.a)!.danger, dangerB = plan.zones.find((z) => z.id === l.b)!.danger
    const danger = Math.max(dangerA, dangerB)
    const name = `${nameOf.get(l.a)}-${nameOf.get(l.b)}`
    if (l.kind === 'portal') return { name, from: nameOf.get(l.a), to: nameOf.get(l.b), connectionType: 'Portal', road: false, guardValue: GUARD_BY_DANGER[danger - 1], guardWeeklyIncrement: 0.2 }
    // 'Direct' with a road is the kind the generator paints and guards at every zone crossing; 'Default' edges are left unpainted.
    return { name, from: nameOf.get(l.a), to: nameOf.get(l.b), connectionType: 'Direct', road: true, guardValue: GUARD_BY_DANGER[Math.min(4, danger - 1 + (l.kind === 'guarded' ? 1 : 0))], guardWeeklyIncrement: 0.2 }
  })
  // a zone with a main object paints its road to each of its links, as the shipped templates do
  zones.forEach((z) => {
    if (!(z.mainObjects as Json[] | undefined)?.length) return
    z.roads = connections.filter((c) => c.road && (c.from === z.name || c.to === z.name)).map((c) => ({ type: 'Stone', from: { type: 'MainObject', args: ['0'] }, to: { type: 'Connection', args: [c.name] } }))
  })
  const size = PLAN_MAP_SIZES[plan.mapSize]
  const out: Json = { ...clone(skeleton), name: plan.title, sizeX: size, sizeZ: size, variants: [{ ...clone(variant), zones, connections }] }
  return JSON.stringify(out)
}

/** The goal zone has to fit the kind: the enemy start zone for a hero goal (the last start zone, the first is the player), a zone that is not a start zone otherwise. */
export function goalFor(plan: ZonePlan, kind: ZonePlan['goal']['kind']): ZonePlan['goal'] {
  const isStart = (id: string) => plan.zones.find((z) => z.id === id)?.role === 'start'
  if (kind === 'hero') {
    if (plan.boss) return { kind, zone: plan.boss.zone }
    const starts = plan.zones.filter((z) => z.role === 'start')
    return { kind, zone: isStart(plan.goal.zone) ? plan.goal.zone : starts[starts.length - 1].id }
  }
  if (!isStart(plan.goal.zone)) return { kind, zone: plan.goal.zone }
  return { kind, zone: (plan.zones.find((z) => z.role === 'goal') ?? plan.zones.find((z) => z.role !== 'start') ?? plan.zones[0]).id }
}
