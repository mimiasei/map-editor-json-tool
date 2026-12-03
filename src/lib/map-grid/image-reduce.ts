// ─── Any picture of a world as land and water ────────────────────────────────────────────────────────────────────────────────────────────────
// The "Map from image" flow starts from an ordinary picture (a hand-painted map, a screenshot, a shaded atlas), not from a fixed palette: the user clicks the sea, and everything that
// is not close to that colour is land. Gradients and noise in the sea are what the tolerance is for; a land colour can be clicked too for a picture whose land is blue-ish (the nearer of
// the two wins). Lakes and islets smaller than a speck (labels, grid lines, anti-aliasing) take what surrounds them, then the mask is shrunk to the map size by majority vote
// (a tie goes to land). Pure: the caller decodes the image (png-decode.ts, or a canvas with colour conversion off) and passes RGBA.
// The image itself is not read for anything else: biomes, forests, mountains and cities are painted afterwards with the editor's tools.

import { downscaleMajority, mergeSpecks, speckThreshold } from './image-raster'

export type Rgb = readonly [number, number, number]

/** How far (RGB distance, 0-441) a pixel may be from a picked sea colour and still be sea. Measured on a synthetic noisy blue gradient: 60 left 15% of the tiles wrong, 80 and above 0.5%; test_map.png is the same from 40 to 120. */
export const DEFAULT_SEA_TOLERANCE = 80

export interface LandWaterOptions {
  /** Colours picked as sea (usually one, a few for a sea with a very different shallow band). At least one. */
  seaColours: readonly Rgb[]
  seaTolerance?: number
  /** Colours picked as land: a pixel that is nearer to one of these than to every sea colour is land, whatever the tolerance says. */
  landColours?: readonly Rgb[]
}

export interface LandWaterMask {
  sizeX: number
  sizeZ: number
  /** Per tile in node order (node = z * sizeX + x, z from the bottom): 1 = water, 0 = land. */
  water: Uint8Array
  stats: { waterPct: number; specksMerged: number; speckThresholdPx: number }
}

const LAND = 0
const WATER = 1

const distance = (r: number, g: number, b: number, c: Rgb) => Math.hypot(r - c[0], g - c[1], b - c[2])

/** A first guess at the sea: the average colour of the most common blue-ish colour bin (16 levels per channel), or of the most common bin on the picture's border when nothing is blue. */
export function suggestSeaColour(width: number, height: number, rgba: Uint8ClampedArray): Rgb {
  const count = new Map<number, number>()
  const sum = new Map<number, [number, number, number]>()
  const add = (i: number, onlyBlue: boolean) => {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]
    if (onlyBlue && !(b > r + 20 && b >= g)) return
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    count.set(key, (count.get(key) ?? 0) + 1)
    const s = sum.get(key) ?? [0, 0, 0]
    s[0] += r; s[1] += g; s[2] += b
    sum.set(key, s)
  }
  for (let i = 0; i < width * height; i++) add(i, true)
  if (count.size === 0) {
    for (let x = 0; x < width; x++) { add(x, false); add((height - 1) * width + x, false) }
    for (let y = 0; y < height; y++) { add(y * width, false); add(y * width + width - 1, false) }
  }
  const [key, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [0, 1]
  const s = sum.get(key) ?? [0, 0, 0]
  return [Math.round(s[0] / n), Math.round(s[1] / n), Math.round(s[2] / n)]
}

export function reduceToLandWater(width: number, height: number, rgba: Uint8ClampedArray, options: LandWaterOptions, sizeX: number, sizeZ: number): LandWaterMask {
  if (options.seaColours.length === 0) throw new Error('Pick at least one sea colour')
  const tolerance = options.seaTolerance ?? DEFAULT_SEA_TOLERANCE
  const lands = options.landColours ?? []
  const cls = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]
    let sea = Infinity
    for (const c of options.seaColours) sea = Math.min(sea, distance(r, g, b, c))
    if (sea > tolerance) continue
    let land = Infinity
    for (const c of lands) land = Math.min(land, distance(r, g, b, c))
    if (sea <= land) cls[i] = WATER
  }
  const threshold = speckThreshold(width, height)
  const specksMerged = mergeSpecks(cls, width, height, 2, threshold)
  const water = downscaleMajority(cls, width, height, sizeX, sizeZ, 2)
  let waterTiles = 0
  for (let i = 0; i < water.length; i++) if (water[i] === WATER) waterTiles++
  return { sizeX, sizeZ, water, stats: { waterPct: +(100 * waterTiles / (sizeX * sizeZ)).toFixed(1), specksMerged, speckThresholdPx: threshold } }
}

export { LAND, WATER }
