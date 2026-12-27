// ─── Roads from the game's own strokes ───────────────────────────────────────
// The game does not paint a road as a band: the materials testRoad (stone) and testRoad2 (dirt) are sprite sheets of six strokes each
// (road_stone_1, road_dirt_1: 1024x512, three columns by two rows, real alpha, strokes drawn upright, three nearly straight and three
// bent), and a road is a chain of those strokes laid between neighbouring road tiles, picked at random, so joints and T-junctions come
// from strokes overlapping. Seen in the game's screenshots of rivers_roads.map: roads connect diagonally too (a chain of corner-touching
// tiles is one smooth road), and a dirt road that meets a stone one blends into it. How the game picks and places the strokes is not
// known (no game code was read); this lays one stroke per connection, which matches those screenshots by eye.

import { useEffect, useState } from 'react'
import { loadLayer } from './terrain-textures'

export type RoadKind = 'dirt' | 'stone'

/** Sheet to read, the colour its strokes average to in the game's top-down screenshots (the sheets are darker than what is drawn), and how much wider than the sheet's stroke the road is drawn (the stone road is broader in the game). */
const SHEETS: Record<RoadKind, { name: string; target: readonly [number, number, number]; width: number }> = {
  dirt: { name: 'road_dirt_1', target: [112, 84, 70], width: 0.65 },
  stone: { name: 'road_stone_1', target: [168, 166, 160], width: 0.65 },
}
const COLUMNS = 3
const ROWS = 2

/** How many tiles one repeat of the cobble texture (512 px, stones of about 50 px) covers, so a stone is about a sixth of the road's width. */
const STONE_FILL_TILES = 1.6

// road_stone's colour is pale grey stones on near-white; its alpha is a height map (stones high, joints low). In the game the joints
// are transparent and the terrain shows through (stated by the user, not read from game data), so alpha is kept as the joints' opacity.
/** Opacity of the joints between the cobbles: 0 = fully transparent (terrain shows through), 1 = the texture's own pale colour. */
const STONE_JOINT_OPACITY = 0.0
// Texture alpha at or below JOINT_ALPHA_FROM is a joint, at or above JOINT_ALPHA_TO a stone, fading between (chosen by eye).
const JOINT_ALPHA_FROM = 100
const JOINT_ALPHA_TO = 180

/** Tiles one repeat of the dirt ground texture covers when it fills a dirt patch (chosen by eye against GME). */
const DIRT_FILL_TILES = 2.4
/** How strongly the dirt texture's light and dark variation shows once recoloured (1 = as in the texture). */
const DIRT_CONTRAST = 1.6

/** Recolours the dirt ground texture to the dirt road's colour, keeping its cracks: each pixel is the road colour scaled by how much lighter or darker it is than the texture's average. */
function bakeDirtFill(rgba: Uint8ClampedArray): void {
  let sum = 0
  const lum = (i: number): number => 0.3 * rgba[i] + 0.59 * rgba[i + 1] + 0.11 * rgba[i + 2]
  for (let i = 0; i < rgba.length; i += 4) sum += lum(i)
  const mean = sum / (rgba.length / 4) || 1
  const [r, g, b] = SHEETS.dirt.target
  for (let i = 0; i < rgba.length; i += 4) {
    const k = Math.max(0.2, 1 + DIRT_CONTRAST * (lum(i) / mean - 1))
    rgba[i] = Math.min(255, r * k)
    rgba[i + 1] = Math.min(255, g * k)
    rgba[i + 2] = Math.min(255, b * k)
    rgba[i + 3] = 255
  }
}

/** Turns the cobble texture's alpha height map into joint transparency (stones stay opaque). */
function bakeStoneJoints(rgba: Uint8ClampedArray): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const t = Math.min(1, Math.max(0, (rgba[i + 3] - JOINT_ALPHA_FROM) / (JOINT_ALPHA_TO - JOINT_ALPHA_FROM)))
    rgba[i + 3] = 255 * (STONE_JOINT_OPACITY + (1 - STONE_JOINT_OPACITY) * t)
  }
}

/** Stroke length as a share of the distance between two road tiles' centres: a little over, so neighbours overlap into one road. */
const OVERLAP = 1.12
/** Half the width of a drawn road, in tiles, by eye from the strokes (the patch ends at this much outside the outermost tile centres). */
const ROAD_HALF_WIDTH = 0.3

export interface RoadStrokes {
  /** Six canvases per kind, each cropped to the stroke's opaque area. */
  strokes: Record<RoadKind, HTMLCanvasElement[]>
  /** Height in sheet pixels of a typical stroke: drawn this tall = one tile long. */
  refHeight: Record<RoadKind, number>
  /** The cobble texture the stone road is filled with (the strokes give its shape), or null when not extracted. */
  stoneFill: HTMLCanvasElement | null
  /** The dirt biome's ground texture (dirt_ground3), recoloured to the dirt road's colour: what a solid block of dirt road is filled with, or null when not extracted. */
  dirtFill: HTMLCanvasElement | null
}

let cached: Promise<RoadStrokes | null> | null = null

async function loadKind(kind: RoadKind): Promise<{ strokes: HTMLCanvasElement[]; refHeight: number } | null> {
  const sheet = await loadLayer(SHEETS[kind].name, true).catch(() => null)
  if (!sheet) return null
  const cw = Math.floor(sheet.width / COLUMNS)
  const ch = Math.floor(sheet.height / ROWS)
  const g = sheet.getContext('2d')
  if (!g) return null
  const strokes: HTMLCanvasElement[] = []
  const heights: number[] = []
  const sum = [0, 0, 0]
  let count = 0
  const cells: { img: ImageData; x0: number; y0: number; x1: number; y1: number }[] = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLUMNS; c++) {
      const img = g.getImageData(c * cw, r * ch, cw, ch)
      let x0 = cw, y0 = ch, x1 = -1, y1 = -1
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const i = (y * cw + x) * 4
          if (img.data[i + 3] < 40) continue
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
          if (img.data[i + 3] > 200) {
            sum[0] += img.data[i]; sum[1] += img.data[i + 1]; sum[2] += img.data[i + 2]; count++
          }
        }
      }
      cells.push({ img, x0, y0, x1, y1 })
    }
  }
  if (count === 0) return null
  const [tr, tg, tb] = SHEETS[kind].target
  const k = [tr / (sum[0] / count), tg / (sum[1] / count), tb / (sum[2] / count)]
  for (const { img, x0, y0, x1, y1 } of cells) {
    if (x1 < 0) continue
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = Math.min(255, img.data[i] * k[0])
      img.data[i + 1] = Math.min(255, img.data[i + 1] * k[1])
      img.data[i + 2] = Math.min(255, img.data[i + 2] * k[2])
    }
    const full = document.createElement('canvas')
    full.width = cw
    full.height = ch
    full.getContext('2d')?.putImageData(img, 0, 0)
    const w = x1 - x0 + 1
    const h = y1 - y0 + 1
    const crop = document.createElement('canvas')
    crop.width = w
    crop.height = h
    crop.getContext('2d')?.drawImage(full, x0, y0, w, h, 0, 0, w, h)
    strokes.push(crop)
    heights.push(h)
  }
  heights.sort((a, b) => a - b)
  return { strokes, refHeight: heights[Math.floor(heights.length / 2)] }
}

/** Both sheets, or null while one is not extracted yet. */
export function loadRoadStrokes(): Promise<RoadStrokes | null> {
  cached ??= Promise.all([loadKind('dirt'), loadKind('stone'), loadLayer('road_stone', true, bakeStoneJoints).catch(() => null), loadLayer('dirt_ground3', false, bakeDirtFill).catch(() => null)]).then(([dirt, stone, stoneFill, dirtFill]) => {
    if (!dirt || !stone) return null
    return {
      stoneFill,
      dirtFill,
      strokes: { dirt: dirt.strokes, stone: stone.strokes },
      refHeight: { dirt: dirt.refHeight, stone: stone.refHeight },
    }
  })
  return cached
}

/** Forget a failed load, so a later extraction is picked up. */
export function resetRoadStrokes(): void {
  cached = null
}

export interface RoadSegment {
  /** Both ends, as tile coordinates (z grows north). */
  ax: number
  az: number
  bx: number
  bz: number
  kind: RoadKind
  variant: number
  flip: boolean
}

function hash(a: number, b: number): number {
  let h = Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 1, 0x85ebca6b)
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return h >>> 0
}

/** The connections to the east, north-east, north and north-west; every pair of road tiles is visited once. */
const FORWARD = [[1, 0], [1, 1], [0, 1], [-1, 1]] as const

/**
 * One segment per pair of connected road tiles. `roadAt` gives 0 (none), 1 (dirt) or 2 (stone). A diagonal link is left out when either
 * tile beside it is a road too, because the two straight links already join those tiles. Stone only where both ends are stone.
 */
export function buildRoadSegments(sizeX: number, sizeZ: number, roadAt: (node: number) => number): RoadSegment[] {
  const out: RoadSegment[] = []
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const here = roadAt(z * sizeX + x)
      if (!here) continue
      FORWARD.forEach(([dx, dz], d) => {
        const nx = x + dx
        const nz = z + dz
        if (nx < 0 || nz < 0 || nx >= sizeX || nz >= sizeZ) return
        const there = roadAt(nz * sizeX + nx)
        if (!there) return
        if (dx !== 0 && dz !== 0 && (roadAt(z * sizeX + nx) || roadAt(nz * sizeX + x))) return
        const h = hash(z * sizeX + x, d)
        out.push({ ax: x, az: z, bx: nx, bz: nz, kind: here === 2 && there === 2 ? 'stone' : 'dirt', variant: h % 6, flip: ((h >>> 8) & 1) === 1 })
      })
    }
  }
  return out
}

/**
 * A tile with a road and no road neighbour at all has no segment; it gets a short stroke of its own, so it still shows.
 */
export function buildLoneRoadTiles(sizeX: number, sizeZ: number, roadAt: (node: number) => number): { x: number; z: number; kind: RoadKind; variant: number }[] {
  const out: { x: number; z: number; kind: RoadKind; variant: number }[] = []
  for (let z = 0; z < sizeZ; z++) {
    for (let x = 0; x < sizeX; x++) {
      const here = roadAt(z * sizeX + x)
      if (!here) continue
      let alone = true
      for (let dz = -1; dz <= 1 && alone; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dz) && x + dx >= 0 && z + dz >= 0 && x + dx < sizeX && z + dz < sizeZ && roadAt((z + dz) * sizeX + x + dx)) { alone = false; break }
        }
      }
      if (alone) out.push({ x, z, kind: here === 2 ? 'stone' : 'dirt', variant: hash(z * sizeX + x, 9) % 6 })
    }
  }
  return out
}

/**
 * Solid blocks of road: every 2x2 group of road tiles with no gap, as its lower-left tile. The game's own editor draws such a block as one paved patch with the
 * cobble/dirt texture instead of a web of lines (seen in GME: a dense lattice and a painted-over cell become a slab, while lines with even a one-tile gap
 * between them stay lines). The patch is the square between the four tile centres grown by the road's half width, so it ends where the road's own outer
 * edge would, not at the tile edge. A block is stone only when all four tiles are.
 */
export function buildFusedRoadTiles(sizeX: number, sizeZ: number, roadAt: (node: number) => number): { x: number; z: number; kind: RoadKind }[] {
  const out: { x: number; z: number; kind: RoadKind }[] = []
  for (let z = 0; z + 1 < sizeZ; z++) for (let x = 0; x + 1 < sizeX; x++) {
    const a = roadAt(z * sizeX + x)
    const b = roadAt(z * sizeX + x + 1)
    const c = roadAt((z + 1) * sizeX + x)
    const d = roadAt((z + 1) * sizeX + x + 1)
    if (a && b && c && d) out.push({ x, z, kind: a === 2 && b === 2 && c === 2 && d === 2 ? 'stone' : 'dirt' })
  }
  return out
}

/** Draw every stroke. `px` = canvas pixels per tile; the canvas row of tile z is sizeZ - 1 - z. */
export function drawRoads(ctx: CanvasRenderingContext2D, assets: RoadStrokes, segments: RoadSegment[], lone: ReturnType<typeof buildLoneRoadTiles>, px: number, sizeZ: number, fused: ReturnType<typeof buildFusedRoadTiles> = []): void {
  ctx.imageSmoothingQuality = 'high'
  const stamp = (ctx: CanvasRenderingContext2D, kind: RoadKind, variant: number, cx: number, cz: number, angle: number, length: number, flip: boolean) => {
    const stroke = assets.strokes[kind][variant % assets.strokes[kind].length]
    const unit = (px * OVERLAP) / assets.refHeight[kind] // canvas pixels per sheet pixel for a stroke one tile long
    ctx.save()
    ctx.translate(cx * px, (sizeZ - 1 - cz + 0.5) * px)
    ctx.rotate(angle)
    if (flip) ctx.scale(-1, 1)
    const wide = stroke.width * unit * SHEETS[kind].width
    ctx.drawImage(stroke, -wide / 2, (-stroke.height * unit * length) / 2, wide, stroke.height * unit * length)
    ctx.restore()
  }
  // The tiles of the blocks (each block is its lower-left tile): strokes between two of them are replaced by the patch.
  const inPatch = new Set<number>()
  for (const f of fused) for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) inPatch.add((f.z + dz) * 65536 + f.x + dx)
  // A solid block of road is one paved patch: its tiles filled with the road texture, the edge almost crisp with slightly rounded corners (as in GME), so the blur is a few pixels.
  const patch = (kind: RoadKind) => {
    const tiles = fused.filter((f) => f.kind === kind)
    if (tiles.length === 0) return
    const fill = kind === 'stone' ? assets.stoneFill : assets.dirtFill
    const layer = document.createElement('canvas')
    layer.width = ctx.canvas.width
    layer.height = ctx.canvas.height
    const lg = layer.getContext('2d')
    if (!lg) return
    const [r, g, b] = SHEETS[kind].target
    // The tiles are drawn sharp and the whole shape is blurred once, so two neighbouring tiles leave no seam.
    const mask = document.createElement('canvas')
    mask.width = layer.width
    mask.height = layer.height
    const mg = mask.getContext('2d')
    if (!mg) return
    mg.fillStyle = `rgb(${r},${g},${b})`
    const grow = ROAD_HALF_WIDTH
    for (const f of tiles) mg.fillRect((f.x + 0.5 - grow) * px, (sizeZ - 1 - f.z - 1 + 0.5 - grow) * px, (1 + 2 * grow) * px, (1 + 2 * grow) * px)
    lg.filter = `blur(${px * 0.04}px)`
    lg.drawImage(mask, 0, 0)
    lg.filter = 'none'
    const pattern = fill ? lg.createPattern(fill, 'repeat') : null
    if (fill && pattern) {
      pattern.setTransform(new DOMMatrix().scale((px * (kind === 'stone' ? STONE_FILL_TILES : DIRT_FILL_TILES)) / fill.width))
      lg.globalCompositeOperation = 'source-in'
      lg.fillStyle = pattern
      lg.fillRect(0, 0, layer.width, layer.height)
    }
    ctx.drawImage(layer, 0, 0)
  }
  const lay = (target: CanvasRenderingContext2D, kind: RoadKind) => {
    for (const s of segments) {
      if (s.kind !== kind) continue
      // Inside a paved patch the strokes between two of its tiles are replaced by the patch itself.
      if (inPatch.has(s.az * 65536 + s.ax) && inPatch.has(s.bz * 65536 + s.bx)) continue
      const dx = s.bx - s.ax
      const dz = s.bz - s.az
      // The strokes are drawn upright; the canvas y axis runs south, so a step to the north (dz = 1) is "up".
      stamp(target, kind, s.variant, (s.ax + s.bx) / 2 + 0.5, (s.az + s.bz) / 2, Math.atan2(dx, dz), Math.hypot(dx, dz), s.flip)
    }
    for (const l of lone) {
      if (l.kind === kind) stamp(target, kind, l.variant, l.x + 0.5, l.z, 0, 0.7, false)
    }
  }
  // Dirt first, so a stone road lies over a dirt one where they meet.
  lay(ctx, 'dirt')
  const fill = assets.stoneFill
  const layer = fill ? document.createElement('canvas') : null
  const lg = layer?.getContext('2d')
  if (!fill || !layer || !lg) {
    lay(ctx, 'stone')
    patch('dirt')
    patch('stone')
    return
  }
  // The stone strokes give the shape; the cobble texture, laid in map space so neighbouring strokes continue it, is what shows.
  layer.width = ctx.canvas.width
  layer.height = ctx.canvas.height
  lg.imageSmoothingQuality = 'high'
  lay(lg, 'stone')
  const pattern = lg.createPattern(fill, 'repeat')
  if (pattern) {
    pattern.setTransform(new DOMMatrix().scale((px * STONE_FILL_TILES) / fill.width))
    lg.globalCompositeOperation = 'source-in'
    lg.globalAlpha = 1
    lg.fillStyle = pattern
    lg.fillRect(0, 0, layer.width, layer.height)
  }
  ctx.drawImage(layer, 0, 0)
  // The paved patches last, over the strokes that run into them.
  patch('dirt')
  patch('stone')
}

/** The stroke sheets once extracted (and again after a new extraction), else null. */
export function useRoadStrokes(): RoadStrokes | null {
  const [assets, setAssets] = useState<RoadStrokes | null>(null)
  useEffect(() => {
    let cancelled = false
    const refresh = () => {
      void loadRoadStrokes().then((a) => {
        if (cancelled) return
        if (a) setAssets(a)
        else resetRoadStrokes()
      })
    }
    refresh()
    window.addEventListener('oe:thumbnails-extracted', refresh)
    return () => {
      cancelled = true
      window.removeEventListener('oe:thumbnails-extracted', refresh)
    }
  }, [])
  return assets
}
