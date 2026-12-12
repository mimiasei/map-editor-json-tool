// ─── Player cities for the plan's kingdoms on a painted map (AI Map Setup) ────────────────────────────────────────────────────────────────
// A plan says "two kingdoms at war" but a painted map often has no cities yet, and the map generator only places cities for painted ones: the run found no player city for
// the start zones and the map came out with none. Before the map is built, every start zone that no painted player city serves gets one stamped into the painting, where the plan
// puts the zone (`at`, 0 to 1000 across the picture) or, when it gave no position, as far from the other cities as the land allows. The player cities already painted are kept and
// count: the nearest zone takes each, the same pairing `matchPlanToMap` makes after the run. Pure; not played in the game.

import { applyMask, cityRadius, discAt, isPlayerCityCategory, nextPlayerCityCategory } from '@/lib/map-grid/image-fill'
import type { LandWaterMask } from '@/lib/map-grid/image-reduce'
import type { ZonePlan } from './zone-plan'

const WATER_CATEGORY = 1
/** Candidate centres are tried on this pixel grid: fine enough for a city 2.5 tiles across, quick on a 1024 px painting. */
const STEP = 2

export interface AddedCity {
  zoneName: string
  /** Pixel of the painting the city was stamped at. */
  x: number
  y: number
}

export interface PlanCitiesResult {
  layer: Uint8Array
  added: AddedCity[]
  /** Zones that got no city and why, for the log. */
  skipped: string[]
}

export function addPlanCities(args: { layer: Uint8Array; width: number; height: number; mask: LandWaterMask; mapSizeX: number; plan: ZonePlan }): PlanCitiesResult {
  const { width, height, mask, plan } = args
  const layer = args.layer.slice()
  const radius = cityRadius(width, args.mapSizeX)
  const starts = plan.zones.filter((z) => z.role === 'start')
  const out: PlanCitiesResult = { layer, added: [], skipped: [] }

  // The painted player cities (one blob each): where they are.
  const sums = new Map<number, { x: number; y: number; n: number }>()
  for (let i = 0; i < layer.length; i++) {
    const v = layer[i]
    if (!isPlayerCityCategory(v)) continue
    const s = sums.get(v) ?? { x: 0, y: 0, n: 0 }
    s.x += i % width; s.y += Math.floor(i / width); s.n++
    sums.set(v, s)
  }
  const cities = [...sums.values()].map((s) => ({ x: s.x / s.n, y: s.y / s.n }))

  // Which zones a painted city already serves: closest pairs first; a zone with no position takes any city left.
  const served = new Set<number>()
  const usedCity = new Set<number>()
  const pairs: { zone: number; city: number; d: number }[] = []
  starts.forEach((z, zone) => {
    if (!z.at) return
    cities.forEach((c, city) => pairs.push({ zone, city, d: Math.hypot(c.x - (z.at!.x / 1000) * width, c.y - (z.at!.y / 1000) * height) }))
  })
  pairs.sort((a, b) => a.d - b.d)
  for (const p of pairs) {
    if (served.has(p.zone) || usedCity.has(p.city)) continue
    served.add(p.zone); usedCity.add(p.city)
  }
  starts.forEach((z, zone) => {
    if (z.at || served.has(zone)) return
    const free = cities.findIndex((_, i) => !usedCity.has(i))
    if (free >= 0) { served.add(zone); usedCity.add(free) }
  })

  // Land: the reduced picture's tile says land (mask rows run up from the bottom, the painting's rows down from the top), and a sea painted on top is water.
  const isLand = (px: number, py: number): boolean => {
    if (px < 0 || py < 0 || px >= width || py >= height) return false
    const tx = Math.min(mask.sizeX - 1, Math.floor((px * mask.sizeX) / width))
    const tz = mask.sizeZ - 1 - Math.min(mask.sizeZ - 1, Math.floor((py * mask.sizeZ) / height))
    return mask.water[tz * mask.sizeX + tx] === 0 && layer[py * width + px] !== WATER_CATEGORY
  }
  // A whole city blob must fit on land, so one never hangs over the shore.
  const reach = Math.ceil(radius * 1.4)
  const fits = (x: number, y: number): boolean => {
    if (!isLand(x, y)) return false
    for (const [dx, dy] of [[reach, 0], [-reach, 0], [0, reach], [0, -reach], [reach, reach], [-reach, reach], [reach, -reach], [-reach, -reach]]) if (!isLand(x + dx, y + dy)) return false
    return true
  }
  const land: { x: number; y: number }[] = []
  for (let y = reach; y < height - reach; y += STEP) for (let x = reach; x < width - reach; x += STEP) if (fits(x, y)) land.push({ x, y })
  const apart = radius * 5
  const taken = [...cities]
  let centre = { x: width / 2, y: height / 2 }
  if (land.length > 0) centre = { x: land.reduce((s, p) => s + p.x, 0) / land.length, y: land.reduce((s, p) => s + p.y, 0) / land.length }

  starts.forEach((zone, i) => {
    if (served.has(i)) return
    const category = nextPlayerCityCategory(layer)
    if (category === null) { out.skipped.push(`${zone.name}: all 8 player slots already have a city`); return }
    let spot: { x: number; y: number } | null = null
    let best = Infinity
    if (zone.at) {
      // Nearest fitting spot to where the plan puts the zone, not on top of another city.
      const tx = (zone.at.x / 1000) * width
      const ty = (zone.at.y / 1000) * height
      // (on land too small to keep `apart` from the others, the second round takes the nearest fitting spot anyway)
      for (const room of [apart, 0]) {
        for (const p of land) {
          if (taken.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < room)) continue
          const d = Math.hypot(p.x - tx, p.y - ty)
          if (d < best) { best = d; spot = p }
        }
        if (spot) break
      }
    } else {
      // No position: the spot farthest from the cities so far (the first one: farthest from the middle of the land), so the kingdoms start far apart.
      best = -1
      for (const p of land) {
        const d = taken.length === 0 ? Math.hypot(p.x - centre.x, p.y - centre.y) : Math.min(...taken.map((c) => Math.hypot(c.x - p.x, c.y - p.y)))
        if (d > best) { best = d; spot = p }
      }
    }
    if (!spot) { out.skipped.push(`${zone.name}: no land with room for a city`); return }
    applyMask(layer, discAt(width, height, Math.round(spot.x), Math.round(spot.y), radius), category)
    taken.push(spot)
    out.added.push({ zoneName: zone.name, x: Math.round(spot.x), y: Math.round(spot.y) })
  })
  return out
}
