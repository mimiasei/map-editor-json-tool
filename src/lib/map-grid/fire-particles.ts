// Fire on the Map Grid as a swarm of embers, as in the game's editor (seen in a GME recording): a ragged cloud about a tile and a bit wide, made of
// hundreds of tiny sparks that are yellow-white when they are young, orange, then dull red, rising and flickering, with a few brighter hot spots
// and a faint glow underneath. Each fire tile owns its own embers; drawn on the firefly canvas (same resolution), added together like light.

import { buildLoopSheet, drawLoop, loopFreq, loopTtl, type LoopSheet } from '@/lib/map-grid/vfx-loop'

export function isFireSid(sid: string): boolean {
  return sid === 'fx_map_fire'
}

export interface FireTile {
  x: number
  row: number
  node: number
}

// Values tuned by eye against a GME recording of the fire.
const EMBERS_PER_TILE = 650
/** Drawing budget per frame: with many fire tiles in view each gets fewer embers (never fewer than the minimum), so a map full of fire still animates smoothly. */
const EMBER_BUDGET = 12000
const EMBERS_MIN = 20
const SPREAD_X = 0.8
const SPREAD_Z = 0.45
const RISE_MIN = 0.35
const RISE_MAX = 2.05
const RISE_SPEED = 0.75
const TTL_MIN = 0.5
const TTL_MAX = 7.3
const EMBER_SIZE_MIN = 0.01
const EMBER_SIZE_MAX = 0.09
const EMBER_ALPHA = 0.8
const BRIGHT_SHARE = 0.17
const BRIGHT_SIZE = 0.18
const FLICKER_SPEED = 18
const SWAY_SPEED = 11
const GLOW_ALPHA = 0.36
const GLOW_SIZE = 0.8
/** Where in an ember's life it turns from yellow-white to orange and from orange to red. */
const HOT_END = 0.35
const WARM_END = 0.81

type Rgb = readonly [number, number, number]

export interface FireSprites {
  hot: HTMLCanvasElement
  warm: HTMLCanvasElement
  cool: HTMLCanvasElement
}

const HOT: Rgb = [255, 208, 80]
const WARM: Rgb = [255, 140, 20]
const COOL: Rgb = [230, 70, 15]

function makeSprite([r, g, b]: Rgb): HTMLCanvasElement {
  const size = 32
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const ctx = sprite.getContext('2d')
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    grad.addColorStop(0, `rgba(${r},${g},${b},1)`)
    grad.addColorStop(0.35, `rgba(${r},${g},${b},0.55)`)
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  return sprite
}

let cached: FireSprites | undefined

export function makeFireSprites(): FireSprites {
  cached ??= { hot: makeSprite(HOT), warm: makeSprite(WARM), cool: makeSprite(COOL) }
  return cached
}

function rand(node: number, i: number, salt: number): number {
  let h = Math.imul(node + 1, 374761393) ^ Math.imul(i + 1, 668265263) ^ Math.imul(salt + 1, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** The pre-rendered fire loop: a whole number of sway turns fits (11 rad/s over 14 turns), 15 frames a second cross-faded. */
const FIRE_LOOP_SECONDS = (2 * Math.PI * 14) / SWAY_SPEED
const FIRE_LOOP_FRAMES = 120
/** Variants, up to this sheet resolution; above it one variant keeps the memory down (a sheet is about 40 MB at 96 pixels a tile). */
const FIRE_LOOP_VARIANTS = 2
const FIRE_LOOP_VARIANTS_MAX_RES = 64
/** A frame covers this many tiles, with the fire's centre this far in: the embers rise up to about a tile and a half, so most of the room is above. */
const FIRE_LOOP_W = 3
const FIRE_LOOP_H = 2.8
const FIRE_LOOP_ANCHOR_X = 1.5
const FIRE_LOOP_ANCHOR_Y = 1.8

/** One fire: the glow and the embers. With `period` the lifetimes and wobbles are rounded so everything repeats every `period` seconds. */
function drawFireTile(ctx: CanvasRenderingContext2D, sprites: FireSprites, node: number, cx0: number, cy0: number, time: number, res: number, embers: number, period?: number): void {
  // The glow underneath: a few big soft blobs that flicker.
  for (let g = 0; g < 4; g++) {
    const flick = 0.6 + 0.4 * Math.sin(time * loopFreq(7 + rand(node, g, 90) * 6, period) + rand(node, g, 91) * 6.28)
    const x = cx0 + (rand(node, g, 92) - 0.5) * 0.7
    const y = cy0 + 0.1 + (rand(node, g, 93) - 0.5) * 0.3
    const size = GLOW_SIZE + rand(node, g, 94) * 0.5
    ctx.globalAlpha = GLOW_ALPHA * flick
    ctx.drawImage(sprites.cool, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
  }
  const sway = loopFreq(SWAY_SPEED, period)
  const flickerSpeed = loopFreq(FLICKER_SPEED, period)
  for (let p = 0; p < embers; p++) {
    const rawTtl = TTL_MIN + rand(node, p, 1) * (TTL_MAX - TTL_MIN)
    const ttl = period === undefined ? rawTtl : loopTtl(rawTtl, period)
    const t = time + rand(node, p, 2) * ttl
    const cycle = Math.floor(t / ttl)
    const f = (t - cycle * ttl) / ttl
    const c = period === undefined ? cycle & 1023 : cycle % Math.round(period / ttl)
    // Born low in a wide, lumpy ellipse (two randoms averaged bunch them towards the middle), then rising with a flickering sway.
    const bx = (rand(node, p, 100 + c) + rand(node, p, 2000 + c) - 1) * SPREAD_X
    const by = 0.22 + (rand(node, p, 3000 + c) - 0.5) * SPREAD_Z
    const rise = RISE_MIN + rand(node, p, 3) * (RISE_MAX - RISE_MIN)
    const x = cx0 + bx + Math.sin(time * sway + p * 1.7) * 0.03 * f
    const y = cy0 + by - f * rise * RISE_SPEED
    // Young embers are near white, then orange, then dull red as they die.
    const sprite = f < HOT_END ? sprites.hot : f < WARM_END ? sprites.warm : sprites.cool
    const bright = rand(node, p, 4) < BRIGHT_SHARE
    const size = (bright ? BRIGHT_SIZE : EMBER_SIZE_MIN + rand(node, p, 5) * (EMBER_SIZE_MAX - EMBER_SIZE_MIN)) * (1 - 0.5 * f)
    const flick = 0.7 + 0.3 * Math.sin(time * flickerSpeed + p * 2.3)
    ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * Math.min(1, f * 1.15)) * flick * (bright ? 1 : EMBER_ALPHA))
    ctx.drawImage(sprite, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
  }
}

/** Draws one frame of fire on top of what is on the canvas, ember by ember (heavy). `time` is in seconds, `res` the canvas pixels per tile. */
export function drawFire(ctx: CanvasRenderingContext2D, tiles: readonly FireTile[], time: number, res: number): void {
  if (tiles.length === 0) return
  const sprites = makeFireSprites()
  const embers = Math.max(EMBERS_MIN, Math.min(EMBERS_PER_TILE, Math.floor(EMBER_BUDGET / tiles.length)))
  ctx.globalCompositeOperation = 'lighter'
  for (const tile of tiles) drawFireTile(ctx, sprites, tile.node, tile.x + 0.5, tile.row + 0.5, time, res, embers)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

/** Pre-renders a couple of looping fires (different seeds). `res` is the sheet pixels per tile. */
export function buildFireSheets(res: number): LoopSheet[] {
  const sprites = makeFireSprites()
  const sheets: LoopSheet[] = []
  const variants = res <= FIRE_LOOP_VARIANTS_MAX_RES ? FIRE_LOOP_VARIANTS : 1
  for (let v = 0; v < variants; v++) {
    sheets.push(buildLoopSheet({
      frames: FIRE_LOOP_FRAMES,
      period: FIRE_LOOP_SECONDS,
      blend: true,
      tilesW: FIRE_LOOP_W,
      tilesH: FIRE_LOOP_H,
      anchorX: FIRE_LOOP_ANCHOR_X,
      anchorY: FIRE_LOOP_ANCHOR_Y,
      res,
      render: (ctx, time) => {
        ctx.globalCompositeOperation = 'lighter'
        drawFireTile(ctx, sprites, 700 + v, FIRE_LOOP_ANCHOR_X, FIRE_LOOP_ANCHOR_Y, time, res, EMBERS_PER_TILE, FIRE_LOOP_SECONDS)
        ctx.globalAlpha = 1
      },
    }))
  }
  return sheets
}

/** The same fire from the pre-rendered loops: two image draws a tile, whatever the ember count. */
export function drawFireCached(ctx: CanvasRenderingContext2D, sheets: readonly LoopSheet[], tiles: readonly FireTile[], time: number, res: number): void {
  if (tiles.length === 0) return
  ctx.globalCompositeOperation = 'lighter'
  for (const tile of tiles) {
    const sheet = sheets[Math.floor(rand(tile.node, 0, 77) * sheets.length)]
    drawLoop(ctx, sheet, tile.x + 0.5, tile.row + 0.5, time, rand(tile.node, 0, 78) * FIRE_LOOP_SECONDS, res)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
