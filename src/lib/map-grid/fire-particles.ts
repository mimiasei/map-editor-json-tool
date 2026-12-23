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

const EMBERS_PER_TILE = 170
/** Above this many visible fire tiles each tile gets fewer embers, so a map full of fire still animates smoothly. */
const DENSE_TILES = 300
const EMBERS_DENSE = 30

type Rgb = readonly [number, number, number]
const HOT: Rgb = [255, 208, 80]
const WARM: Rgb = [255, 140, 20]
const COOL: Rgb = [230, 70, 15]

export interface FireSprites {
  hot: HTMLCanvasElement
  warm: HTMLCanvasElement
  cool: HTMLCanvasElement
}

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

export function makeFireSprites(): FireSprites {
  return { hot: makeSprite(HOT), warm: makeSprite(WARM), cool: makeSprite(COOL) }
}

function rand(node: number, i: number, salt: number): number {
  let h = Math.imul(node + 1, 374761393) ^ Math.imul(i + 1, 668265263) ^ Math.imul(salt + 1, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Draws one frame of fire on top of what is on the canvas. `time` is in seconds, `res` the canvas pixels per tile. */
export function drawFire(ctx: CanvasRenderingContext2D, sprites: FireSprites, tiles: readonly FireTile[], time: number, res: number): void {
  if (tiles.length === 0) return
  const dense = tiles.length > DENSE_TILES
  const embers = dense ? EMBERS_DENSE : EMBERS_PER_TILE
  ctx.globalCompositeOperation = 'lighter'
  for (const tile of tiles) {
    const cx0 = tile.x + 0.5
    const cy0 = tile.row + 0.5
    // The glow underneath: a few big soft blobs that flicker.
    for (let g = 0; g < 4; g++) {
      const flick = 0.6 + 0.4 * Math.sin(time * (7 + rand(tile.node, g, 90) * 6) + rand(tile.node, g, 91) * 6.28)
      const x = cx0 + (rand(tile.node, g, 92) - 0.5) * 0.7
      const y = cy0 + 0.1 + (rand(tile.node, g, 93) - 0.5) * 0.3
      const size = 0.9 + rand(tile.node, g, 94) * 0.5
      ctx.globalAlpha = 0.32 * flick
      ctx.drawImage(sprites.cool, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
    for (let p = 0; p < embers; p++) {
      const ttl = 0.5 + rand(tile.node, p, 1) * 1.0
      const t = time + rand(tile.node, p, 2) * ttl
      const cycle = Math.floor(t / ttl)
      const f = (t - cycle * ttl) / ttl
      const c = cycle & 1023
      // Born low in a wide, lumpy ellipse (two randoms averaged bunch them towards the middle), then rising with a flickering sway.
      const bx = (rand(tile.node, p, 100 + c) + rand(tile.node, p, 2000 + c) - 1) * 0.8
      const by = 0.22 + (rand(tile.node, p, 3000 + c) - 0.5) * 0.4
      const rise = 0.4 + rand(tile.node, p, 3) * 0.9
      const x = cx0 + bx + Math.sin(time * 5 + p * 1.7) * 0.03 * f
      const y = cy0 + by - f * rise * (0.8 + 0.4 * Math.sin(time * 9 + p))
      // Young embers are near white, then orange, then dull red as they die.
      const sprite = f < 0.3 ? sprites.hot : f < 0.7 ? sprites.warm : sprites.cool
      const bright = rand(tile.node, p, 4) < 0.1
      const size = (bright ? 0.24 : 0.06 + rand(tile.node, p, 5) * 0.09) * (1 - 0.5 * f)
      const flick = 0.7 + 0.3 * Math.sin(time * 18 + p * 2.3)
      ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * Math.min(1, f * 1.15)) * flick * (bright ? 1 : 0.95))
      ctx.drawImage(sprite, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
