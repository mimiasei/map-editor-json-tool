// ─── Small patches of a related biome inside a zone ──────────────────────────
// Beltway and Tale of Two Lands (official, Dec 2026) have 7.7 % and 13.3 % of their neighbouring tile pairs on different biomes, with many 1-2 tile
// specks of Grass, Dirt and Autumn in each other's land; the zone fill with a blended seam gave 3-4 %. Patches stay inside the Grass/Autumn/Dirt
// family: Snow, Lava and Sand objects are isolated to their own biome (biome-isolation.ts), and Deathland zones keep their own look.
import type { BiomeId } from '@/lib/map-grid/terrain-colors'

const PATCH_FAMILY: BiomeId[] = [1, 5, 7]
/** Patches per 1000 tiles of zones whose biome is in the family; about 22 tile pairs each, tuned to reach about 10 % pairs on different biomes. */
export const BIOME_PATCHES_PER_1000_TILES = 28
/** Radius 1, 2 or 3 tiles. */
const RADIUS_WEIGHTS: [number, number][] = [[1, 0.4], [2, 0.4], [3, 0.2]]
/** Player zones stay one biome this close to the start city, so the town's own land is not patched. */
const START_CLEAR_RADIUS = 10

function pickRadius(rng: () => number): number {
  let roll = rng()
  for (const [radius, weight] of RADIUS_WEIGHTS) {
    if (roll < weight) return radius
    roll -= weight
  }
  return 1
}

/** `biomeByNode` with patches painted into it (a copy). `playerAnchors` are the start city tiles. */
export function scatterBiomePatches(
  biomeByNode: ArrayLike<number>, zoneIdByNode: ArrayLike<number>, zoneBiome: Map<number, BiomeId>,
  sizeX: number, sizeZ: number, playerAnchors: number[], rng: () => number,
): number[] {
  const out = Array.from(biomeByNode)
  const candidates: number[] = []
  for (let node = 0; node < out.length; node++) {
    const own = zoneBiome.get(zoneIdByNode[node])
    if (own !== undefined && PATCH_FAMILY.includes(own) && out[node] === own) candidates.push(node)
  }
  const count = Math.round((candidates.length / 1000) * BIOME_PATCHES_PER_1000_TILES)
  for (let i = 0; i < count; i++) {
    const center = candidates[Math.floor(rng() * candidates.length)]
    const zone = zoneIdByNode[center]
    const own = zoneBiome.get(zone) as BiomeId
    const others = PATCH_FAMILY.filter((b) => b !== own)
    const biome = others[Math.floor(rng() * others.length)]
    const cx = center % sizeX
    const cz = Math.floor(center / sizeX)
    if (playerAnchors.some((a) => Math.hypot((a % sizeX) - cx, Math.floor(a / sizeX) - cz) < START_CLEAR_RADIUS)) continue
    const radius = pickRadius(rng)
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx
        const z = cz + dz
        if (x < 0 || z < 0 || x >= sizeX || z >= sizeZ) continue
        const edge = Math.hypot(dx, dz)
        if (edge > radius + 0.4 || (edge > radius - 0.6 && rng() < 0.3)) continue
        const node = z * sizeX + x
        // only the zone's own plain land: a blended seam or a neighbouring zone is left alone
        if (zoneIdByNode[node] === zone && out[node] === own) out[node] = biome
      }
    }
  }
  return out
}
