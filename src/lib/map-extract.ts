// ─── Map data extraction ──────────────────────────────────────────────────────
// Derives editor-friendly data structures from raw parsed .map blocks.

import type { RawMapBlocks, RawMapBlock2 } from '@/lib/map-parser'
import type {
  MapContext,
  PlayerSpawn,
  MapEntity,
  HeroAssignment,
  BanInfo,
  HeroPlacement,
  CreaturePlacement,
  ArtifactPlacement,
  PlacedObject,
  ObjectActions,
} from '@/types/map-context'
import type { ScenarioFile } from '@/types/scenario'
import { normalizeQuests } from '@/lib/scenario-normalize'

// ─── buildPlacedObjects ───────────────────────────────────────────────────────
// `objects[]`, `squads[]` and `markers[]` are three SEPARATE id-namespaces
// that can (and do, in real maps) collide on the same numeric id — e.g. id 8
// meaning "city-spawner" in objects[] and "squad_c_angel" in squads[] on the
// same map (issue #122). Every objectsProperties table that references one of
// these by id also carries a `type` discriminator (0=objects, 1=markers,
// 2=squads) for exactly this reason — that pair, never id alone, is this
// module's join key. This is the single place placement + coordinates are
// resolved; every per-category list below (entities, heroPlacements,
// creaturePlacements, artifactPlacements) derives from its output rather than
// re-deriving its own id→node lookup.

/** Every (type,id)-keyed lookup buildPlacedObjects() applies to each instance
 *  it builds — bundled into one object since positional params kept growing
 *  one per new objectsProperties table discovered (up to 6 before this). */
export interface PlacedObjectEnrichment {
  entitySidByKey: Map<string, string>
  displayNameByKey: Map<string, string>
  noCombineGeometryByKey: Map<string, boolean>
  spawnerInfoByKey: Map<string, PlacedObject['spawnerInfo']>
  descriptionByKey: Map<string, string>
  rewardParamsByKey: Map<string, string[]>
  activeByKey: Map<string, boolean>
  ownerByKey: Map<string, number>
  markerActiveByKey: Map<string, boolean>
  markerDeleteAfterTriggerByKey: Map<string, boolean>
  guardUnitPropsByKey: Map<string, { sid: string; count: number }[]>
  citySquadSidsByKey: Map<string, string[]>
  randomSquadValueByKey: Map<string, number>
  randomSquadFractionByKey: Map<string, string>
  randomHireTierByKey: Map<string, number>
  randomHireFractionByKey: Map<string, number>
  isCityByKey: Set<string>
  cityFactionByKey: Map<string, string>
  heroSidByKey: Map<string, string>
  actionsBeforeByKey: Map<string, ObjectActions>
  actionsAfterByKey: Map<string, ObjectActions>
}

/**
 * Every placed object/squad/marker instance on the map, enriched with its
 * propEntities SID and propsName display name where set. Never throws — an
 * instance with unresolvable coordinates (sizeX unknown, or a node/id pair
 * malformed) is simply skipped.
 */
export function buildPlacedObjects(
  b2: RawMapBlock2,
  nodeToCoord: (node: number) => { x: number; z: number } | undefined,
  enrichment: PlacedObjectEnrichment,
): PlacedObject[] {
  const placed: PlacedObject[] = []

  const push = (type: 0 | 1 | 2, id: number, sid: string, node: number, rotation?: number, level?: number) => {
    const coord = nodeToCoord(node)
    if (!coord) return
    const key = `${type}:${id}`
    placed.push({
      key, type, id, sid, node, ...coord,
      rotation, level,
      entitySid: enrichment.entitySidByKey.get(key),
      displayName: enrichment.displayNameByKey.get(key),
      noCombineGeometry: enrichment.noCombineGeometryByKey.get(key),
      spawnerInfo: enrichment.spawnerInfoByKey.get(key),
      description: enrichment.descriptionByKey.get(key),
      rewardParams: enrichment.rewardParamsByKey.get(key),
      isActive: enrichment.activeByKey.get(key),
      owner: enrichment.ownerByKey.get(key),
      markerActive: enrichment.markerActiveByKey.get(key),
      markerDeleteAfterTrigger: enrichment.markerDeleteAfterTriggerByKey.get(key),
      guardUnitProps: enrichment.guardUnitPropsByKey.get(key),
      citySquadSids: enrichment.citySquadSidsByKey.get(key),
      randomSquadValue: enrichment.randomSquadValueByKey.get(key),
      randomSquadFraction: enrichment.randomSquadFractionByKey.get(key),
      randomHireTier: enrichment.randomHireTierByKey.get(key),
      randomHireFraction: enrichment.randomHireFractionByKey.get(key),
      isCity: enrichment.isCityByKey.has(key) || undefined,
      cityFactionSid: enrichment.cityFactionByKey.get(key),
      heroSid: enrichment.heroSidByKey.get(key),
      actionsBefore: enrichment.actionsBeforeByKey.get(key),
      actionsAfter: enrichment.actionsAfterByKey.get(key),
    })
  }

  // type 0 — objects[]
  for (const obj of b2.objects ?? []) {
    if (typeof obj.sid !== 'string') continue // string[] sid form never observed in real maps; skip defensively
    const { ids, nodes, rotations, levels } = obj
    if (!Array.isArray(ids) || !Array.isArray(nodes)) continue
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]
      const node = nodes[i]
      if (typeof id !== 'number' || typeof node !== 'number') continue
      push(0, id, obj.sid, node, rotations?.[i], levels?.[i])
    }
  }

  // type 2 — squads[] (fixed/scripted unit placements, separate from objects[])
  for (const sq of b2.squads ?? []) {
    if (typeof sq.sid !== 'string') continue
    const { ids, nodes } = sq
    if (!Array.isArray(ids) || !Array.isArray(nodes)) continue
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]
      const node = nodes[i]
      if (typeof id !== 'number' || typeof node !== 'number') continue
      push(2, id, sq.sid, node)
    }
  }

  // type 1 — markers[] (editor-only zone-shape annotations)
  for (const m of b2.markers ?? []) {
    if (typeof m.sid !== 'string' || typeof m.id !== 'number' || typeof m.node !== 'number') continue
    push(1, m.id, m.sid, m.node)
  }

  return placed
}

// ─── extractMapContext ────────────────────────────────────────────────────────

/**
 * Extract read-only MapContext from raw map blocks.
 * All fields have safe fallbacks — never throws.
 */
export function extractMapContext(raw: RawMapBlocks): MapContext {
  const b1 = raw.block1
  const b2 = raw.block2

  // ── Spawns ──────────────────────────────────────────────────────────────────
  // b1.spawns is an object { playersCount, spawns: [...], takenHeroes }
  const spawnsObj = b1.spawns as unknown
  const playersCount = !Array.isArray(spawnsObj) && typeof (spawnsObj as Record<string, unknown>)?.playersCount === 'number'
    ? (spawnsObj as Record<string, unknown>).playersCount as number
    : 0
  const rawSpawns: unknown[] = Array.isArray(spawnsObj)
    ? spawnsObj
    : Array.isArray((spawnsObj as Record<string, unknown>)?.spawns)
      ? (spawnsObj as Record<string, unknown>).spawns as unknown[]
      : []
  const spawns: PlayerSpawn[] = rawSpawns.map((s, i) => {
    const sp = s as Record<string, unknown>
    return {
      index: i,
      owner: sp.owner !== undefined ? String(sp.owner) : '',
      factionSid: sp.factionSid !== undefined ? String(sp.factionSid) : '',
      heroSid: sp.heroSid !== undefined ? String(sp.heroSid) : '',
      colorId: typeof sp.colorId === 'number' ? sp.colorId : i,
      isLocked: Boolean(sp.isLocked),
    }
  })

  // ── Ban info ─────────────────────────────────────────────────────────────────
  const bd = b1.banInfoData ?? {}
  const banInfo: BanInfo = {
    bannedHeroes: bd.bannedHeroes ?? [],
    bannedUnits: bd.bannedUnits ?? [],
    bannedMagics: bd.bannedMagics ?? [],
    bannedItems: bd.bannedItems ?? [],
    bannedSkills: bd.bannedSkills ?? [],
  }

  // ── Entities (propEntities — user-defined named objects) ─────────────────────
  const propEntities = b2.objectsProperties?.propEntities ?? []
  // sizeX: Block 2 uses sizeX_ key; fall back to Block 1 sizeX
  const sizeX = (b2 as Record<string, unknown>).sizeX_ as number | undefined ?? b1.sizeX ?? 0

  function nodeToCoord(node: number): { x: number; z: number } | undefined {
    if (sizeX <= 0) return undefined
    return { x: node % sizeX, z: Math.floor(node / sizeX) }
  }

  // propEntities SID by (type, id) — the same join key used everywhere below.
  const entitySidByKey = new Map<string, string>()
  for (const e of propEntities) {
    if (typeof e.sid !== 'string' || !e.sid.trim() || e.id === undefined) continue
    const key = `${e.type ?? ''}:${e.id}`
    if (!entitySidByKey.has(key)) entitySidByKey.set(key, e.sid)
  }

  // Spawner enrichment (issue #125): propSpawns gives owner/spawnType/spawnPointType;
  // propCities/propHeroes (read here, ahead of their other use below) give faction/hero.
  const propCities = b2.objectsProperties?.propCities ?? []
  const propHeroes = b2.objectsProperties?.propHeroes ?? []
  const factionByKey = new Map<string, string>()
  const spawnHeroByKey = new Map<string, boolean>()
  for (const c of propCities) {
    if (c.id === undefined) continue
    const key = `${c.type ?? ''}:${c.id}`
    if (typeof c.factionSid === 'string' && c.factionSid.trim()) factionByKey.set(key, c.factionSid)
    if (typeof c.spawnHero === 'boolean') spawnHeroByKey.set(key, c.spawnHero)
  }
  // A generic "this instance is a city" flag from propCities' mere presence
  // (issue #143) — deliberately independent of spawnerInfo/propSpawns, which
  // only exist for actual player start positions. A "random-city" (a
  // procedurally-placed neutral/monster city, confirmed real in
  // Thirst_for_Power.map id 5881) has a full propCities + propRandomSquads
  // entry but no propSpawns entry at all (no player owns it), so
  // isCitySpawner (spawnerInfo?.spawnPointType === 0) alone would miss it.
  const isCityByKey = new Set<string>()
  for (const c of propCities) {
    if (c.id === undefined) continue
    isCityByKey.add(`${c.type ?? ''}:${c.id}`)
  }

  // Custom display names + descriptions (objectsProperties.propsName, issue
  // #120) — keyed by the same (type, id) pair propEntities uses to join into
  // objects[]. The game itself doesn't dedupe this table (observed in a real
  // sample map with 3 literal duplicate entries for one id) — first match
  // wins, matching the write side's policy in map-write.ts.
  //
  // Kept separate from the city-overriding merge below (issue #135) — a hero
  // spawner shares the exact same (type, id) as its co-located city spawner,
  // so if the hero-entity loop read the merged map, its own propsName entry
  // would be invisibly masked by the city's customCityName every time. This
  // raw map is what a hero's OWN name/description are read from; the merged
  // one below remains correct for the underlying object/city's own identity
  // (there's no per-city override for description, so descriptionByKey below
  // is used as-is everywhere, never merged/overridden).
  const rawPropsNameByKey = new Map<string, { nameTitle?: string; description?: string }>()
  for (const p of b2.objectsProperties?.propsName ?? []) {
    if (p.id === undefined) continue
    const key = `${p.type ?? ''}:${p.id}`
    if (rawPropsNameByKey.has(key)) continue
    const nameTitle = typeof p.nameTitle === 'string' && p.nameTitle.trim() ? p.nameTitle : undefined
    const description = typeof p.description === 'string' && p.description.trim() ? p.description : undefined
    if (nameTitle || description) rawPropsNameByKey.set(key, { nameTitle, description })
  }
  const displayNameByKey = new Map<string, string>()
  const descriptionByKey = new Map<string, string>()
  for (const [key, v] of rawPropsNameByKey) {
    if (v.nameTitle) displayNameByKey.set(key, v.nameTitle)
    if (v.description) descriptionByKey.set(key, v.description)
  }
  // A city spawner's display name lives in propCities.customCityName instead
  // — propsName has no effect on a city's actual in-game name at all
  // (confirmed directly with an Unfrozen developer, issue #132). Overrides
  // any propsName entry for the same key, since customCityName is the field
  // that's actually functional for these objects.
  for (const c of propCities) {
    if (typeof c.customCityName !== 'string' || !c.customCityName.trim() || c.id === undefined) continue
    displayNameByKey.set(`${c.type ?? ''}:${c.id}`, c.customCityName)
  }

  // "No Combine Geometry" (objectsProperties.propNoCombineGeometries, issue #125) —
  // same (type, id) join key as everything else.
  const noCombineGeometryByKey = new Map<string, boolean>()
  for (const g of b2.objectsProperties?.propNoCombineGeometries ?? []) {
    if (g.id === undefined || typeof g.isNoCombineGeometry !== 'boolean') continue
    const key = `${g.type ?? ''}:${g.id}`
    if (!noCombineGeometryByKey.has(key)) noCombineGeometryByKey.set(key, g.isNoCombineGeometry)
  }

  // Reward-slot config, generic activation, ownership, and zone state — all
  // read-only in the Map Grid for now (no write path), confirmed against
  // real maps in plans/testItems-props-reference.md.
  const rewardParamsByKey = new Map<string, string[]>()
  for (const r of b2.objectsProperties?.propRewardParams ?? []) {
    if (r.id === undefined || !Array.isArray(r.parameters)) continue
    const key = `${r.type ?? ''}:${r.id}`
    if (!rewardParamsByKey.has(key)) rewardParamsByKey.set(key, r.parameters)
  }
  const activeByKey = new Map<string, boolean>()
  for (const a of b2.objectsProperties?.propActivations ?? []) {
    if (a.id === undefined || typeof a.isActive !== 'boolean') continue
    const key = `${a.type ?? ''}:${a.id}`
    if (!activeByKey.has(key)) activeByKey.set(key, a.isActive)
  }
  const ownerByKey = new Map<string, number>()
  for (const o of b2.objectsProperties?.propOwners ?? []) {
    if (o.id === undefined || typeof o.owner !== 'number') continue
    const key = `${o.type ?? ''}:${o.id}`
    if (!ownerByKey.has(key)) ownerByKey.set(key, o.owner)
  }
  const actionsByKey = (rows: NonNullable<RawMapBlock2['objectsProperties']>['propActionsBefore']): Map<string, ObjectActions> => {
    const out = new Map<string, ObjectActions>()
    for (const r of rows ?? []) {
      if (r.id === undefined) continue
      const key = `${r.type ?? ''}:${r.id}`
      if (out.has(key)) continue
      out.set(key, {
        repeat: r.repeat === true,
        sides: r.sides ?? '',
        actions: (r.actions ?? []).filter((a) => typeof a.a === 'string').map((a) => ({ a: a.a as string, p: (a.p ?? []).map(String), ...(a.comment ? { comment: a.comment } : {}) })),
      })
    }
    return out
  }
  const actionsBeforeByKey = actionsByKey(b2.objectsProperties?.propActionsBefore)
  const actionsAfterByKey = actionsByKey(b2.objectsProperties?.propActionsAfter)
  const markerActiveByKey = new Map<string, boolean>()
  const markerDeleteAfterTriggerByKey = new Map<string, boolean>()
  for (const m of b2.objectsProperties?.propMarkers ?? []) {
    if (m.id === undefined) continue
    const key = `${m.type ?? ''}:${m.id}`
    if (typeof m.isActivate === 'boolean' && !markerActiveByKey.has(key)) markerActiveByKey.set(key, m.isActivate)
    if (typeof m.isDelete === 'boolean' && !markerDeleteAfterTriggerByKey.has(key)) markerDeleteAfterTriggerByKey.set(key, m.isDelete)
  }
  // Full guard unitProps and city/portal garrison sids (issue #143) — same
  // key-map pattern as the enrichment fields above; unlike firstUnitSid
  // (kept for icon display only), guardUnitProps carries every stack so
  // the editor can round-trip the whole list, not just the first entry.
  const guardUnitPropsByKey = new Map<string, { sid: string; count: number }[]>()
  for (const ps of b2.objectsProperties?.propSquads ?? []) {
    if (ps.id === undefined || !Array.isArray(ps.unitProps)) continue
    const key = `${ps.type ?? ''}:${ps.id}`
    if (guardUnitPropsByKey.has(key)) continue
    const unitProps = ps.unitProps
      .filter((u): u is { sid: string; count?: number } => typeof u.sid === 'string' && u.sid.trim() !== '')
      .map((u) => ({ sid: u.sid, count: typeof u.count === 'number' ? u.count : 1 }))
    if (unitProps.length > 0) guardUnitPropsByKey.set(key, unitProps)
  }
  const citySquadSidsByKey = new Map<string, string[]>()
  const randomSquadValueByKey = new Map<string, number>()
  const randomSquadFractionByKey = new Map<string, string>()
  for (const rs of b2.objectsProperties?.propRandomSquads ?? []) {
    if (rs.id === undefined) continue
    const key = `${rs.type ?? ''}:${rs.id}`
    if (Array.isArray(rs.sids) && !citySquadSidsByKey.has(key)) citySquadSidsByKey.set(key, rs.sids)
    if (typeof rs.requestedValue === 'number' && !randomSquadValueByKey.has(key)) randomSquadValueByKey.set(key, rs.requestedValue)
    if (typeof rs.fraction === 'string' && !randomSquadFractionByKey.has(key)) randomSquadFractionByKey.set(key, rs.fraction)
  }
  const randomHireTierByKey = new Map<string, number>()
  const randomHireFractionByKey = new Map<string, number>()
  for (const rh of b2.objectsProperties?.propRandomHires ?? []) {
    if (rh.id === undefined) continue
    const key = `${rh.type ?? ''}:${rh.id}`
    if (typeof rh.tier === 'number' && !randomHireTierByKey.has(key)) randomHireTierByKey.set(key, rh.tier)
    if (typeof rh.fraction === 'number' && !randomHireFractionByKey.has(key)) randomHireFractionByKey.set(key, rh.fraction)
  }
  const heroSidByKey = new Map<string, string>()
  for (const h of propHeroes) {
    if (h.id === undefined || typeof h.heroSid !== 'string' || !h.heroSid.trim()) continue
    heroSidByKey.set(`${h.type ?? ''}:${h.id}`, h.heroSid)
  }
  const spawnerInfoByKey = new Map<string, PlacedObject['spawnerInfo']>()
  for (const s of b2.objectsProperties?.propSpawns ?? []) {
    if (s.id === undefined || s.owner === undefined || s.spawnType === undefined || s.spawnPointType === undefined) continue
    const key = `${s.type ?? ''}:${s.id}`
    spawnerInfoByKey.set(key, {
      owner: s.owner,
      spawnType: s.spawnType as 0 | 1 | 2,
      isLocked: s.isLocked === true,
      spawnPointType: s.spawnPointType as 0 | 1,
      factionSid: factionByKey.get(key),
      heroSid: heroSidByKey.get(key),
      spawnHero: spawnHeroByKey.get(key),
    })
  }

  // Every placed object/squad/marker, correctly disambiguated by (type, id) —
  // see buildPlacedObjects() above for why this replaces a plain id→node map.
  const placedObjects = buildPlacedObjects(b2, nodeToCoord, {
    entitySidByKey,
    displayNameByKey,
    noCombineGeometryByKey,
    spawnerInfoByKey,
    descriptionByKey,
    rewardParamsByKey,
    activeByKey,
    ownerByKey,
    markerActiveByKey,
    markerDeleteAfterTriggerByKey,
    guardUnitPropsByKey,
    citySquadSidsByKey,
    randomSquadValueByKey,
    randomSquadFractionByKey,
    randomHireTierByKey,
    randomHireFractionByKey,
    isCityByKey,
    cityFactionByKey: factionByKey,
    actionsBeforeByKey,
    actionsAfterByKey,
    heroSidByKey,
  })
  const placedByKey = new Map(placedObjects.map((p) => [p.key, p]))

  // Portal linkage (issue #127) — a genuine two-pass enrichment, unlike the
  // single-key lookups above: resolving a target's coordinates and deriving
  // two-way/one-way needs the OTHER portal's own data, only available once
  // every instance already has a resolved node (buildPlacedObjects() has
  // already run). Mutates the just-built PlacedObject entries in place —
  // placedByKey holds the same object references as placedObjects.
  const portalRawByKey = new Map<string, { targetIdx?: number; isActive: boolean }>()
  for (const p of b2.objectsProperties?.propPortals ?? []) {
    if (p.id === undefined) continue
    portalRawByKey.set(`${p.type ?? ''}:${p.id}`, { targetIdx: p.targetIdx, isActive: p.isActive ?? false })
  }
  for (const placed of placedObjects) {
    const raw = portalRawByKey.get(placed.key)
    if (!raw) continue
    const hasTarget = raw.targetIdx !== undefined && raw.targetIdx !== -1
    let targetNode: number | undefined
    let linkKind: 'two-way' | 'one-way' | 'unlinked' = 'unlinked'
    if (hasTarget) {
      // Every real sample places portal linkage between type-0 (objects[])
      // instances only — the target join assumes the same namespace as `placed`.
      const targetKey = `${placed.type}:${raw.targetIdx}`
      targetNode = placedByKey.get(targetKey)?.node
      const targetRaw = portalRawByKey.get(targetKey)
      const reciprocal = targetRaw?.targetIdx === placed.id
      linkKind = reciprocal && raw.isActive && targetRaw?.isActive ? 'two-way' : 'one-way'
    }
    placed.portalInfo = {
      id: placed.id,
      targetIdx: hasTarget ? raw.targetIdx : undefined,
      targetNode,
      isActive: raw.isActive,
      linkKind,
    }
  }

  const entities: MapEntity[] = propEntities
    .filter((e) => typeof e.sid === 'string' && e.sid.trim() !== '')
    .map((e) => {
      const type = e.type ?? ''
      const id = e.id ?? -1
      const entity: MapEntity = { sid: e.sid as string, id, type }
      const placedEntry = placedByKey.get(`${type}:${id}`)
      if (placedEntry) {
        entity.x = placedEntry.x
        entity.z = placedEntry.z
        if (placedEntry.displayName) entity.displayName = placedEntry.displayName
        if (placedEntry.description) entity.description = placedEntry.description
        if (placedEntry.spawnerInfo?.spawnPointType === 0) entity.isCitySpawner = true
      }
      return entity
    })

  // ── Spawner heroes as entities (issue #96) ─────────────────────────────────
  // A hero placed through a spawner never gets an entity SID, because a hero is
  // already unique by its own SID — that is what scripts reference. Without this
  // those heroes are missing from the sidebar and from mapEntity autocomplete.
  //
  // Two kinds of object can spawn a hero, and the game has used at least four
  // sids for them across map versions (hero-spawner, city-spawner, random-hero,
  // random-city). The sid names the editor tool, not the behaviour — `random-hero`
  // objects in shipped maps carry a specific hero — so this keys off propHeroes
  // and propCities instead of matching any object sid.
  //
  // A hero is included only when it will actually spawn with a fixed SID:
  //   * the hero is specified, not random. Shipped maps signal random twice
  //     (isDefined:false AND heroSid:"random"); both must pass, so a future map
  //     version setting only one still behaves.
  //   * for a city spawner, its hero slot is switched on. A city spawner spawns a
  //     city and *optionally* a hero alongside it, so an author who configures a
  //     hero and then unticks the slot can leave a stale propHeroes entry behind
  //     that never spawns. Objects with no propCities entry are pure hero
  //     spawners and have no slot to check.
  // (propHeroes/propCities declared earlier, ahead of the spawner-enrichment block above.)
  const cityById = new Map<number, { spawnHero?: boolean }>()
  for (const c of propCities) {
    if (typeof c?.id === 'number') cityById.set(c.id, c)
  }
  const namedSids = new Set(entities.map((e) => e.sid))

  for (const h of propHeroes) {
    const heroSid = typeof h.heroSid === 'string' ? h.heroSid.trim() : ''
    if (!heroSid) continue
    if (h.isDefined !== true) continue
    if (heroSid.toLowerCase() === 'random') continue
    // City spawner with its hero slot off — the hero never spawns.
    const city = h.id !== undefined ? cityById.get(h.id) : undefined
    if (city && city.spawnHero !== true) continue
    // Already covered — either the author named this spawner, or a second spawner
    // uses the same hero.
    if (namedSids.has(heroSid)) continue
    namedSids.add(heroSid)

    const entity: MapEntity = {
      sid: heroSid,
      id: h.id ?? -1,
      type: h.type ?? '',
      source: 'heroSpawner',
      heroSid,
    }
    // Spawners are always plain objects (type 0) in every real map observed,
    // but resolve via placedByKey rather than a bare id lookup regardless —
    // consistent with everything else here, and safe if that ever changes.
    const placedEntry = placedByKey.get(`${h.type ?? 0}:${entity.id}`)
    if (placedEntry) {
      entity.x = placedEntry.x
      entity.z = placedEntry.z
      // A hero spawner's name/description read the RAW propsName-only map,
      // not placedEntry.displayName/.description — those are city-overridden
      // for this exact (type, id), which used to mask a hero's own name with
      // its co-located city's customCityName (issue #135).
      //
      // Whether the game actually reads propsName for a hero-spawner AT ALL
      // is unconfirmed and, per real data, doubtful: checked 25 real hero
      // placements across 15 shipped/campaign maps (including the official
      // story campaign in maps/Story_maps/) and NONE ever has a propsName
      // entry. The mechanism the campaign actually uses for a custom-named
      // hero is a wholly separate hero *definition*
      // (Core/DB/heroes/campaign/*.json, its own unique heroSid — e.g.
      // "campaign_M4_hero_preacher") plus a matching entry in
      // Core/Lang/*/texts/heroInfo.json keyed by that heroSid — never a
      // per-placement propsName override. This app still writes/reads
      // propsName here because it's the only per-instance field that exists
      // for it to use, not because it's confirmed to work in-game — the
      // dialog surfaces this caveat directly to the user (see
      // SetDisplayNameDialog.tsx). See plans/testItems-props-reference.md
      // for the full investigation.
      const heroOwnProps = rawPropsNameByKey.get(`${h.type ?? 0}:${entity.id}`)
      if (heroOwnProps?.nameTitle) entity.displayName = heroOwnProps.nameTitle
      if (heroOwnProps?.description) entity.description = heroOwnProps.description
    }
    entities.push(entity)
  }

  // ── Hero placements (propHeroes → spawner node coords) ─────────────────────
  const heroPlacements: HeroPlacement[] = propHeroes
    .filter((h) => typeof h.heroSid === 'string' && h.heroSid.trim() !== '' && h.id !== undefined)
    .flatMap((h) => {
      const placedEntry = placedByKey.get(`${h.type ?? 0}:${h.id}`)
      if (!placedEntry) return []
      return [{ heroSid: h.heroSid as string, x: placedEntry.x, z: placedEntry.z }]
    })

  // ── Creature placements (propSquads → guard-object or squads[] node coords) ─
  // propSquads' own `type` says which namespace `id` belongs to: a guard squad
  // co-located with a regular object (0) or a fixed placement in the separate
  // squads[] array (2) — both occur in real maps (issue #122), so this cannot
  // default to one or the other.
  const propSquads = b2.objectsProperties?.propSquads ?? []
  const creaturePlacementSet = new Set<string>()
  const creaturePlacements: CreaturePlacement[] = []
  for (const ps of propSquads) {
    if (ps.id === undefined) continue
    const placedEntry = placedByKey.get(`${ps.type ?? 0}:${ps.id}`)
    if (!placedEntry) continue
    // First unit's sid (issue #130) — only meaningful for actual squads[]
    // placements (type 2); harmless to set unconditionally since only the
    // Map Grid's squad-icon resolution ever reads it, gated on type === 2.
    if (!placedEntry.firstUnitSid) {
      const firstUnit = ps.unitProps?.find((u) => typeof u.sid === 'string' && u.sid.trim())
      if (firstUnit?.sid) placedEntry.firstUnitSid = firstUnit.sid
    }
    const coord = { x: placedEntry.x, z: placedEntry.z }
    const seenUnits = new Set<string>()
    for (const up of ps.unitProps ?? []) {
      if (typeof up.sid !== 'string' || !up.sid.trim()) continue
      if (seenUnits.has(up.sid)) continue // skip duplicate slots within same squad
      seenUnits.add(up.sid)
      const key = `${up.sid}:${coord.x}:${coord.z}`
      if (creaturePlacementSet.has(key)) continue
      creaturePlacementSet.add(key)
      creaturePlacements.push({ unitSid: up.sid, ...coord })
    }
  }

  // ── Artifact placements (objects with _artifact suffix) ─────────────────────
  const artifactPlacements: ArtifactPlacement[] = []
  const artifactPlacementSet = new Set<string>()
  for (const p of placedObjects) {
    if (p.type !== 0 || !p.sid.endsWith('_artifact')) continue
    const key = `${p.sid}:${p.x}:${p.z}`
    if (artifactPlacementSet.has(key)) continue
    artifactPlacementSet.add(key)
    artifactPlacements.push({ sid: p.sid, x: p.x, z: p.z })
  }

  // ── Hero assignments (propHeroes) ─────────────────────────────────────────────
  const heroes: HeroAssignment[] = propHeroes
    .filter((h) => typeof h.heroSid === 'string' && h.heroSid.trim() !== '')
    .map((h) => ({
      heroSid: h.heroSid as string,
      id: h.id ?? -1,
      isDefined: h.isDefined ?? false,
    }))

  // ── Object SIDs (Block 2 objects) ─────────────────────────────────────────────
  const sidSet = new Set<string>()
  for (const obj of b2.objects ?? []) {
    const sid = obj.sid
    if (typeof sid === 'string' && sid.trim() !== '') {
      sidSet.add(sid)
    } else if (Array.isArray(sid)) {
      for (const s of sid) {
        if (typeof s === 'string' && s.trim() !== '') sidSet.add(s)
      }
    }
  }

  return {
    mapName: b2.mapName ?? '',
    title: b1.title ?? '',
    desc: b1.desc ?? '',
    sizeX: b1.sizeX ?? 0,
    sizeZ: b1.sizeZ ?? 0,
    spawns,
    playersCount,
    entities,
    heroes,
    banInfo,
    objectSids: Array.from(sidSet),
    heroPlacements,
    creaturePlacements,
    artifactPlacements,
    placedObjects,
    tilesMap: Array.isArray(b2.tilesMap) ? b2.tilesMap : [],
    waterMap: Array.isArray(b2.waterMap) ? b2.waterMap : [],
    levelsMap: Array.isArray(b2.levelsMap) ? b2.levelsMap : [],
    climbsMap: Array.isArray(b2.climbsMap) ? b2.climbsMap : [],
    roadsMap: Array.isArray(b2.roadsMap) ? b2.roadsMap : [],
    customAreasPainting: Array.isArray(b2.customAreasPainting) && b2.customAreasPainting.length === sizeX * (b1.sizeZ ?? 0) ? b2.customAreasPainting : [],
    zoneAreas: Array.isArray(b2.areas) ? b2.areas : [],
    haveCustomAreas: b2.haveCustomAreas ?? false,
    riverNodes: new Map(
      (b2.rivers?.[0]?.nodes ?? [])
        .filter((n): n is { n: number; s?: number; isWaterfall?: boolean } => typeof n?.n === 'number')
        .map((n) => [n.n, { s: n.s ?? 0, isWaterfall: n.isWaterfall ?? false }]),
    ),
  }
}

// ─── extractScenario ──────────────────────────────────────────────────────────

// Fields that exist in Block 4 but are engine-only defaults — strip them so
// the sidecar JSON matches what the game expects when the editor round-trips.
const ENGINE_COUNTER_FIELDS = new Set(['sharing', 'minValue', 'maxValue'])

/**
 * Extract a ScenarioFile from Block 4 of the raw map blocks.
 * Strips engine-only counter fields (sharing, minValue, maxValue).
 * Returns an empty scenario if Block 4 has no usable data.
 */
export function extractScenario(raw: RawMapBlocks): ScenarioFile {
  const b4 = raw.block4
  console.log('[map-extract] block4 raw:', {
    keys: Object.keys(b4),
    countersCount: (b4.counters ?? []).length,
    interruptionsCount: (b4.interruptions ?? []).length,
    questsCount: (b4.quests ?? []).length,
    countersFirst: (b4.counters ?? []).slice(0, 2),
    questsFirst: (b4.quests ?? []).slice(0, 2),
  })

  const counters = (b4.counters ?? []).map((c) => {
    if (c && typeof c === 'object') {
      const out: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(c as Record<string, unknown>)) {
        if (!ENGINE_COUNTER_FIELDS.has(k)) out[k] = v
      }
      return out
    }
    return c
  }) as ScenarioFile['counters']

  return {
    counters,
    interruptions: (b4.interruptions ?? []) as ScenarioFile['interruptions'],
    quests: normalizeQuests(b4.quests),
  }
}
