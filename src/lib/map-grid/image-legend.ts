// ─── A painted image as a map: the colour legend and the reader ───────────────────────────────────────────────────────────────────────────────
// The user paints their world in flat colours (sea, land, desert, ...) and marks each city with a small blob. A legend says what every colour means. This reads
// the image at its own resolution, snaps each pixel to the nearest legend colour, removes anti-aliasing and drawn digits, finds the cities, and scales the result to the map size by
// majority vote (the Map Grid's own image import smooths when it shrinks, which mixes colours that were never in the image). Pure: the caller decodes the image
// (png-decode.ts, or a canvas with colour conversion off) and passes RGBA. Tiles use the map's node order: node = z * size + x, z counted from the bottom, so image row 0 is the top.
//
// Verified on a real hand-painted sample (512x512, 8 colours): 99.4% of its pixels were exact palette colours, the rest anti-aliasing; every colour pair of the default
// legend is at least 112 apart in RGB, so a snap tolerance of 48 never has two answers.

import { blobs, downscaleMajority, fillUnset, mergeSpecks, speckThreshold, UNSET } from './image-raster'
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
  /** The map size in tiles (a map need not be square). */
  sizeX: number
  sizeZ: number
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

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

export function readDetailMap(width: number, height: number, rgba: Uint8ClampedArray, legend: LegendEntry[], size: number | { sizeX: number; sizeZ: number }): DetailMap {
  const sizeX = typeof size === 'number' ? size : size.sizeX
  const sizeZ = typeof size === 'number' ? size : size.sizeZ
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
  const threshold = speckThreshold(width, height)
  const specksMerged = mergeSpecks(entry, width, height, legend.length, threshold, isCity)

  const entryOfNode = downscaleMajority(entry, width, height, sizeX, sizeZ, legend.length)

  const cities = found
    .map((c): Omit<DetailCity, 'owner'> => {
      const x = Math.min(sizeX - 1, Math.floor(c.x * sizeX / width))
      const z = sizeZ - 1 - Math.min(sizeZ - 1, Math.floor(c.y * sizeZ / height))
      return { node: z * sizeX + x, x, z, pixels: c.pixels, entry: c.entry }
    })
    .sort((a, b) => a.x - b.x || a.z - b.z)
  const waterTiles = entryOfNode.filter((e) => legend[e].meaning.kind === 'water').length
  return {
    sizeX, sizeZ, legend, entryOfNode, cities: assignOwners(cities, legend),
    stats: { unmatchedPct: +(100 * unmatched / (width * height)).toFixed(2), speckThresholdPx: threshold, specksMerged, waterPct: +(100 * waterTiles / (sizeX * sizeZ)).toFixed(1) },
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
