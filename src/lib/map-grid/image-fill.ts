// ─── Painting a picture with fills ────────────────────────────────────────────────────────────────────────────────────────────────────────
// For a picture that is not painted in the legend's flat colours (a screenshot, an atlas, a sketch): the user clicks a shape and gives it a meaning (a biome, forest, mountain, a lake or
// sea, a city). A click finds the shape by colour round the click and closes small gaps in its outline, so a coast line with a break in it does not leak into the sea. The result is a layer of
// categories over the picture; `paintedRaster` turns it into the flat-colour raster the legend reader (image-legend.ts) already understands, so everything after is the existing path.
// Pure: the caller decodes the picture and draws the layer.

import type { LegendEntry, LegendMeaning } from './image-legend'
import type { BiomeId } from './terrain-colors'

export type Rgb = readonly [number, number, number]

/** What a fill can mean. `id` indexes the layer (0 = nothing painted). */
export interface PaintCategory {
  id: number
  key: string
  /** The colour the legend reader sees: at least 96 apart from every other category, so snapping never has two answers (a tolerance of 48). */
  legend: Rgb
  meaning: LegendMeaning
}

const biomeCategory = (id: number, key: string, legend: Rgb, biomeId: BiomeId): PaintCategory => ({ id, key, legend, meaning: { kind: 'biome', biomeId } })

/** Sea or lake (the same to the generator: water), the seven ground types, forest and mountain hints, and the cities. The first four ground colours and the others are the legend reader's own defaults. */
export const PAINT_CATEGORIES: PaintCategory[] = [
  { id: 1, key: 'water', legend: [0x00, 0x65, 0xff], meaning: { kind: 'water' } },
  biomeCategory(2, 'biome1', [0xc7, 0x79, 0x00], 1),
  biomeCategory(3, 'biome2', [0xfb, 0xff, 0x00], 2),
  biomeCategory(4, 'biome3', [0x87, 0x96, 0xff], 3),
  biomeCategory(5, 'biome4', [0xff, 0xff, 0xff], 4),
  biomeCategory(6, 'biome5', [0xc3, 0x00, 0x78], 5),
  biomeCategory(7, 'biome6', [0x00, 0x00, 0x00], 6),
  biomeCategory(8, 'biome7', [0x0f, 0x00, 0xa5], 7),
  { id: 9, key: 'forest', legend: [0x1f, 0x79, 0x00], meaning: { kind: 'forest' } },
  { id: 10, key: 'mountain', legend: [0x6c, 0x6c, 0x6c], meaning: { kind: 'mountain' } },
  { id: 11, key: 'city', legend: [0xf5, 0x00, 0xff], meaning: { kind: 'city', owner: null } },
  ...([[0xff, 0x00, 0x00], [0x00, 0xff, 0xff], [0x80, 0x00, 0xff], [0xff, 0x80, 0xc0], [0x00, 0xff, 0x00], [0x80, 0x00, 0x00], [0x00, 0x80, 0x80]] as const).map(
    (legend, i): PaintCategory => ({ id: 12 + i, key: `player${i + 2}`, legend, meaning: { kind: 'city', owner: i + 2 } })),
  { id: 19, key: 'neutral', legend: [0xa0, 0xff, 0xa0], meaning: { kind: 'city', owner: 'neutral' } },
]

/** The legend for the raster `paintedRaster` makes. */
export const paintLegend = (): LegendEntry[] => PAINT_CATEGORIES.map((c) => ({ rgb: c.legend, meaning: c.meaning }))

const distance = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** The mean colour of the 3x3 pixels round (x, y): an anti-aliased or noisy pixel does not become the shape's colour. */
export function seedColour(width: number, height: number, rgba: Uint8ClampedArray, x: number, y: number): Rgb {
  let r = 0, g = 0, b = 0, n = 0
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const px = x + dx, py = y + dy
      if (px < 0 || py < 0 || px >= width || py >= height) continue
      const o = (py * width + px) * 4
      r += rgba[o]; g += rgba[o + 1]; b += rgba[o + 2]; n++
    }
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)]
}

export interface RegionOptions {
  /** How far a pixel's colour may be from the clicked colour (RGB distance). */
  tolerance: number
  /** Gaps in an outline up to this many pixels wide do not let the fill leak (0 = none). */
  gap: number
}

/** The shape under (x, y): 4-connected pixels of the clicked colour, not leaking through gaps of `gap` pixels or less. Returns a mask (1 = in the shape). */
export function regionAt(width: number, height: number, rgba: Uint8ClampedArray, x: number, y: number, options: RegionOptions): Uint8Array {
  const seed = seedColour(width, height, rgba, x, y)
  const total = width * height
  const similar = new Uint8Array(total)
  for (let i = 0; i < total; i++) similar[i] = distance([rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]], seed) <= options.tolerance ? 1 : 0
  const start = y * width + x
  if (!similar[start]) similar[start] = 1

  // The core: similar pixels whose whole (2g+1)-square is similar too. A thin line or a gap narrower than that is not in it, so the flood cannot pass through.
  const g = options.gap
  let core = similar
  if (g > 0) {
    core = erode(similar, width, height, g)
    // A click on a shape too thin for the gap setting still fills what it can: fall back to the plain shape.
    if (!core[start]) { core = similar }
  }
  const flooded = flood(core, width, height, start)
  if (core === similar) return flooded
  // Grow the core back over the similar pixels it was eroded from.
  return dilateWithin(flooded, similar, width, height, g)
}

function erode(mask: Uint8Array, width: number, height: number, r: number): Uint8Array {
  // Separable: a pixel survives when no pixel of the (2r+1)-square round it (clipped at the picture's edge) is outside the mask, checked along rows then columns.
  const rows = new Uint8Array(mask.length)
  const prefix = new Int32Array(Math.max(width, height) + 1)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) prefix[x + 1] = prefix[x] + (mask[y * width + x] ? 0 : 1)
    for (let x = 0; x < width; x++) rows[y * width + x] = prefix[Math.min(width, x + r + 1)] - prefix[Math.max(0, x - r)] === 0 ? 1 : 0
  }
  const out = new Uint8Array(mask.length)
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) prefix[y + 1] = prefix[y] + (rows[y * width + x] ? 0 : 1)
    for (let y = 0; y < height; y++) out[y * width + x] = prefix[Math.min(height, y + r + 1)] - prefix[Math.max(0, y - r)] === 0 ? 1 : 0
  }
  return out
}

function flood(mask: Uint8Array, width: number, height: number, start: number): Uint8Array {
  const out = new Uint8Array(mask.length)
  if (!mask[start]) return out
  const stack = [start]
  out[start] = 1
  while (stack.length) {
    const n = stack.pop()!
    const x = n % width
    const y = (n - x) / width
    if (x > 0 && mask[n - 1] && !out[n - 1]) { out[n - 1] = 1; stack.push(n - 1) }
    if (x < width - 1 && mask[n + 1] && !out[n + 1]) { out[n + 1] = 1; stack.push(n + 1) }
    if (y > 0 && mask[n - width] && !out[n - width]) { out[n - width] = 1; stack.push(n - width) }
    if (y < height - 1 && mask[n + width] && !out[n + width]) { out[n + width] = 1; stack.push(n + width) }
  }
  return out
}

/** Pixels of `limit` within `r` (square) of a pixel of `seed`. */
function dilateWithin(seed: Uint8Array, limit: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const rows = new Uint8Array(seed.length)
  for (let y = 0; y < height; y++) {
    let last = -Infinity
    for (let x = 0; x < width; x++) { if (seed[y * width + x]) last = x; if (x - last <= r) rows[y * width + x] = 1 }
    last = Infinity
    for (let x = width - 1; x >= 0; x--) { if (seed[y * width + x]) last = x; if (last - x <= r) rows[y * width + x] = 1 }
  }
  const out = new Uint8Array(seed.length)
  for (let x = 0; x < width; x++) {
    let last = -Infinity
    for (let y = 0; y < height; y++) { if (rows[y * width + x]) last = y; if (y - last <= r && limit[y * width + x]) out[y * width + x] = 1 }
    last = Infinity
    for (let y = height - 1; y >= 0; y--) { if (rows[y * width + x]) last = y; if (last - y <= r && limit[y * width + x]) out[y * width + x] = 1 }
  }
  return out
}

/** The pixels on the edge of a mask (a pixel of the mask with a 4-neighbour outside it): the traced contour, for drawing. */
export function contourPixels(mask: Uint8Array, width: number, height: number): number[] {
  const out: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const x = i % width
    const y = (i - x) / width
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - width] || !mask[i + width]) out.push(i)
  }
  return out
}

/** A round brush stamp: the pixels within `radius` of (x, y). */
export function discAt(width: number, height: number, x: number, y: number, radius: number): Uint8Array {
  const out = new Uint8Array(width * height)
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = x + dx, py = y + dy
      if (px >= 0 && py >= 0 && px < width && py < height && dx * dx + dy * dy <= radius * radius) out[py * width + px] = 1
    }
  }
  return out
}

/** Put `category` on every pixel of `mask` in `layer` (0 clears). */
export function applyMask(layer: Uint8Array, mask: Uint8Array, category: number): void {
  for (let i = 0; i < mask.length; i++) if (mask[i]) layer[i] = category
}

/**
 * The picture as flat colours for the legend reader, at `sizeX` x `sizeZ` tiles: land and water from the reduced picture (`water`, one per tile, row 0 at the top), the biome under everything
 * unpainted, and the painted layer on top (majority per tile; a city blob keeps any pixel of it so a small one survives the shrinking).
 */
export function paintedRaster(options: {
  layer: Uint8Array
  layerWidth: number
  layerHeight: number
  /** 1 where the reduced picture is water, sizeX x sizeZ, row 0 at the top. */
  water: Uint8Array
  sizeX: number
  sizeZ: number
  /** The ground under land nobody painted. */
  baseBiome: BiomeId
}): Uint8ClampedArray {
  const { layer, layerWidth, layerHeight, water, sizeX, sizeZ } = options
  const base = PAINT_CATEGORIES.find((c) => c.meaning.kind === 'biome' && c.meaning.biomeId === options.baseBiome)!
  const waterCat = PAINT_CATEGORIES[0]
  const cityIds = new Set(PAINT_CATEGORIES.filter((c) => c.meaning.kind === 'city').map((c) => c.id))
  const rgba = new Uint8ClampedArray(sizeX * sizeZ * 4)
  for (let ty = 0; ty < sizeZ; ty++) {
    for (let tx = 0; tx < sizeX; tx++) {
      const x0 = Math.floor((tx * layerWidth) / sizeX), x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * layerWidth) / sizeX))
      const y0 = Math.floor((ty * layerHeight) / sizeZ), y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * layerHeight) / sizeZ))
      const counts = new Map<number, number>()
      let city = 0
      for (let y = y0; y < y1 && y < layerHeight; y++) {
        for (let x = x0; x < x1 && x < layerWidth; x++) {
          const c = layer[y * layerWidth + x]
          if (!c) continue
          counts.set(c, (counts.get(c) ?? 0) + 1)
          if (cityIds.has(c)) city = c
        }
      }
      let top = 0
      let topCount = 0
      for (const [c, n] of counts) if (n > topCount) { top = c; topCount = n }
      // painted more than half of the tile (or a city touching it) decides; the rest is the reduced picture's land or water
      const area = (x1 - x0) * (y1 - y0)
      const pick = city || (topCount * 2 > area ? top : 0)
      const cat = pick ? PAINT_CATEGORIES.find((c) => c.id === pick)! : water[ty * sizeX + tx] ? waterCat : base
      const o = (ty * sizeX + tx) * 4
      rgba[o] = cat.legend[0]; rgba[o + 1] = cat.legend[1]; rgba[o + 2] = cat.legend[2]; rgba[o + 3] = 255
    }
  }
  return rgba
}

/** The picture shrunk (box average) so its longer side is at most `maxPx`; returned as it is when it already fits. Keeps the shape finder quick on a big picture. */
export function shrinkRgba(width: number, height: number, rgba: Uint8ClampedArray, maxPx: number): { width: number; height: number; rgba: Uint8ClampedArray } {
  const scale = Math.max(width, height) / maxPx
  if (scale <= 1) return { width, height, rgba }
  const w = Math.max(1, Math.floor(width / scale))
  const h = Math.max(1, Math.floor(height / scale))
  const out = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * scale), y1 = Math.max(y0 + 1, Math.min(height, Math.floor((y + 1) * scale)))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * scale), x1 = Math.max(x0 + 1, Math.min(width, Math.floor((x + 1) * scale)))
      let r = 0, g = 0, b = 0, a = 0, n = 0
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) { const o = (yy * width + xx) * 4; r += rgba[o]; g += rgba[o + 1]; b += rgba[o + 2]; a += rgba[o + 3]; n++ }
      }
      const o = (y * w + x) * 4
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n
    }
  }
  return { width: w, height: h, rgba: out }
}

// ─── A first guess ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Fills the whole picture at once so the user starts from something to correct. A picture painted in the legend's flat colours (a sample of the design, or one made by hand with them) is read
// exactly. Any other picture is guessed from the colour of each land pixel (green is grass or, when dark, forest; grey is mountain; white is snow; yellow is sand; dark red-brown is dirt or
// autumn; black is lava; purple is deathland) and small round dots of a saturated colour are taken for cities. Land and water are the caller's (the sea picks), so water is never painted here.

import { blobs, mergeSpecks, speckThreshold } from './image-raster'

const CLASSES = 20
const CITY_FIRST = 11
const CITY_NEUTRAL = 19
const PLAYER_COUNT = 8

/** The category of the lowest-numbered player that has no city in `layer` yet (`alsoPlaced` counts as placed too), or null when every player has one.
 *  Neutral cities are unlimited and play no part. */
export function nextPlayerCityCategory(layer: Uint8Array | null, alsoPlaced?: number): number | null {
  const placed = new Set<number>()
  if (layer) for (let i = 0; i < layer.length; i++) { const v = layer[i]; if (v >= CITY_FIRST && v < CITY_FIRST + PLAYER_COUNT) placed.add(v) }
  if (alsoPlaced !== undefined) placed.add(alsoPlaced)
  for (let k = 0; k < PLAYER_COUNT; k++) if (!placed.has(CITY_FIRST + k)) return CITY_FIRST + k
  return null
}

/** The category a city tool starts on: the next free player, else neutral. */
export const cityToolCategory = (layer: Uint8Array | null): number => nextPlayerCityCategory(layer) ?? CITY_NEUTRAL

/** Whether a placed city (a player's or neutral) is at (x, y). */
export const isCityCategory = (id: number): boolean => id >= CITY_FIRST && id <= CITY_NEUTRAL
/** Whether the category is a player's city (not neutral). */
export const isPlayerCityCategory = (id: number): boolean => id >= CITY_FIRST && id < CITY_FIRST + PLAYER_COUNT

/** Removes the city at (x, y): the connected pixels of the same city category go back to nothing. Returns false when there is no city there. */
export function removeCityAt(layer: Uint8Array, width: number, height: number, x: number, y: number): boolean {
  const id = layer[y * width + x]
  if (!isCityCategory(id)) return false
  const stack = [y * width + x]
  layer[stack[0]] = 0
  while (stack.length > 0) {
    const i = stack.pop() as number
    const px = i % width
    const py = (i - px) / width
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nx = px + dx, ny = py + dy
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
      const n = ny * width + nx
      if (layer[n] === id) { layer[n] = 0; stack.push(n) }
    }
  }
  return true
}
/** Share of the land pixels that must sit on a legend colour for the picture to count as painted in the legend. */
const LEGEND_SHARE = 0.7
const LEGEND_TOLERANCE = 48

const categoryOf = (key: string): number => PAINT_CATEGORIES.find((c) => c.key === key)!.id

function hsv(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  let h = 0
  if (d > 0) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, max === 0 ? 0 : d / max, max / 255]
}

/** The category a colour most likely means as ground, forest or mountain, or 0 when it is none of them. */
export function guessCategory(r: number, g: number, b: number): number {
  const [h, s, v] = hsv(r, g, b)
  if (v < 0.2) return categoryOf('biome6')
  if (s < 0.12) return v > 0.85 ? categoryOf('biome4') : categoryOf('mountain')
  if (h >= 70 && h < 170) return v < 0.42 ? categoryOf('forest') : categoryOf('biome1')
  if (h >= 35 && h < 70) return s >= 0.35 && v >= 0.6 ? categoryOf('biome2') : v < 0.55 ? categoryOf('biome7') : categoryOf('biome2')
  if (h >= 10 && h < 35) return v < 0.5 ? categoryOf('biome7') : categoryOf('biome5')
  if (h >= 170 && h < 250) return s < 0.35 && v > 0.8 ? categoryOf('biome4') : 0
  if (h >= 250 && h < 340) return categoryOf('biome3')
  return categoryOf('biome5')
}

export interface AutoFillResult {
  layer: Uint8Array
  /** `legend`: read exactly from the legend's colours; `guess`: from the colours' look. */
  mode: 'legend' | 'guess'
  cities: number
}

export function autoFillLayer(options: {
  width: number
  height: number
  rgba: Uint8ClampedArray
  isWater: (pixel: number) => boolean
  /** The map's width in tiles, for the size of a city blob. */
  mapSizeX: number
}): AutoFillResult {
  const { width, height, rgba, isWater, mapSizeX } = options
  const total = width * height
  const px = (i: number): Rgb => [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]

  // 1. the legend's own colours
  const legendEntry = new Uint8Array(total)
  let land = 0
  let onLegend = 0
  for (let i = 0; i < total; i++) {
    if (isWater(i)) continue
    land++
    const c = px(i)
    for (const cat of PAINT_CATEGORIES) {
      if (cat.meaning.kind === 'water') continue
      if (distance(c, cat.legend) <= LEGEND_TOLERANCE) { legendEntry[i] = cat.id; onLegend++; break }
    }
  }
  if (land > 0 && onLegend / land >= LEGEND_SHARE) {
    const entry = legendEntry
    for (let i = 0; i < total; i++) if (isWater(i)) entry[i] = 1
    mergeSpecks(entry, width, height, CLASSES, speckThreshold(width, height), (e) => PAINT_CATEGORIES.find((c) => c.id === e)?.meaning.kind === 'city')
    const layer = new Uint8Array(total)
    for (let i = 0; i < total; i++) layer[i] = entry[i] === 1 ? 0 : entry[i]
    const cityIds = new Set(PAINT_CATEGORIES.filter((c) => c.meaning.kind === 'city').map((c) => c.id))
    // a city dot of the legend is a few pixels: widen it so it survives the shrinking to tiles
    const cities = blobs(width, height, (i) => cityIds.has(layer[i]))
    const radius = cityRadius(width, mapSizeX)
    let count = 0
    for (const pixels of cities) {
      if (pixels.length < 9) continue
      count++
      const id = layer[pixels[0]]
      const cx = Math.round(pixels.reduce((a, n) => a + (n % width), 0) / pixels.length)
      const cy = Math.round(pixels.reduce((a, n) => a + Math.floor(n / width), 0) / pixels.length)
      applyMask(layer, discAt(width, height, cx, cy, radius), id)
    }
    return { layer, mode: 'legend', cities: count }
  }

  // 2. a guess from the look of each colour
  const entry = new Uint8Array(total)
  for (let i = 0; i < total; i++) {
    if (isWater(i)) { entry[i] = 1; continue }
    const [r, g, b] = px(i)
    entry[i] = guessCategory(r, g, b)
  }
  // dots of a saturated colour that are small, compact and not water: cities
  const marker = (i: number): boolean => {
    if (isWater(i)) return false
    const [, s, v] = hsv(...px(i))
    return s > 0.7 && v > 0.6
  }
  const dots: { x: number; y: number }[] = []
  for (const pixels of blobs(width, height, marker)) {
    if (pixels.length < total * 0.00004 || pixels.length > total * 0.004) continue
    let x0 = width, x1 = 0, y0 = height, y1 = 0, sx = 0, sy = 0
    for (const n of pixels) { const x = n % width, y = Math.floor(n / width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x; sy += y }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    if (pixels.length / (bw * bh) < 0.5 || Math.max(bw, bh) / Math.min(bw, bh) > 2.5) continue
    dots.push({ x: Math.round(sx / pixels.length), y: Math.round(sy / pixels.length) })
    for (const n of pixels) entry[n] = 0
  }
  mergeSpecks(entry, width, height, CLASSES, speckThreshold(width, height))
  const layer = new Uint8Array(total)
  for (let i = 0; i < total; i++) layer[i] = entry[i] === 1 ? 0 : entry[i]
  // the first two dots (left to right) are the players' cities, the rest neutral
  dots.sort((a, b) => a.x - b.x).slice(0, 8).forEach((d, k) => applyMask(layer, discAt(width, height, d.x, d.y, cityRadius(width, mapSizeX)), k < 2 ? CITY_FIRST + k : CITY_NEUTRAL))
  return { layer, mode: 'guess', cities: Math.min(dots.length, 8) }
}

/** A city blob about 2.5 tiles across at the map's size, as the legend reader needs (it drops blobs under 9 tiles' worth of pixels). */
export function cityRadius(imageWidth: number, mapSizeX: number): number {
  return Math.max(3, Math.ceil((2.5 * imageWidth) / mapSizeX))
}
