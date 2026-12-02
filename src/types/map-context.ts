// ─── Map context types ────────────────────────────────────────────────────────
// Read-only data extracted from a .map binary. Not persisted, not in undo/redo.
// Used for autocomplete, display names, and reference validation.

export interface PlayerSpawn {
  /** Player index (0-based) */
  index: number
  /** Faction SID, e.g. "Haven" */
  factionSid: string
  /** Hero SID assigned to this spawn, if any */
  heroSid: string
  /** Color ID (integer) */
  colorId: number
  /** Whether this player slot is locked */
  isLocked: boolean
  /** Owner string from Block 1 spawns array */
  owner: string
}

export interface MapEntity {
  /** User-defined entity SID (from objectsProperties.propEntities) */
  sid: string
  /** Numeric id used to cross-reference objects[] */
  id: number
  /** Object type string */
  type: string
  /** Map tile X coordinate (column), derived from objects[].nodes */
  x?: number
  /** Map tile Z coordinate (row), derived from objects[].nodes */
  z?: number
  /**
   * Where this entity came from. Absent means propEntities — an object the map
   * author explicitly named. 'heroSpawner' means the SID is a hero's own SID,
   * taken from a spawner that has a specific hero assigned (issue #96).
   */
  source?: 'heroSpawner'
  /**
   * Custom display name from objectsProperties.propsName, if the map author
   * set one (issue #120). Shown as-is — a "LOC:<sid>" value means the real
   * text lives in a localization token this tool doesn't resolve, not that
   * the literal string "LOC:..." is what the player sees.
   */
  displayName?: string
  /** True when this entity is a city spawner — its display name is stored in
   *  a different table (objectsProperties.propCities.customCityName), not
   *  propsName.nameTitle like every other object (issue #132). Lets the
   *  "Set display name" flow route the write to the right place. */
  isCitySpawner?: boolean
  /** Custom description from objectsProperties.propsName.description, if set.
   *  Same "literal text or LOC:<sid> reference" convention as displayName. */
  description?: string
  /** Set only when source === 'heroSpawner': the heroSid currently assigned
   *  to this spawner (objectsProperties.propHeroes.heroSid) — the join key
   *  for cloning/customizing this hero's identity (issue #139). Absent when
   *  the spawner has no hero defined (random or empty slot). */
  heroSid?: string
}

export interface HeroAssignment {
  /** Hero SID assigned to a spawner */
  heroSid: string
  /** Numeric id of the spawner object */
  id: number
  /** Whether the hero is defined/configured */
  isDefined: boolean
}

export interface BanInfo {
  bannedHeroes: string[]
  bannedUnits: string[]
  bannedMagics: string[]
  bannedItems: string[]
  bannedSkills: string[]
}

/** A placed hero with its map tile coordinates */
export interface HeroPlacement {
  heroSid: string
  x: number
  z: number
}

/** A placed creature squad with its map tile coordinates */
export interface CreaturePlacement {
  unitSid: string
  x: number
  z: number
}

/** A placed artifact with its map tile coordinates */
export interface ArtifactPlacement {
  sid: string
  x: number
  z: number
}

/**
 * One placed instance of anything on the map — an object, a fixed squad, or
 * a zone marker (issue #122). The single source of truth every other
 * per-category placement list derives from, because `objects[]`/`squads[]`/
 * `markers[]` are three separate id-namespaces that can (and do) collide on
 * the same numeric id — `key` (`${type}:${id}`) is the only safe identity.
 */
export interface PlacedObject {
  /** `${type}:${id}` — stable identity, matches how objectsProperties tables join. */
  key: string
  /** 0 = objects[], 1 = markers[], 2 = squads[]. */
  type: 0 | 1 | 2
  /** Numeric id, unique only within its own `type` namespace. */
  id: number
  /** Object/squad/marker type SID (not a user-authored name). */
  sid: string
  x: number
  z: number
  /** Raw tile index (`z * sizeX + x`) — kept for O(1) tile-index keying. */
  node: number
  rotation?: number
  level?: number
  /** Enrichment: this instance's propEntities SID, if the map author named it. */
  entitySid?: string
  /** Enrichment: this instance's propsName display name, if one is set. */
  displayName?: string
  /** Enrichment: this instance's propsName description, if one is set. Read
   *  directly from propsName, never city-overridden — there's no dedicated
   *  per-city description field the way customCityName exists for names. */
  description?: string
  /** Enrichment: objectsProperties.propNoCombineGeometries — "No Combine Geometry"
   *  in the official editor. Lets an otherwise-non-interactable decoration carry
   *  an entity SID once true (issue #125). */
  noCombineGeometry?: boolean
  /** Enrichment: city/hero spawner info joined from propSpawns + propCities/propHeroes
   *  (issue #125). Present only for objects with a matching propSpawns entry. */
  spawnerInfo?: {
    /** Player slot this spawner is attached to (1..N) — read-only in this editor. */
    owner: number
    /** "Player type": 0=Player (human), 1=Bot (AI), 2=Unknown (open slot). */
    spawnType: 0 | 1 | 2
    /** The slot is locked in the game's lobby (propSpawns `isLocked`; GME's testBotCity.map sets it together with `isAllianceLocked` on a bot slot). */
    isLocked?: boolean
    /** "Spawner type": 0=City, 1=Hero. */
    spawnPointType: 0 | 1
    /** Set for city spawners with a defined faction; absent/undefined means random. */
    factionSid?: string
    /** A defined hero sid, or the literal string "random" — city spawners' companion hero
     *  (when spawnHero is true) and hero spawners' own hero both use this same field/table. */
    heroSid?: string
    /** City spawners only: whether this city comes with a companion hero (always random when
     *  true — GME gives no way to pick a specific one). Undefined for hero spawners. */
    spawnHero?: boolean
  }
  /** Enrichment: portal linkage from objectsProperties.propPortals (issue #127).
   *  Present only for objects with a propPortals entry (i.e. actual portal objects). */
  portalInfo?: {
    /** This portal's own instance id (same as PlacedObject.id, kept here for convenience). */
    id: number
    /** Linked portal's instance id, or undefined when unlinked (raw targetIdx was -1). */
    targetIdx?: number
    /** Linked portal's tile coordinates, resolved via targetIdx — undefined when unlinked
     *  or the target instance couldn't be found. */
    targetNode?: number
    /** Whether this endpoint currently works. An inactive portal is receive-only
     *  (the official guide's "exit portal"). */
    isActive: boolean
    /** Derived from both ends' propPortals entries: 'two-way' when the target
     *  portal points back at this one and both ends are active; 'one-way' when
     *  linked but not reciprocal (or this/the target end is inactive);
     *  'unlinked' when targetIdx is absent/-1. */
    linkKind: 'two-way' | 'one-way' | 'unlinked'
  }
  /** Enrichment: the first unit's sid in this squad, from
   *  objectsProperties.propSquads[].unitProps[0].sid (issue #130) — lets the
   *  grid show the unit's real icon instead of the squad's own (non-creature)
   *  sid. Present only for type-2 (squad) placed objects with resolvable unitProps. */
  firstUnitSid?: string
  /** Enrichment: raw objectsProperties.propRewardParams.parameters for this
   *  instance, undecoded — each entry is "-" (unfilled slot),
   *  "resourceSid:amount", or a bare artifact/skill sid. Decoding needs
   *  catalog access this module doesn't have; see
   *  src/lib/map-grid/reward-params.ts. */
  rewardParams?: string[]
  /** Enrichment: objectsProperties.propActivations.isActive — whether this
   *  instance starts active. Absent (not just true) is the common case;
   *  only meaningfully worth surfacing when explicitly false. */
  isActive?: boolean
  /** Enrichment: objectsProperties.propOwners.owner — explicit player-index
   *  ownership override, when set. -1 observed meaning neutral/unowned. */
  owner?: number
  /** Enrichment: objectsProperties.propMarkers, only ever present for
   *  type === 1 (zones) — the official editor's own "Activate" checkbox.
   *  See markerDeleteAfterTrigger's comment for the paired field. */
  markerActive?: boolean
  /** Enrichment: objectsProperties.propMarkers.isDelete — the official
   *  editor's "Delete after trigger" checkbox: whether this zone removes
   *  itself automatically the first time it fires. */
  markerDeleteAfterTrigger?: boolean
  /** Enrichment: the full objectsProperties.propSquads[].unitProps for this
   *  instance — a fixed guard squad on an interactable object (issue #143).
   *  `firstUnitSid` above only ever kept the first entry (for icon display);
   *  this is the complete list, needed to actually edit the guard. Confirmed
   *  only ever populated on custom_* interactables across every real map
   *  checked — never on a mine, though nothing in the schema forbids it. */
  guardUnitProps?: { sid: string; count: number }[]
  /** Enrichment: objectsProperties.propRandomSquads.sids for this instance —
   *  a city or portal's starting garrison (issue #143). Each string
   *  references a pre-built SQUAD TEMPLATE (Core/DB/squads/**\/*.json), not
   *  a raw creature sid. Extracted generically for any (type,id) that has
   *  this table (cities AND portals share it), even though only the city
   *  case has edit UI so far. */
  citySquadSids?: string[]
  /** Enrichment: objectsProperties.propRandomSquads.requestedValue for this
   *  instance — a random-squad's "army value" the game rolls a matching
   *  squad template against; only meaningful for the random-squad sid. */
  randomSquadValue?: number
  /** Enrichment: propRandomSquads.fraction — the faction the random-squad draws its units from ('' = any). */
  randomSquadFraction?: string
  /** Enrichment: propRandomHires.tier / .fraction (EPropFraction number, see map-grid/random-hire.ts) for a random-hire. */
  randomHireTier?: number
  randomHireFraction?: number
  /** Enrichment: whether this instance has a propCities entry at all (issue
   *  #143) — true, deliberately, even for a "random-city" (a procedurally-
   *  placed neutral/monster city with no propSpawns entry at all, so
   *  spawnerInfo?.spawnPointType === 0 alone would miss it). Use this, not
   *  spawnerInfo, to decide whether to show city-only UI. */
  isCity?: boolean
  /** Enrichment: propCities.factionSid of a city (absent = random faction). */
  cityFactionSid?: string
  /** Enrichment: objectsProperties.propHeroes.heroSid for this instance — a
   *  `random-hero`'s hero (or the literal "random"). Spawners also carry it in
   *  spawnerInfo.heroSid; this is the same value for any object with a row. */
  heroSid?: string
  /** Enrichment: objectsProperties.propActionsBefore / propActionsAfter — what runs when a hero interacts with
   *  this object or steps onto this zone. Absent when the instance has no such row. */
  actionsBefore?: ObjectActions
  actionsAfter?: ObjectActions
}

/** One "Actions Before"/"Actions After" property: `sides` is "" for any player, else a 0-based player index. */
export interface ObjectActions {
  repeat: boolean
  sides: string
  actions: { a: string; p: string[]; comment?: string }[]
}

export interface MapContext {
  /** Tiles the placement auto-fix must never move or place an object onto (the H3 import's rock and border). Not read from the map: the
   *  caller of runPlacementAutoFix supplies it. */
  forbiddenNodes?: Set<number>
  /** Map name from Block 2 */
  mapName: string
  /** Title from Block 1 */
  title: string
  /** Description from Block 1 */
  desc: string
  /** Map size */
  sizeX: number
  sizeZ: number
  /** Player spawn configurations */
  spawns: PlayerSpawn[]
  /** Block 1 spawns.playersCount — the map's player slot count (1..N), for
   *  building the city-spawner owner-assignment dropdown. */
  playersCount: number
  /** Named entities available for trigger references */
  entities: MapEntity[]
  /** Hero assignments on spawner objects */
  heroes: HeroAssignment[]
  /** Banned content */
  banInfo: BanInfo
  /** All object SIDs from Block 2 objects[].sid (flat, deduped) */
  objectSids: string[]
  /** Placed heroes with their map tile coordinates */
  heroPlacements: HeroPlacement[]
  /** Placed creature squads with their map tile coordinates (from propSquads) */
  creaturePlacements: CreaturePlacement[]
  /** Placed artifacts with their map tile coordinates (objects with _artifact suffix) */
  artifactPlacements: ArtifactPlacement[]
  /** Every placed object/squad/marker instance on the map (issue #122). */
  placedObjects: PlacedObject[]
  /** Terrain biome ID per tile (DB/map/tiles/tiles.json, 1-7), row-major
   *  by node like everything else. Empty when the map has no known size. */
  tilesMap: number[]
  /** Water material ID per tile (DB/map/waters/waters.json, 1-7), 0 = no water. */
  waterMap: number[]
  /** Elevation tier per tile (-1 lowered / 0 ground / 1 heightened) — see
   *  RawMapBlock2.levelsMap. Empty when the map has no known size. */
  levelsMap: number[]
  /** Slope/ramp marker per tile — see RawMapBlock2.climbsMap. Empty when the
   *  map has no known size. */
  climbsMap: number[]
  /** Road type ID per tile (0 = none) — see RawMapBlock2.roadsMap. Empty
   *  when the map has no known size. */
  roadsMap: number[]
  /** Per-tile "custom area"/player-region paint id (0 = unpainted) — see
   *  RawMapBlock2.customAreasPainting. Empty when unpainted or the map has
   *  no known size — never a stale wrong-length array. */
  customAreasPainting: number[]
  /** Zones of a generated map (Block 2 `areas`), empty on a hand-made one. */
  zoneAreas: { id: number; nodes: number[] }[]
  /** True once any customAreasPainting value is nonzero. */
  haveCustomAreas: boolean
  /** Every river tile on the map, keyed by node — pre-flattened out of
   *  RawMapBlock2.rivers[0].nodes (the real format's single wrapper entry)
   *  since every consumer only ever needs "is this node a river tile, and
   *  what's its shape," matching how waterMap/levelsMap are already exposed
   *  as flat per-node data rather than a raw nested structure. Empty when
   *  the map has no river data. */
  riverNodes: Map<number, { s: number; isWaterfall: boolean }>
}
