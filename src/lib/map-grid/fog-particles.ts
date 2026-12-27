// Fog on the Map Grid as drifting soft puffs (a small particle system on a 2D canvas) instead of the catalog's flat fog picture.
// Each fog tile owns a few puffs that circle slowly around their tile and breathe in and out; neighbouring tiles overlap into one cloud.

import { buildLoopSheet, drawLoop, loopTtl, type LoopSheet } from '@/lib/map-grid/vfx-loop'

/** Fog is drawn as particles over the whole patch; smoke (below) is a tighter cloud. Light keeps its picture, fireflies have their own layer. */
export function isFogSid(sid: string): boolean {
  return sid === 'fx_fog'
}

export function isSmokeSid(sid: string): boolean {
  return sid === 'fx_map_smoke'
}

export interface FogTile {
  /** Column and screen row (top-down) of the tile. */
  x: number
  row: number
  node: number
}

// Puffs overlap about ten deep inside a patch, so each is faint: stronger ones piled up into a flat white block.
const PUFFS_PER_TILE = 2
/** Above this many visible fog tiles each tile gets a single puff, so a map full of fog still animates smoothly. */
const DENSE_TILES = 1200

/** Pixels the canvas spends on one tile: fog is soft, so a coarse canvas stretched by CSS looks the same and is cheap. */
export function fogResolution(sizeX: number, sizeZ: number): number {
  return Math.max(2, Math.min(6, Math.floor(2048 / Math.max(sizeX, sizeZ, 1))))
}

/** A soft white-grey blob that fades to nothing at its edge. */
export function makeFogSprite(): HTMLCanvasElement {
  const size = 64
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const ctx = sprite.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(236,240,248,1)')
    g.addColorStop(0.45, 'rgba(226,232,242,0.55)')
    g.addColorStop(1, 'rgba(220,226,238,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return sprite
}

/** A stable pseudo-random number in [0, 1) for a tile, a puff and a purpose, so a puff keeps its character from frame to frame. */
function rand(node: number, puff: number, salt: number): number {
  let h = Math.imul(node + 1, 374761393) ^ Math.imul(puff + 1, 668265263) ^ Math.imul(salt + 1, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Draws one frame. `time` is in seconds, `res` the canvas pixels per tile. */
export function drawFog(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, tiles: readonly FogTile[], time: number, res: number): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  const puffs = tiles.length > DENSE_TILES ? 1 : PUFFS_PER_TILE
  for (const tile of tiles) {
    for (let p = 0; p < puffs; p++) {
      const speed = 0.2 + rand(tile.node, p, 1) * 0.4
      const angle = rand(tile.node, p, 2) * Math.PI * 2 + time * speed * (rand(tile.node, p, 3) < 0.5 ? -1 : 1)
      const reach = 0.35 + rand(tile.node, p, 4) * 0.7
      const cx = tile.x + 0.5 + Math.cos(angle) * reach
      const cy = tile.row + 0.5 + Math.sin(angle * 0.8) * reach * 0.7
      const size = 1.7 + rand(tile.node, p, 5) * 2
      // A slow wave across the map thins the fog in places, so a patch reads as cloud and not as an even sheet.
      const patchy = 0.40 + 0.65 * (0.5 + 0.5 * Math.sin(cx * 0.8 + time * 0.4) * Math.sin(cy * 0.7 - time * 0.33))
      const alpha = (0.18 + 0.05 * Math.sin(time * 0.6 + rand(tile.node, p, 6) * 6.28)) * (puffs === 1 ? 2 : 1) * patchy
      ctx.globalAlpha = alpha
      ctx.drawImage(sprite, (cx - size / 2) * res, (cy - size / 2) * res, size * res, size * res)
    }
  }
  ctx.globalAlpha = 1
}

/** A grey puff, denser in the middle and fading to nothing: smoke is greyer than fog. */
export function makeSmokeSprite(): HTMLCanvasElement {
  const size = 64
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const ctx = sprite.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(159,165,173,1)')
    g.addColorStop(0.5, 'rgba(147,153,163,0.5)')
    g.addColorStop(1, 'rgba(139,145,155,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return sprite
}

const SMOKE_PUFFS = 120
const SMOKE_PUFFS_DENSE = 8
/** Share of puffs that are small stray wisps. All the smoke numbers were tuned by eye against the GME recording. */
const WISP_SHARE = 0.35

/** Seconds the pre-rendered smoke loop lasts, and how many frames it has: as many as are drawn a second (30), because cross-fading normally blended frames makes the smoke pulse. Frames are tiny, so this is cheap. */
const SMOKE_LOOP_SECONDS = 8
const SMOKE_LOOP_FRAMES = 240
const SMOKE_LOOP_VARIANTS = 3
/** The loop's frame covers this many tiles each way round the effect's tile. */
const SMOKE_LOOP_TILES = 7

/**
 * One smoke cloud, as seen in a GME recording with its grid turned on: many small puffs of different sizes, grey, drifting from left to right, each
 * living a random few seconds (fading in and out) before it starts again somewhere else. The cloud spreads well past its tile, is densest in the middle,
 * and its puffs get smaller and fainter towards the edge. With `period` the lifetimes are rounded so everything repeats every `period` seconds.
 */
function drawSmokeCloud(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, node: number, tx: number, row: number, time: number, res: number, puffs: number, alphaScale: number, period?: number): void {
  for (let p = 0; p < puffs; p++) {
    const rawTtl = 1.6 + rand(node, p, 31) * 6.3
    const ttl = period === undefined ? rawTtl : loopTtl(rawTtl, period)
    const t = time + rand(node, p, 32) * ttl
    const cycle = Math.floor(t / ttl)
    const life = period === undefined ? cycle & 1023 : cycle % Math.round(period / ttl)
    const age = t - cycle * ttl
    // Where this life starts: a new random spot each time round, in an ellipse (the recording's cloud is about 2.3 tiles wide and 1.8 tall).
    const ang = rand(node, p, 40 + life) * Math.PI * 2
    const u = rand(node, p, 2000 + life)
    // Some puffs are small wisps that stray further out, which gives the cloud its mottled, ragged edge.
    const wisp = rand(node, p, 35) < WISP_SHARE
    const x = tx + 0.5 + Math.cos(ang) * u * (wisp ? 2.05 : 1.85) + (age - ttl / 2) * (0.1 + rand(node, p, 33) * 0.14) * 0.7
    const y = row + 0.5 + Math.sin(ang) * u * (wisp ? 1.6 : 1.15) + Math.sin(age * 0.9 + p) * 0.03
    const base = wisp ? 0.2 + rand(node, p, 34) * 0.4 : 0.25 + rand(node, p, 34) * 0.8
    const size = base * (1 - 0.35 * u) * (0.9 + 0.2 * age / ttl)
    // Fades in and out over its life; fainter towards the edge, where the cloud thins out into wisps.
    ctx.globalAlpha = Math.max(0, Math.sin(Math.PI * age / ttl) * (wisp ? 0.23 : 0.48 - 0.21 * u) * alphaScale)
    ctx.drawImage(sprite, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
  }
}

/** Draws the smoke puff by puff (heavy: 120 draws a tile). Drawn after drawFog, on the same canvas. */
export function drawSmoke(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, tiles: readonly FogTile[], time: number, res: number): void {
  const dense = tiles.length > DENSE_TILES
  for (const tile of tiles) drawSmokeCloud(ctx, sprite, tile.node, tile.x, tile.row, time, res, dense ? SMOKE_PUFFS_DENSE : SMOKE_PUFFS, dense ? 2.5 : 1)
  ctx.globalAlpha = 1
}

/** Pre-renders a few looping clouds (different seeds, so neighbouring tiles do not look alike). `res` is the canvas pixels per tile. */
export function buildSmokeSheets(sprite: HTMLCanvasElement, res: number): LoopSheet[] {
  const sheets: LoopSheet[] = []
  for (let v = 0; v < SMOKE_LOOP_VARIANTS; v++) {
    sheets.push(buildLoopSheet({
      frames: SMOKE_LOOP_FRAMES,
      period: SMOKE_LOOP_SECONDS,
      blend: false,
      tilesW: SMOKE_LOOP_TILES,
      tilesH: SMOKE_LOOP_TILES,
      anchorX: SMOKE_LOOP_TILES / 2,
      anchorY: SMOKE_LOOP_TILES / 2,
      res,
      render: (ctx, time) => drawSmokeCloud(ctx, sprite, 900 + v, SMOKE_LOOP_TILES / 2 - 0.5, SMOKE_LOOP_TILES / 2 - 0.5, time, res, SMOKE_PUFFS, 1, SMOKE_LOOP_SECONDS),
    }))
  }
  return sheets
}

/** The same smoke from the pre-rendered loops: one image draw a tile, whatever the puff count. */
export function drawSmokeCached(ctx: CanvasRenderingContext2D, sheets: readonly LoopSheet[], tiles: readonly FogTile[], time: number, res: number): void {
  for (const tile of tiles) {
    const sheet = sheets[Math.floor(rand(tile.node, 0, 77) * sheets.length)]
    drawLoop(ctx, sheet, tile.x + 0.5, tile.row + 0.5, time, rand(tile.node, 0, 78) * SMOKE_LOOP_SECONDS, res)
  }
  ctx.globalAlpha = 1
}
