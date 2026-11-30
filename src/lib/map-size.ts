// ─── Map sizes: a width and a height that depends on it ────────────────────────────────────────────────────────────
// Width is any multiple of 16 from 32 to 512. Height is the width or half of it, so a map is square or 2:1; half of a width only counts when it is itself
// a multiple of 16 and at least 32 (width 128 gives 128 or 64, 64 gives 64 or 32, 48 and 80 only give themselves).

export const MAP_SIZE_MIN = 32
export const MAP_SIZE_MAX = 512
export const MAP_SIZE_STEP = 16

export const MAP_WIDTHS: number[] = Array.from({ length: (MAP_SIZE_MAX - MAP_SIZE_MIN) / MAP_SIZE_STEP + 1 }, (_, i) => MAP_SIZE_MIN + i * MAP_SIZE_STEP)

/** The heights a width allows, biggest first: the width itself, then half of it when that is a valid size. */
export function mapHeightsFor(width: number): number[] {
  const half = width / 2
  return half >= MAP_SIZE_MIN && half % MAP_SIZE_STEP === 0 ? [width, half] : [width]
}

export interface MapSize { sizeX: number; sizeZ: number }

/** Every allowed width and height pair. */
export const MAP_SIZE_PRESETS: MapSize[] = MAP_WIDTHS.flatMap((sizeX) => mapHeightsFor(sizeX).map((sizeZ) => ({ sizeX, sizeZ })))

export function presetKey(p: MapSize): string {
  return `${p.sizeX}x${p.sizeZ}`
}

export const DEFAULT_MAP_SIZE: MapSize = { sizeX: 64, sizeZ: 64 }

/** `"96x48"` as a size, or null for anything that is not an allowed pair (an old saved size, a typo). */
export function parseSizeKey(key: string | undefined): MapSize | null {
  const match = /^(\d+)x(\d+)$/.exec(key ?? '')
  if (!match) return null
  const size = { sizeX: Number(match[1]), sizeZ: Number(match[2]) }
  return MAP_SIZE_PRESETS.some((p) => p.sizeX === size.sizeX && p.sizeZ === size.sizeZ) ? size : null
}

/** A saved size key made valid: an allowed pair stays; one whose width is allowed but whose height is not (an old 64x48) becomes square; anything else is the default. */
export function normalizeSizeKey(key: string | undefined): string {
  const parsed = parseSizeKey(key)
  if (parsed) return presetKey(parsed)
  const width = Number(/^(\d+)x/.exec(key ?? '')?.[1])
  return MAP_WIDTHS.includes(width) ? presetKey({ sizeX: width, sizeZ: width }) : presetKey(DEFAULT_MAP_SIZE)
}

/** The allowed pair nearest in tile area to `(sizeX, sizeZ)`: a loaded template whose size is not allowed lands on something sensible. */
export function closestMapSize(sizeX: number, sizeZ: number): MapSize {
  const target = sizeX * sizeZ
  return MAP_SIZE_PRESETS.reduce((best, p) => (Math.abs(p.sizeX * p.sizeZ - target) < Math.abs(best.sizeX * best.sizeZ - target) ? p : best), MAP_SIZE_PRESETS[0])
}
