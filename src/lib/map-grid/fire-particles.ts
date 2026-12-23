// Fire on the Map Grid as a swarm of embers, as in the game's editor (seen in a GME recording): a ragged cloud about a tile and a bit wide, made of
// hundreds of tiny sparks that are yellow-white when they are young, orange, then dull red, rising and flickering, with a few brighter hot spots
// and a faint glow underneath. Each fire tile owns its own embers; drawn on the firefly canvas (same resolution), added together like light.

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

/** Draws one frame of fire on top of what is on the canvas. `time` is in seconds, `res` the canvas pixels per tile. */
export function drawFire(ctx: CanvasRenderingContext2D, tiles: readonly FireTile[], time: number, res: number): void {
  if (tiles.length === 0) return
  const sprites = makeFireSprites()
  const embers = Math.max(EMBERS_MIN, Math.min(EMBERS_PER_TILE, Math.floor(EMBER_BUDGET / tiles.length)))
  ctx.globalCompositeOperation = 'lighter'
  for (const tile of tiles) {
    const cx0 = tile.x + 0.5
    const cy0 = tile.row + 0.5
    // The glow underneath: a few big soft blobs that flicker.
    for (let g = 0; g < 4; g++) {
      const flick = 0.6 + 0.4 * Math.sin(time * (7 + rand(tile.node, g, 90) * 6) + rand(tile.node, g, 91) * 6.28)
      const x = cx0 + (rand(tile.node, g, 92) - 0.5) * 0.7
      const y = cy0 + 0.1 + (rand(tile.node, g, 93) - 0.5) * 0.3
      const size = GLOW_SIZE + rand(tile.node, g, 94) * 0.5
      ctx.globalAlpha = GLOW_ALPHA * flick
      ctx.drawImage(sprites.cool, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
    for (let p = 0; p < embers; p++) {
      const ttl = TTL_MIN + rand(tile.node, p, 1) * (TTL_MAX - TTL_MIN)
      const t = time + rand(tile.node, p, 2) * ttl
      const cycle = Math.floor(t / ttl)
      const f = (t - cycle * ttl) / ttl
      const c = cycle & 1023
      // Born low in a wide, lumpy ellipse (two randoms averaged bunch them towards the middle), then rising with a flickering sway.
      const bx = (rand(tile.node, p, 100 + c) + rand(tile.node, p, 2000 + c) - 1) * SPREAD_X
      const by = 0.22 + (rand(tile.node, p, 3000 + c) - 0.5) * SPREAD_Z
      const rise = RISE_MIN + rand(tile.node, p, 3) * (RISE_MAX - RISE_MIN)
      const x = cx0 + bx + Math.sin(time * SWAY_SPEED + p * 1.7) * 0.03 * f
      const y = cy0 + by - f * rise * RISE_SPEED
      // Young embers are near white, then orange, then dull red as they die.
      const sprite = f < HOT_END ? sprites.hot : f < WARM_END ? sprites.warm : sprites.cool
      const bright = rand(tile.node, p, 4) < BRIGHT_SHARE
      const size = (bright ? BRIGHT_SIZE : EMBER_SIZE_MIN + rand(tile.node, p, 5) * (EMBER_SIZE_MAX - EMBER_SIZE_MIN)) * (1 - 0.5 * f)
      const flick = 0.7 + 0.3 * Math.sin(time * FLICKER_SPEED + p * 2.3)
      ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * Math.min(1, f * 1.15)) * flick * (bright ? 1 : EMBER_ALPHA))
      ctx.drawImage(sprite, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
