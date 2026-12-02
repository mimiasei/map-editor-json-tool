// ─── A painted image as a map: the colour legend and the reader ───────────────────────────────────────────────────────────────────────────────
// The user paints their world in flat colours (sea, land, desert, ...) and marks each city with a small blob. A legend says what every colour means. This reads
// the image at its own resolution, snaps each pixel to the nearest legend colour, removes anti-aliasing and drawn digits, finds the cities, and scales the result to the map size by
// majority vote (the Map Grid's own image import smooths when it shrinks, which mixes colours that were never in the image). Pure: the caller decodes the image
// (png-decode.ts, or a canvas with colour conversion off) and passes RGBA. Tiles use the map's node order: node = z * size + x, z counted from the bottom, so image row 0 is the top.
//
// Verified on a real hand-painted sample (512x512, 8 colours): 99.4% of its pixels were exact palette colours, the rest anti-aliasing; every colour pair of the default
// legend is at least 112 apart in RGB, so a snap tolerance of 48 never has two answers.

import type { BiomeId } from './terrain-colors'

export type LegendMeaning =
  | { kind: 'water' }
  | { kind: 'biome'; biomeId: BiomeId }
  /** Hints, not terrain: more trees in the zone / a mountain range along these tiles. The ground under them is the default biome. */
  | { kind: 'forest' }
  | { kind: 'mountain' }
  /** A city blob. `owner`: a player number (1-8), `'neutral'`, or null = not chosen (the reading order decides). */
  | { kind: 'city'; owner: number | 'neutral' | null }
  /** A colour that is on the image but means nothing (labels, grid lines): its pixels take their neighbours' colour. */
  | { kind: 'ignore' }

export interface LegendEntry {
  rgb: readonly [number, number, number]
  meaning: LegendMeaning
}

export interface DetailCity {
  node: number
  x: number
  z: number
  /** Pixels in the blob, at image resolution. */
  pixels: number
  /** Index of the legend entry whose colour the blob has. */
  entry: number
  /** A player number (1-8) or `'neutral'`; repeated or unchosen player numbers are filled in reading order (left to right). */
  owner: number | 'neutral'
}

export interface DetailMap {
  size: number
  legend: LegendEntry[]
  /** Per tile: the index of its legend entry. City entries never appear (the city's own pixels take the ground around them). */
  entryOfNode: Uint8Array
  cities: DetailCity[]
  stats: { unmatchedPct: number; speckThresholdPx: number; specksMerged: number; waterPct: number }
}

/** Nearest-colour tolerance (RGB distance). */
export const SNAP_TOLERANCE = 48
/** A city blob needs at least this many pixels; smaller ones are specks. */
export const MIN_CITY_PIXELS = 9
/** A colour goes into a suggested legend when it covers at least this share of the pixels, or is exactly a default-legend colour found in at least
 *  `MIN_CITY_PIXELS` pixels (a city dot is far below the share: 7 dots were 0.11% of the sample). */
const LEGEND_MIN_SHARE = 0.002

/** First guesses at what a colour means: the colours of the sample image the design was checked on, plus colours for player cities 2-8 and neutral cities. */
const DEFAULT_LEGEND: LegendEntry[] = [
  { rgb: [0x00, 0x65, 0xff], meaning: { kind: 'water' } },
  { rgb: [0xc7, 0x79, 0x00], meaning: { kind: 'biome', biomeId: 1 } },
  { rgb: [0xfb, 0xff, 0x00], meaning: { kind: 'biome', biomeId: 2 } },
  { rgb: [0xff, 0xff, 0xff], meaning: { kind: 'biome', biomeId: 4 } },
  { rgb: [0x00, 0x00, 0x00], meaning: { kind: 'biome', biomeId: 6 } },
  { rgb: [0x1f, 0x79, 0x00], meaning: { kind: 'forest' } },
  { rgb: [0x6c, 0x6c, 0x6c], meaning: { kind: 'mountain' } },
  { rgb: [0xf5, 0x00, 0xff], meaning: { kind: 'city', owner: null } },
  ...([[0xff, 0x00, 0x00], [0x00, 0xff, 0xff], [0x80, 0x00, 0xff], [0xff, 0x80, 0xc0], [0x00, 0xff, 0x00], [0x80, 0x00, 0x00], [0x00, 0x80, 0x80]] as const).map(
    (rgb, i): LegendEntry => ({ rgb, meaning: { kind: 'city', owner: i + 2 } })),
  { rgb: [0xa0, 0xff, 0xa0], meaning: { kind: 'city', owner: 'neutral' } },
]

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

/** The colours of an image worth putting in the legend, each with a first guess at its meaning from the default legend (an unrecognised colour is `ignore`). */
export function suggestLegend(width: number, height: number, rgba: Uint8ClampedArray): LegendEntry[] {
  const counts = new Map<number, number>()
  for (let i = 0; i < width * height; i++) {
    const key = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2]
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const out: LegendEntry[] = []
  for (const [key, count] of [...counts].sort((a, b) => b[1] - a[1])) {
    const rgb = [key >> 16, (key >> 8) & 255, key & 255] as const
    const known = DEFAULT_LEGEND.find((d) => distance(d.rgb, rgb) === 0)
    if (count / (width * height) < LEGEND_MIN_SHARE && !(known && count >= MIN_CITY_PIXELS)) continue
    out.push({ rgb, meaning: known?.meaning ?? { kind: 'ignore' } })
  }
  return out
}

/** Connected blobs (4 directions) of the pixels `pick` accepts. */
function blobs(width: number, height: number, pick: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(width * height)
  const out: number[][] = []
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || !pick(start)) continue
    const pixels: number[] = []
    const stack = [start]
    seen[start] = 1
    while (stack.length > 0) {
      const n = stack.pop() as number
      pixels.push(n)
      const x = n % width
      const y = (n - x) / width
      for (const [dx, dy] of N4) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const m = ny * width + nx
        if (!seen[m] && pick(m)) { seen[m] = 1; stack.push(m) }
      }
    }
    out.push(pixels)
  }
  return out
}

const UNSET = 255

/** Gives every `UNSET` pixel the entry of the nearest set one (breadth first). */
function fillUnset(entry: Uint8Array, width: number, height: number): void {
  let frontier: number[] = []
  for (let i = 0; i < entry.length; i++) if (entry[i] !== UNSET) frontier.push(i)
  while (frontier.length > 0) {
    const next: number[] = []
    for (const n of frontier) {
      const x = n % width
      const y = (n - x) / width
      for (const [dx, dy] of N4) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
        const m = ny * width + nx
        if (entry[m] === UNSET) { entry[m] = entry[n]; next.push(m) }
      }
    }
    frontier = next
  }
}

export function readDetailMap(width: number, height: number, rgba: Uint8ClampedArray, legend: LegendEntry[], size: number): DetailMap {
  if (legend.length === 0 || legend.length >= UNSET) throw new Error('The legend needs between 1 and 254 colours')
  const isCity = (e: number) => legend[e].meaning.kind === 'city'
  const entry = new Uint8Array(width * height).fill(UNSET)
  let unmatched = 0
  for (let i = 0; i < width * height; i++) {
    const px = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]]
    let best = -1
    let bestDistance = Infinity
    legend.forEach((l, e) => { const d = distance(px, l.rgb); if (d < bestDistance) { bestDistance = d; best = e } })
    // Far from every colour, or the colour is marked "ignore": the pixel takes its neighbours' entry below.
    if (bestDistance <= SNAP_TOLERANCE && legend[best].meaning.kind !== 'ignore') entry[i] = best
    else unmatched++
  }
  fillUnset(entry, width, height)

  // City blobs at image resolution; their own pixels then take the ground around them.
  const found: { entry: number; x: number; y: number; pixels: number }[] = []
  for (const pixels of blobs(width, height, (i) => isCity(entry[i]))) {
    if (pixels.length >= MIN_CITY_PIXELS) {
      found.push({
        entry: entry[pixels[0]], pixels: pixels.length,
        x: Math.round(pixels.reduce((a, n) => a + (n % width), 0) / pixels.length),
        y: Math.round(pixels.reduce((a, n) => a + Math.floor(n / width), 0) / pixels.length),
      })
    }
    for (const n of pixels) entry[n] = UNSET
  }
  fillUnset(entry, width, height)

  // Specks (anti-aliasing, drawn digits): a blob smaller than the threshold takes the entry that surrounds it most.
  const speckThresholdPx = Math.max(8, Math.round(width * height / 5000))
  let specksMerged = 0
  for (let e = 0; e < legend.length; e++) {
    if (isCity(e)) continue
    for (const pixels of blobs(width, height, (i) => entry[i] === e)) {
      if (pixels.length >= speckThresholdPx) continue
      const votes = new Map<number, number>()
      for (const n of pixels) {
        const x = n % width
        const y = (n - x) / width
        for (const [dx, dy] of N4) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue
          const v = entry[ny * width + nx]
          if (v !== e) votes.set(v, (votes.get(v) ?? 0) + 1)
        }
      }
      const top = [...votes].sort((a, b) => b[1] - a[1])[0]
      if (top) { for (const n of pixels) entry[n] = top[0]; specksMerged++ }
    }
  }

  // Majority-vote downscale, rows flipped.
  const entryOfNode = new Uint8Array(size * size)
  const tally = new Uint16Array(legend.length)
  for (let row = 0; row < size; row++) {
    for (let x = 0; x < size; x++) {
      const x0 = Math.floor(x * width / size)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * width / size))
      const y0 = Math.floor(row * height / size)
      const y1 = Math.max(y0 + 1, Math.floor((row + 1) * height / size))
      tally.fill(0)
      for (let y = y0; y < y1; y++) for (let xx = x0; xx < x1; xx++) tally[entry[y * width + xx]]++
      let top = 0
      for (let e = 1; e < legend.length; e++) if (tally[e] > tally[top]) top = e
      entryOfNode[(size - 1 - row) * size + x] = top
    }
  }

  const cities = found
    .map((c): Omit<DetailCity, 'owner'> => {
      const x = Math.min(size - 1, Math.floor(c.x * size / width))
      const z = size - 1 - Math.min(size - 1, Math.floor(c.y * size / height))
      return { node: z * size + x, x, z, pixels: c.pixels, entry: c.entry }
    })
    .sort((a, b) => a.x - b.x || a.z - b.z)
  const waterTiles = entryOfNode.filter((e) => legend[e].meaning.kind === 'water').length
  return {
    size, legend, entryOfNode, cities: assignOwners(cities, legend),
    stats: { unmatchedPct: +(100 * unmatched / (width * height)).toFixed(2), speckThresholdPx, specksMerged, waterPct: +(100 * waterTiles / (size * size)).toFixed(1) },
  }
}

/** A colour's chosen player number is kept for the first city of that colour; repeated or unchosen ones take the lowest free number in reading order. */
function assignOwners(cities: Omit<DetailCity, 'owner'>[], legend: LegendEntry[]): DetailCity[] {
  const taken = new Set<number>()
  const owners: (number | 'neutral' | null)[] = cities.map((c) => {
    const meaning = legend[c.entry].meaning
    const owner = meaning.kind === 'city' ? meaning.owner : null
    if (owner === 'neutral') return 'neutral'
    if (owner !== null && !taken.has(owner)) { taken.add(owner); return owner }
    return null
  })
  let next = 1
  return cities.map((c, i) => {
    let owner = owners[i]
    if (owner === null) {
      while (taken.has(next)) next++
      owner = next
      taken.add(next)
    }
    return { ...c, owner }
  })
}
