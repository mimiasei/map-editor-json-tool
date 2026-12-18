// ─── Map grid — fuzzy obstacle brush ──────────────────────────────────────────
// Pure sampler for issue #193 Phase 5, no file I/O, no React. Output is
// exactly `{node, sid}[]` — the same shape `paintObjects`'s `additions`
// already expects (map-write.ts) — so this needs no new write path at all,
// just a new way to compute what to paint before handing off to the
// existing paintObjects MapSaveEdit.
//
// Design (from issue #193's Fuzzy obstacle brush section, including both
// user-requested refinements):
// - Obstacle vs clutter is classified by whether a real `environments`
//   catalog entry's `nodes[]` contains a solid `1` — the same rule
//   footprint.ts/passability.ts use, NOT sid-name pattern matching
//   (confirmed ~18% unreliable on real data per this issue's research).
// - Probability of a full obstacle decreases with distance from the
//   stroke's center, but is NEVER driven to zero at the edge — a random,
//   weighted lean toward non-blockers, not a hard rule (there's no such
//   strict rule in the original HoMM3 tool either).
// - Each node usually pulls from its own tile's biome, but has a small
//   random chance of pulling from a different one instead — deliberate
//   cross-biome mixing for visual diversity.
// - issue #195 follow-up: restricted to actual nature decorations only (see
//   isNatureDecoration below) — no interactables (already excluded, a
//   different catalog category) and no construction/building-like
//   `environments` entries either (a real, if smaller, category within
//   `environments` itself — bridges, fences, ruins, gallows/coffins, and
//   every campaign_*-prefixed scripted prop, confirmed by reading every one
//   of the catalog's 296 real environments entries; there's no structural
//   field to key off, only the sid itself, so this is a curated denylist
//   like PLAYER_START_SPAWNER_DEFAULTS/RANDOM_SPAWNER_TABLE_DEFAULTS
//   elsewhere in this codebase, not a name-pattern heuristic).
// - issue #195 follow-up: pool_* entries (real, water-filled decorative
//   pools, distinct from the Water tool's own tile-level water) are pulled
//   into their own bucket and only offered when the stroke's own bounding
//   box is at least 4x4 tiles — a small brush scattering a big pool reads
//   as a mistake, not a feature.
// - Trees/rivers follow-up: mountain_* entries are pulled into their own
//   bucket too (previously mixed uniformly into `obstacles`) so a
//   user-controlled "mountain chance" slider can bias toward/away from
//   them independently, and pool_* eligibility is now a probability
//   (`poolChance`) rather than a hard boolean, with its own required
//   minimum brush size shrinking (4x4 -> 3x3) as the chance increases —
//   see MapGridDialog.tsx's commitObstacleStroke for that brush-size math.
//   Same follow-up adds buildTreePools(), a dedicated pool builder for a
//   new "Trees" tool restricted to tree_*/pinetree_* entries only.

import type { BiomeId } from './terrain-colors'
import type { CatalogEnvironmentBiome, CatalogMapObject, GameCatalog } from '@/lib/catalog/types'
import { isGrassSid, isGroundCoverSid } from './decoration-subcategories'

/** catalog.mapObjects' own `biome` string differs from tile-side BIOME_NAMES
 *  only at id 2 ("Desert" vs "Sand") — see CatalogMapObject.biome's doc
 *  comment in catalog/types.ts. */
export const BIOME_ID_TO_CATALOG_BIOME: Record<BiomeId, string> = {
  1: 'Grass', 2: 'Desert', 3: 'Deathland', 4: 'Snow', 5: 'Autumn', 6: 'Lava', 7: 'Dirt',
}
const ALL_BIOME_IDS: BiomeId[] = [1, 2, 3, 4, 5, 6, 7]

/** Which biomes look visually plausible mixed together — originally an
 *  editor-UI judgment call with no game data behind it, since confirmed by
 *  real map data (issue #230, scripts/analyze-map-aesthetics.ts, 18 real
 *  maps): Grass's own real cross-biome tile borders split 77%
 *  Sand/Autumn/Dirt vs. 23% Deathland/Snow/Lava — a real, meaningful
 *  concentration (vs. ~50% a uniform null would predict), matching this
 *  cluster almost exactly. User-requested originally: Grass(1)/Sand(2)/
 *  Autumn(5)/Dirt(7) are a mutually-compatible "temperate" cluster (plains,
 *  desert-fringe, harvest colors, and bare earth all read as plausible
 *  neighbors); Deathland(3)/Snow(4)/Lava(6) are each visually distinctive
 *  enough that decorations from one look wrong on any of the others
 *  (explicitly confirmed by the user for Snow-on-{Grass,Dirt,Sand} and
 *  Lava-on-anything-else) — so each of those three is only ever
 *  "compatible" with itself when high-contrast mixing is disallowed. See
 *  src/lib/rmg/terrain-adjacency-stats.ts for the full real adjacency
 *  matrix this cross-check is based on. */
/** Sand (2) left this cluster: like Snow and Lava it does not mix with other
 *  biomes (rmg/biome-isolation.ts), so its decorations stay on Sand. */
const COMPATIBLE_BIOME_CLUSTERS: BiomeId[][] = [[1, 5, 7]]

export function areBiomesCompatible(a: BiomeId, b: BiomeId): boolean {
  if (a === b) return true
  return COMPATIBLE_BIOME_CLUSTERS.some((cluster) => cluster.includes(a) && cluster.includes(b))
}

/** Extra biomes whose decorations may stand on a Snow or Lava tile when high-contrast mixing is off (requested by the user: with the
 *  strict rule, an "all biomes" mix still only painted Snow trees on Snow and Lava trees on Lava). From Grass only the pine trees fit
 *  Snow, hence `onlyPrefix`. One-directional: a Snow tile accepts Dirt objects, a Dirt tile still does not accept Snow ones. */
const EXTRA_BIOMES_ON: Partial<Record<BiomeId, { biome: BiomeId; onlyPrefix?: string }[]>> = {
  4: [{ biome: 1, onlyPrefix: 'pinetree_' }, { biome: 3 }, { biome: 7 }],
  6: [{ biome: 3 }, { biome: 1 }],
}

/** The pool a cross-biome pick from `from` may use on an `onto` tile when high-contrast mixing is off; null when that mix is not allowed. */
function crossBiomePool(onto: BiomeId, from: BiomeId, pools: Record<BiomeId, FuzzyObstaclePool>): FuzzyObstaclePool | null {
  if (areBiomesCompatible(onto, from)) return pools[from]
  const extra = EXTRA_BIOMES_ON[onto]?.find((e) => e.biome === from)
  if (!extra) return null
  const pool = pools[from]
  const prefix = extra.onlyPrefix
  if (!prefix) return pool
  const keep = (sids: string[]) => sids.filter((sid) => sid.startsWith(prefix))
  return { obstacles: keep(pool.obstacles), clutter: keep(pool.clutter), mountains: keep(pool.mountains), pools: keep(pool.pools) }
}

/** Every non-campaign `environments` entry that reads as man-made rather
 *  than natural, confirmed by reading the full real catalog list (Core/DB/
 *  map/objects/1_environments.json) — bridges, a fence, a gallows,
 *  coffins, and building ruins. Every `campaign_*`-prefixed entry (22 in
 *  the real catalog — altars, corpses, scripted props, an invisible
 *  "FX_block") is excluded separately below by prefix, not listed here. */
const NON_NATURE_ENVIRONMENT_IDS = new Set([
  'field_fence', 'bridge_wood', 'bridge_stone', 'gallows_dead',
  'coffins_1', 'coffins_2', 'coffins_3', 'coffins_4',
  'ruins_desert_1', 'ruins_desert_2', 'ruins_desert_3',
])

function isNatureDecoration(id: string): boolean {
  // The water mountains are filed under Grass in the catalog, but they rise out of water: like the H3 importer's land ranges, the land pools never use them
  // (water-mountains.ts places them).
  return !id.startsWith('campaign_') && !id.startsWith('mountain_water') && !NON_NATURE_ENVIRONMENT_IDS.has(id)
}

/** Confirmed against the real catalog (Core/DB/map/objects/1_environments.json):
 *  every mountain_* entry across every biome (58 total, all 7 biomes
 *  represented) follows this prefix with no exceptions. */
function isMountainDecoration(id: string): boolean {
  return id.startsWith('mountain_')
}

/** Every tree entry is prefixed tree_ or pinetree_ (43 total), all solid blockers (nodes[] includes 1). Sand/Desert has none of those: its trees are
 *  palms_* (3) and cactus_* (6), which decoration-subcategories.ts (TREE_PREFIXES) already counts as trees. Leaving them out made the Trees tool
 *  paint nothing on sand. */
export function isTreeDecoration(id: string): boolean {
  return id.startsWith('tree_') || id.startsWith('pinetree_') || id.startsWith('palms_') || id.startsWith('cactus_')
}

export interface FuzzyObstaclePool {
  obstacles: string[]
  clutter: string[]
  /** mountain_* entries — pulled out of `obstacles` so a "mountain chance"
   *  slider can bias toward/away from them independently (see
   *  FuzzyObstacleOptions.mountainChance). */
  mountains: string[]
  /** pool_* entries — a real decorative water pool, only sampled when the
   *  stroke is large enough (see FuzzyObstacleOptions.poolChance). */
  pools: string[]
}

/** Buckets every real, nature `environments` catalog entry by biome and by
 *  obstacle/clutter/mountain/pool, once per catalog (cheap to memoize by
 *  the caller). */
export function buildFuzzyObstaclePools(mapObjects: CatalogMapObject[]): Record<BiomeId, FuzzyObstaclePool> {
  const pools = Object.fromEntries(
    ALL_BIOME_IDS.map((id) => [id, { obstacles: [], clutter: [], mountains: [], pools: [] } as FuzzyObstaclePool]),
  ) as Record<BiomeId, FuzzyObstaclePool>
  const biomeIdByCatalogName = new Map<string, BiomeId>(
    ALL_BIOME_IDS.map((id) => [BIOME_ID_TO_CATALOG_BIOME[id], id]),
  )
  for (const obj of mapObjects) {
    if (obj.category !== 'environments' || !obj.biome) continue
    if (!isNatureDecoration(obj.id)) continue
    const biomeId = biomeIdByCatalogName.get(obj.biome)
    if (!biomeId) continue
    if (obj.id.startsWith('pool_')) pools[biomeId].pools.push(obj.id)
    else if (isMountainDecoration(obj.id)) pools[biomeId].mountains.push(obj.id)
    else if ((obj.nodes ?? []).includes(1)) pools[biomeId].obstacles.push(obj.id)
    else pools[biomeId].clutter.push(obj.id)
  }
  return pools
}

/** Same idea as buildFuzzyObstaclePools, restricted to tree_ and pinetree_
 *  prefixed entries only, for the dedicated "Trees" brush — a single-purpose tool,
 *  so every match lands in `obstacles` (the "planted" role every real tree
 *  entry's own solid nodes[] already confirms) with `mountains`/`clutter`/
 *  `pools` left empty; the existing sampler's clutter/mountain/pool
 *  fallback paths already degrade gracefully when a bucket is empty. */
export function buildTreePools(mapObjects: CatalogMapObject[]): Record<BiomeId, FuzzyObstaclePool> {
  const pools = Object.fromEntries(
    ALL_BIOME_IDS.map((id) => [id, { obstacles: [], clutter: [], mountains: [], pools: [] } as FuzzyObstaclePool]),
  ) as Record<BiomeId, FuzzyObstaclePool>
  const biomeIdByCatalogName = new Map<string, BiomeId>(
    ALL_BIOME_IDS.map((id) => [BIOME_ID_TO_CATALOG_BIOME[id], id]),
  )
  for (const obj of mapObjects) {
    if (obj.category !== 'environments' || !obj.biome) continue
    if (!isNatureDecoration(obj.id) || !isTreeDecoration(obj.id)) continue
    const biomeId = biomeIdByCatalogName.get(obj.biome)
    if (!biomeId) continue
    pools[biomeId].obstacles.push(obj.id)
  }
  return pools
}

/** Same idea again for the Walkables brush: only walkable ground cover (grass tufts, flowers, mushrooms; see isGroundCoverSid), which
 *  goes in `obstacles` so the sampler scatters it with the same density falloff as trees. */
export function buildWalkablePools(catalog: GameCatalog): Record<BiomeId, FuzzyObstaclePool> {
  const pools = Object.fromEntries(
    ALL_BIOME_IDS.map((id) => [id, { obstacles: [], clutter: [], mountains: [], pools: [] } as FuzzyObstaclePool]),
  ) as Record<BiomeId, FuzzyObstaclePool>
  const biomeIdByCatalogName = new Map<string, BiomeId>(
    ALL_BIOME_IDS.map((id) => [BIOME_ID_TO_CATALOG_BIOME[id], id]),
  )
  for (const obj of catalog.mapObjects) {
    if (obj.category !== 'environments' || !obj.biome || !isGroundCoverSid(obj.id, catalog)) continue
    const biomeId = biomeIdByCatalogName.get(obj.biome)
    if (biomeId) pools[biomeId].obstacles.push(obj.id)
  }
  // Dirt uses the Grass biome's walkables (user-confirmed), so "this biome only" on Dirt paints the same set as on Grass.
  pools[7].obstacles = [...pools[1].obstacles]
  return pools
}

/** Walkables brush "Grass" slider: makes each placed walkable grass with chance `grassChance` and flowers/mushrooms/other otherwise,
 *  without changing where anything is placed. The sampler already chose a sid (and thereby a biome pool, which can differ from the
 *  tile's biome on a cross-biome pick); this re-picks within that same pool, so the biome mix stays as the Biome mix slider made it.
 *  A pool with no sid of the wanted kind keeps the sampled sid. */
export function rebalanceGrass(
  additions: { node: number; sid: string }[],
  pools: Record<BiomeId, FuzzyObstaclePool>,
  grassChance: number,
  rng: () => number = Math.random,
): { node: number; sid: string }[] {
  const poolBySid = new Map<string, string[]>()
  for (const id of ALL_BIOME_IDS) for (const sid of pools[id].obstacles) poolBySid.set(sid, pools[id].obstacles)
  return additions.map((a) => {
    const pool = poolBySid.get(a.sid)
    if (!pool) return a
    const wantGrass = rng() < grassChance
    if (isGrassSid(a.sid) === wantGrass) return a
    const candidates = pool.filter((sid) => isGrassSid(sid) === wantGrass)
    return candidates.length > 0 ? { node: a.node, sid: candidates[Math.floor(rng() * candidates.length)] } : a
  })
}

/** Real per-sid pick bias for RMG obstacle scattering (issue #240 Phase 3) —
 *  flattens `generator_environment_assets.json`'s per-biome tileset ->
 *  obstacle/skirt-group hierarchy (`GameCatalog.rmgEnvironmentAssets`,
 *  already live-read from the user's Core.zip by Phase 0) into one real
 *  `sid -> weight` map per biome: `effectiveWeight(sid) = sum over every
 *  (tileset, group) containing it of tileset.weight * group.weight` — a sid
 *  repeated across multiple tilesets/groups (real, confirmed: e.g.
 *  `hill_small_1` appears in both Grass's `pine_forest` and `mountains`
 *  tilesets) accumulates weight from every one of them, matching how often
 *  it really shows up across the biome's own tileset mix. A
 *  `zone_border`/`filler`-tagged tileset is excluded — confirmed via this
 *  session's own research (`mountains_border` is always weight 0 anyway;
 *  `filler` isn't, but is deliberately never randomly rolled per its own
 *  tag) — real tileset/group weights are themselves relative-only numbers
 *  with no further meaning, so this is the simplest faithful reduction, not
 *  a literal reproduction of the real engine's own tileset-selection
 *  algorithm (unconfirmed — no engine source to check against). Purely
 *  additive: `sampleFuzzyObstacles`/this file's other pool builders are
 *  unaffected unless a caller explicitly passes the result in. */
export function buildFuzzyObstacleWeights(rmgEnvironmentAssets: CatalogEnvironmentBiome[]): Partial<Record<BiomeId, Record<string, number>>> {
  const catalogBiomeToId = new Map<string, BiomeId>(
    ALL_BIOME_IDS.map((id) => [BIOME_ID_TO_CATALOG_BIOME[id], id]),
  )
  const weights: Partial<Record<BiomeId, Record<string, number>>> = {}
  for (const biome of rmgEnvironmentAssets) {
    const biomeId = catalogBiomeToId.get(biome.sid)
    if (!biomeId) continue
    const sidWeights: Record<string, number> = {}
    for (const tileset of biome.tilesets) {
      if (tileset.weight <= 0 || tileset.tags.includes('zone_border') || tileset.tags.includes('filler')) continue
      for (const group of [...tileset.obstacles, ...tileset.skirt]) {
        const sids = Array.isArray(group.sids) ? (group.sids as unknown[]).filter((s): s is string => typeof s === 'string') : []
        const groupWeight = typeof group.weight === 'number' ? group.weight : 0
        if (groupWeight <= 0 || sids.length === 0) continue
        const effective = tileset.weight * groupWeight
        for (const sid of sids) sidWeights[sid] = (sidWeights[sid] ?? 0) + effective
      }
    }
    weights[biomeId] = sidWeights
  }
  return weights
}

/** Weighted pick from `list` using `weights` (real sid -> weight, see
 *  `buildFuzzyObstacleWeights`) when given, falling back to today's uniform
 *  random pick when `weights` is omitted (every existing caller — the Fuzzy
 *  Obstacle brush editor tool) or when every sid in `list` has no real
 *  weight data (an unexpected sid not covered by `rmgEnvironmentAssets`,
 *  e.g. an older Core.zip) — never a silent empty pick either way. */
export function pickWeighted(list: string[], rng: () => number, weights?: Record<string, number>): string {
  if (!weights) return list[Math.floor(rng() * list.length)]
  const total = list.reduce((sum, sid) => sum + (weights[sid] ?? 0), 0)
  if (total <= 0) return list[Math.floor(rng() * list.length)]
  let roll = rng() * total
  for (const sid of list) {
    const w = weights[sid] ?? 0
    if (roll < w) return sid
    roll -= w
  }
  return list[list.length - 1]
}

export interface AnimalPools {
  byBiome: Record<BiomeId, string[]>
  /** `fish` specifically — real maps place it 100% on water tiles despite
   *  its own catalog `biome: Grass` tag (confirmed via a direct survey of
   *  22 real maps/*.map this session), so it's kept out of `byBiome`
   *  entirely and handled by a caller's own water-tile check instead. */
  fish: string[]
  /** Animals with no catalog `biome` at all (the `birds*` family) — real,
   *  not a data gap (confirmed: every OTHER animals.json entry has one). */
  universal: string[]
}

/** Buckets every real `animals` catalog entry (Core/DB/map/objects/
 *  2_animals.json, 33 entries) by its own real per-entry `biome` field —
 *  unlike `environments`, animals genuinely carry this data already (no
 *  denylist/prefix heuristic needed, no man-made/campaign entries to
 *  exclude either). `fish` and the biome-less `birds*` family are split
 *  out separately (see `AnimalPools`'s own field docs). */
export function buildAnimalPools(mapObjects: CatalogMapObject[]): AnimalPools {
  const byBiome = Object.fromEntries(ALL_BIOME_IDS.map((id) => [id, [] as string[]])) as Record<BiomeId, string[]>
  const fish: string[] = []
  const universal: string[] = []
  const biomeIdByCatalogName = new Map<string, BiomeId>(
    ALL_BIOME_IDS.map((id) => [BIOME_ID_TO_CATALOG_BIOME[id], id]),
  )
  for (const obj of mapObjects) {
    if (obj.category !== 'animals') continue
    if (obj.id === 'fish') { fish.push(obj.id); continue }
    if (!obj.biome) { universal.push(obj.id); continue }
    const biomeId = biomeIdByCatalogName.get(obj.biome)
    if (biomeId) byBiome[biomeId].push(obj.id)
  }
  return { byBiome, fish, universal }
}

/**
 * Normalized (0 = stroke center, ~1 = stroke edge) distance for every node
 * in `nodes`, based on the set's own enclosing bounding box — applies
 * uniformly whether `nodes` came from a freehand drag or a Rectangle-mode
 * selection (issue #193 Phase 4), since both are just "a set of nodes" by
 * the time they reach here.
 */
export function computeFuzzyDistances(nodes: number[], sizeX: number): Map<number, number> {
  const distances = new Map<number, number>()
  if (nodes.length === 0) return distances
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  const coords = nodes.map((n) => {
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
    return { n, x, z }
  })
  const centerX = (minX + maxX) / 2
  const centerZ = (minZ + maxZ) / 2
  const halfExtent = Math.max(1, (maxX - minX) / 2, (maxZ - minZ) / 2)
  for (const { n, x, z } of coords) {
    const d = Math.hypot(x - centerX, z - centerZ) / (halfExtent * Math.SQRT2)
    distances.set(n, Math.min(1, d))
  }
  return distances
}

/** The stroke's own enclosing bounding box in tiles — used to gate pool_*
 *  eligibility (see FuzzyObstacleOptions.poolsAllowed). Same node set
 *  computeFuzzyDistances derives its center/extent from, kept as a
 *  separate small helper rather than folded into that function's return
 *  shape so callers that don't care about pool gating are unaffected. */
export function computeStrokeBoundingSize(nodes: number[], sizeX: number): { width: number; height: number } {
  if (nodes.length === 0) return { width: 0, height: 0 }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const n of nodes) {
    const x = n % sizeX
    const z = Math.floor(n / sizeX)
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (z < minZ) minZ = z
    if (z > maxZ) maxZ = z
  }
  return { width: maxX - minX + 1, height: maxZ - minZ + 1 }
}

export interface FuzzyObstacleOptions {
  /** 0-1: chance a plain obstacle pick is a tree from `treesByBiome` instead (the obstacle lists hold no trees: they live in buildTreePools). Unset = never. */
  treeShare?: number
  treesByBiome?: Partial<Record<BiomeId, string[]>>
  /** How strongly obstacle probability drops with distance (0-1). Default
   *  0.7 — even at the furthest edge, a ~15% floor chance of a full
   *  obstacle remains (see pObstacleFloor), matching "not a hard rule." */
  edgeFalloff?: number
  /** Chance any given node pulls from a different biome than its own tile.
   *  0 = always the tile's own biome, 1 = always a different one — the
   *  Trees tool's "biome mix" slider maps directly onto this (see
   *  MapGridSettingsDialog-style popover in MapGridDialog.tsx). */
  crossBiomeChance?: number
  /** Whether a cross-biome pick (see crossBiomeChance) can land on a
   *  visually jarring biome (see COMPATIBLE_BIOME_CLUSTERS/
   *  areBiomesCompatible above) — e.g. Snow decorations scattered onto
   *  Grass, or Lava objects anywhere else. Defaults to true (unrestricted,
   *  today's existing behavior) so a caller that doesn't wire up the
   *  settings switch is unaffected. */
  allowHighContrastBiomes?: boolean
  /** Of every node that gets an obstacle-role placement, the chance it's
   *  specifically a mountain_* entry instead of a regular obstacle (0 =
   *  none, 1 = always) — checked before poolChance (see below), so a high
   *  mountainChance takes priority over a high poolChance on the same
   *  node. Ignored (treated as 0) for a biome with no mountain entries. */
  mountainChance?: number
  /** Of every node that gets an obstacle-role placement, the chance it's
   *  specifically a pool_* entry instead (0 = none/never, up to 1). The
   *  caller decides eligibility (and how high this can go) based on the
   *  stroke's own bounding box — issue #195 follow-up: pools only look
   *  right at 4x4+ tiles; a later follow-up made the required minimum
   *  shrink toward 3x3 as this chance increases (see commitObstacleStroke
   *  in MapGridDialog.tsx). Defaults to 0 (no pools) — a caller that
   *  doesn't measure its stroke gets no pools rather than always getting
   *  them. */
  poolChance?: number
  /** Injectable for deterministic tests; defaults to Math.random. */
  rng?: () => number
  /** Per-node override for `mountainChance` (issue #224 real-data
   *  co-occurrence calibration), called live as this function iterates —
   *  a FUNCTION rather than a precomputed map so a caller can react to
   *  `onDecided` calls from earlier nodes in this SAME batch (see below),
   *  not just to placements that existed before this call started. Absent
   *  entirely for every existing caller (the Fuzzy Obstacle brush editor
   *  tool), so this never changes behavior unless a caller opts in. */
  mountainChanceFor?: (node: number) => number
  /** Nodes where only non-blocking objects (clutter, ground cover) may be picked: the Map Grid selection area's fuzzy edge. */
  walkableOnly?: (node: number) => boolean
  /** Same idea as `mountainChanceFor`, for `poolChance`. */
  poolChanceFor?: (node: number) => number
  /** Called immediately after EVERY node's fate is decided (an addition, or
   *  none) — lets a caller maintain its own live spatial index as this
   *  function iterates, so `mountainChanceFor`/`poolChanceFor` on a LATER
   *  node in this same batch can react to an EARLIER one's real outcome.
   *  Confirmed necessary, not just a nicety: an earlier version without this
   *  (a static per-node map computed once before the whole batch ran) was
   *  verified to produce a much weaker real co-occurrence signal, since
   *  most within-batch neighbors never saw each other's placements at all. */
  onDecided?: (node: number, addition: { sid: string } | undefined) => void
  /** Real per-sid pick weighting (issue #240 Phase 3 — see
   *  `buildFuzzyObstacleWeights`), keyed by the SID'S OWN biome (which may
   *  differ from the node's tile biome after a cross-biome pick above).
   *  Omitted entirely for every existing caller (the Fuzzy Obstacle brush
   *  editor tool), so this never changes behavior unless a caller — RMG's
   *  own zone-decoration.ts — opts in. */
  weights?: Partial<Record<BiomeId, Record<string, number>>>
}

/**
 * Samples one addition (or none) per node in `nodeDistances`. `tileBiome`
 * resolves a node's own committed biome (undefined nodes are skipped — e.g.
 * out-of-bounds or a map with no tilesMap loaded).
 */
export function sampleFuzzyObstacles(
  nodeDistances: Map<number, number>,
  tileBiome: (node: number) => BiomeId | undefined,
  pools: Record<BiomeId, FuzzyObstaclePool>,
  options: FuzzyObstacleOptions = {},
): { node: number; sid: string }[] {
  const { edgeFalloff = 0.7, crossBiomeChance = 0.1, allowHighContrastBiomes = true, mountainChance = 0, poolChance = 0, rng = Math.random, mountainChanceFor, poolChanceFor, walkableOnly, onDecided, weights } = options
  const pObstacleFloor = 0.15
  const additions: { node: number; sid: string }[] = []

  for (const [node, distance] of nodeDistances) {
    const ownBiome = tileBiome(node)
    if (ownBiome === undefined) continue

    let biomeId = ownBiome
    let pool = pools[ownBiome]
    if (rng() < crossBiomeChance) {
      const candidates: { id: BiomeId; pool: FuzzyObstaclePool }[] = []
      for (const id of ALL_BIOME_IDS) {
        if (id === ownBiome) continue
        const candidate = allowHighContrastBiomes ? pools[id] : crossBiomePool(ownBiome, id, pools)
        if (candidate && (candidate.obstacles.length > 0 || candidate.clutter.length > 0)) candidates.push({ id, pool: candidate })
      }
      if (candidates.length > 0) {
        const pick = candidates[Math.floor(rng() * candidates.length)]
        biomeId = pick.id
        pool = pick.pool
      }
    }
    const walkable = walkableOnly?.(node) ?? false
    const hasAnyObstacleRole = !walkable && (pool.obstacles.length > 0 || pool.mountains.length > 0 || pool.pools.length > 0)
    const biomeWeights = weights?.[biomeId]

    let addition: { sid: string } | undefined
    const pObstacle = Math.max(pObstacleFloor, 1 - distance * edgeFalloff)
    if (hasAnyObstacleRole && rng() < pObstacle) {
      // Which obstacle-role sub-type: mountain > pool > regular obstacle,
      // priority-ordered independent rolls (mutually exclusive — a single
      // node holds one placement) — falls through to whichever bucket
      // actually has entries for this biome (e.g. Desert has mountains but
      // never pools_/trees never have mountains at all, per the real
      // catalog — see isMountainDecoration/isTreeDecoration's own comments).
      const effectiveMountainChance = mountainChanceFor?.(node) ?? mountainChance
      const effectivePoolChance = poolChanceFor?.(node) ?? poolChance
      if (pool.mountains.length > 0 && rng() < effectiveMountainChance) {
        addition = { sid: pickWeighted(pool.mountains, rng, biomeWeights) }
      } else if (pool.pools.length > 0 && rng() < effectivePoolChance) {
        addition = { sid: pickWeighted(pool.pools, rng, biomeWeights) }
      } else if (pool.obstacles.length > 0) {
        const trees = options.treesByBiome?.[biomeId] ?? []
        addition = { sid: pickWeighted(trees.length > 0 && rng() < (options.treeShare ?? 0) ? trees : pool.obstacles, rng, biomeWeights) }
      } else if (pool.mountains.length > 0) {
        addition = { sid: pickWeighted(pool.mountains, rng, biomeWeights) }
      } else {
        addition = { sid: pickWeighted(pool.pools, rng, biomeWeights) }
      }
    } else {
      // Not an obstacle this pass — a distance-scaled chance of clutter
      // instead of leaving the tile untouched (the "soft taper" toward edges).
      const pClutter = 0.2 + distance * 0.3
      if (pool.clutter.length > 0 && rng() < pClutter) {
        addition = { sid: pickWeighted(pool.clutter, rng, biomeWeights) }
      } else if (pool.clutter.length === 0 && hasAnyObstacleRole) {
        // Dirt biome's real, sparse case (2 clutter entries in real catalog
        // data) — documented fallback, not a silent degrade: a thin/absent
        // clutter pool still gets an obstacle-role edge at a lower rate
        // rather than nothing at all. Regular obstacles preferred over
        // mountains/pools here — an edge tile is a poor spot for a big
        // mountain or pool feature.
        const fallbackCandidates = pool.obstacles.length > 0 ? pool.obstacles : pool.mountains.length > 0 ? pool.mountains : pool.pools
        if (rng() < pObstacle * 0.5) {
          addition = { sid: pickWeighted(fallbackCandidates, rng, biomeWeights) }
        }
      }
      // else: nothing placed at this node this pass — a real, expected
      // outcome for a fuzzy edge, not a bug.
    }

    if (addition) additions.push({ node, sid: addition.sid })
    onDecided?.(node, addition)
  }
  return additions
}

/**
 * Keeps a drag stroke's preview stable. Each preview used to re-sample every tile of the stroke, so tiles painted earlier changed object whenever the
 * stroke grew. `decided` remembers the outcome per node (a sid, or null for "nothing here"); only nodes not in it are sampled (the caller drops the
 * decided ones from the distances it passes to `sampleFuzzyObstacles`), and the stroke's additions are read back from the map.
 */
export function mergeStrokeDecisions(
  decided: Map<number, string | null>,
  nodes: readonly number[],
  fresh: readonly { node: number; sid: string }[],
): { node: number; sid: string }[] {
  for (const n of nodes) if (!decided.has(n)) decided.set(n, null)
  for (const a of fresh) decided.set(a.node, a.sid)
  const out: { node: number; sid: string }[] = []
  for (const n of nodes) {
    const sid = decided.get(n)
    if (sid) out.push({ node: n, sid })
  }
  return out
}
