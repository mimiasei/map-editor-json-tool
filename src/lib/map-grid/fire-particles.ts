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

/** TEMPORARY: live-tunable fire values (FireTunePanel). The defaults are the current look; the final values get written in as constants. */
export const FIRE_TUNE = {
  flecks: 30,
  fleckSizeMin: 0.5,
  fleckSizeMax: 1.1,
  fleckAlpha: 0.3,
  fleckThreshold: 0.2,
  fleckGain: 1.5,
  fleckFlipRate: 8,
  embers: 170,
  spreadX: 0.8,
  spreadZ: 0.4,
  riseMin: 0.4,
  riseMax: 1.3,
  riseSpeed: 1,
  ttlMin: 0.5,
  ttlMax: 1.5,
  emberSizeMin: 0.06,
  emberSizeMax: 0.15,
  emberAlpha: 0.95,
  brightShare: 0.1,
  brightSize: 0.24,
  flickerSpeed: 18,
  swaySpeed: 5,
  glowAlpha: 0.32,
  glowSize: 0.9,
  hotEnd: 0.3,
  warmEnd: 0.7,
  hotR: 255, hotG: 208, hotB: 80,
  warmR: 255, warmG: 140, warmB: 20,
  coolR: 230, coolG: 70, coolB: 15,
}
/** Above this many visible fire tiles each tile gets fewer embers, so a map full of fire still animates smoothly. */
const DENSE_TILES = 300
const EMBERS_DENSE = 30

type Rgb = readonly [number, number, number]

export interface FireSprites {
  hot: HTMLCanvasElement
  warm: HTMLCanvasElement
  cool: HTMLCanvasElement
  /** Fleck clouds: [variant][0 hot, 1 warm, 2 cool]. */
  flecks: HTMLCanvasElement[][]
}

const FLECK_VARIANTS = 8
const FLECK_SIZE = 64

function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x + 1013, 374761393) ^ Math.imul(y + 7919, 668265263) ^ Math.imul(seed + 17, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/**
 * Distances to the nearest and second-nearest point of a tiling cellular (Worley) pattern, in cell units. The game's fire material scrolls
 * textures of exactly this kind (`TileNoise_*`: bright veins round dark cells) over a ragged cloud shape; this builds the same pattern in code.
 */
function worley(u: number, v: number, cellsX: number, cellsY: number, seed: number): { f1: number; f2: number; id: number } {
  const px = u * cellsX
  const py = v * cellsY
  const ix = Math.floor(px)
  const iy = Math.floor(py)
  let f1 = 9
  let f2 = 9
  let id = 0
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx
      const cy = iy + dy
      const wx = ((cx % cellsX) + cellsX) % cellsX
      const wy = ((cy % cellsY) + cellsY) % cellsY
      const ex = cx + hash2(wx, wy, seed) - px
      const ey = cy + hash2(wx, wy, seed + 99) - py
      const d = Math.sqrt(ex * ex + ey * ey)
      if (d < f1) { f2 = f1; f1 = d; id = hash2(wx, wy, seed + 7) } else if (d < f2) f2 = d
    }
  }
  return { f1, f2, id }
}

/**
 * One fleck cloud as an intensity map. The game's flame layer multiplies a soft square-ish glow by a scrolling cellular texture (grey cells with
 * bright borders), which breaks the glow into flame tongues; this does the same: the glow times a cellular value, pushed through a threshold. The cells
 * are taller than wide so the tongues point up.
 */
function fleckIntensity(variant: number, threshold: number, gain: number): Float32Array {
  const n = FLECK_SIZE
  const out = new Float32Array(n * n)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n
      const v = y / n
      const edge = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5), Math.hypot(u - 0.5, v - 0.5) * 0.85) * 2
      const mask = Math.min(1, Math.max(0, 1 - edge))
      const cell = worley(u, v, 4, 3, 40 + variant * 7)
      const vein = 1 - Math.min(1, Math.max(0, (cell.f2 - cell.f1) / 0.5))
      const noise = Math.min(1, 0.2 + 0.4 * cell.id + 0.6 * vein)
      out[y * n + x] = Math.min(1, Math.max(0, (noise * gain - threshold) / (1 - threshold)) * Math.sqrt(mask) * mask * 1.6)
    }
  }
  return out
}

function tint(intensity: Float32Array, [r, g, b]: Rgb): HTMLCanvasElement {
  const n = FLECK_SIZE
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const img = ctx.createImageData(n, n)
    for (let i = 0; i < n * n; i++) {
      img.data[i * 4] = r
      img.data[i * 4 + 1] = g
      img.data[i * 4 + 2] = b
      img.data[i * 4 + 3] = Math.round(255 * intensity[i])
    }
    ctx.putImageData(img, 0, 0)
  }
  return canvas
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

function makeFlecks(colours: Rgb[]): HTMLCanvasElement[][] {
  const out: HTMLCanvasElement[][] = []
  for (let v = 0; v < FLECK_VARIANTS; v++) {
    const intensity = fleckIntensity(v, FIRE_TUNE.fleckThreshold, FIRE_TUNE.fleckGain)
    out.push(colours.map((c) => tint(intensity, c)))
  }
  return out
}

let cached: { key: string; sprites: FireSprites } | undefined

/** The three ember sprites, rebuilt only when a tuned colour changes. */
export function makeFireSprites(): FireSprites {
  const T = FIRE_TUNE
  const key = [T.fleckThreshold, T.fleckGain, T.hotR, T.hotG, T.hotB, T.warmR, T.warmG, T.warmB, T.coolR, T.coolG, T.coolB].join()
  if (cached?.key !== key) cached = { key, sprites: { hot: makeSprite([T.hotR, T.hotG, T.hotB]), warm: makeSprite([T.warmR, T.warmG, T.warmB]), cool: makeSprite([T.coolR, T.coolG, T.coolB]), flecks: makeFlecks([[T.hotR, T.hotG, T.hotB], [T.warmR, T.warmG, T.warmB], [T.coolR, T.coolG, T.coolB]]) } }
  return cached.sprites
}

function rand(node: number, i: number, salt: number): number {
  let h = Math.imul(node + 1, 374761393) ^ Math.imul(i + 1, 668265263) ^ Math.imul(salt + 1, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Draws one frame of fire on top of what is on the canvas. `time` is in seconds, `res` the canvas pixels per tile. */
export function drawFire(ctx: CanvasRenderingContext2D, tiles: readonly FireTile[], time: number, res: number): void {
  if (tiles.length === 0) return
  const T = FIRE_TUNE
  const sprites = makeFireSprites()
  const dense = tiles.length > DENSE_TILES
  const embers = dense ? EMBERS_DENSE : Math.round(T.embers)
  const flecks = dense ? 8 : Math.round(T.flecks)
  ctx.globalCompositeOperation = 'lighter'
  for (const tile of tiles) {
    const cx0 = tile.x + 0.5
    const cy0 = tile.row + 0.5
    // The glow underneath: a few big soft blobs that flicker.
    for (let g = 0; g < 4; g++) {
      const flick = 0.6 + 0.4 * Math.sin(time * (7 + rand(tile.node, g, 90) * 6) + rand(tile.node, g, 91) * 6.28)
      const x = cx0 + (rand(tile.node, g, 92) - 0.5) * 0.7
      const y = cy0 + 0.1 + (rand(tile.node, g, 93) - 0.5) * 0.3
      const size = T.glowSize + rand(tile.node, g, 94) * 0.5
      ctx.globalAlpha = T.glowAlpha * flick
      ctx.drawImage(sprites.cool, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
    // Fleck clouds: ragged blobs of glowing veins that rise and die like the embers, flipping between variants so they seethe.
    for (let p = 0; p < flecks; p++) {
      const ttl = T.ttlMin + rand(tile.node, p, 201) * Math.max(0.05, T.ttlMax - T.ttlMin)
      const t = time + rand(tile.node, p, 202) * ttl
      const cycle = Math.floor(t / ttl)
      const f = (t - cycle * ttl) / ttl
      const c = cycle & 1023
      const bx = (rand(tile.node, p, 400 + c) + rand(tile.node, p, 2400 + c) - 1) * T.spreadX
      const by = 0.2 + (rand(tile.node, p, 3400 + c) - 0.5) * T.spreadZ
      const rise = T.riseMin + rand(tile.node, p, 203) * (T.riseMax - T.riseMin)
      const x = cx0 + bx
      const y = cy0 + by - f * rise * T.riseSpeed
      const colour = f < T.hotEnd ? 0 : f < T.warmEnd ? 1 : 2
      const variant = (Math.floor(time * T.fleckFlipRate + rand(tile.node, p, 204) * 8) + p * 3) & (FLECK_VARIANTS - 1)
      const size = (T.fleckSizeMin + rand(tile.node, p, 205) * (T.fleckSizeMax - T.fleckSizeMin)) * (1 - 0.4 * f)
      ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * Math.min(1, f * 1.1)) * T.fleckAlpha)
      ctx.drawImage(sprites.flecks[variant][colour], (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
    for (let p = 0; p < embers; p++) {
      const ttl = T.ttlMin + rand(tile.node, p, 1) * Math.max(0.05, T.ttlMax - T.ttlMin)
      const t = time + rand(tile.node, p, 2) * ttl
      const cycle = Math.floor(t / ttl)
      const f = (t - cycle * ttl) / ttl
      const c = cycle & 1023
      // Born low in a wide, lumpy ellipse (two randoms averaged bunch them towards the middle), then rising with a flickering sway.
      const bx = (rand(tile.node, p, 100 + c) + rand(tile.node, p, 2000 + c) - 1) * T.spreadX
      const by = 0.22 + (rand(tile.node, p, 3000 + c) - 0.5) * T.spreadZ
      const rise = T.riseMin + rand(tile.node, p, 3) * (T.riseMax - T.riseMin)
      const x = cx0 + bx + Math.sin(time * T.swaySpeed + p * 1.7) * 0.03 * f
      const y = cy0 + by - f * rise * T.riseSpeed
      // Young embers are near white, then orange, then dull red as they die.
      const sprite = f < T.hotEnd ? sprites.hot : f < T.warmEnd ? sprites.warm : sprites.cool
      const bright = rand(tile.node, p, 4) < T.brightShare
      const size = (bright ? T.brightSize : T.emberSizeMin + rand(tile.node, p, 5) * (T.emberSizeMax - T.emberSizeMin)) * (1 - 0.5 * f)
      const flick = 0.7 + 0.3 * Math.sin(time * T.flickerSpeed + p * 2.3)
      ctx.globalAlpha = Math.min(1, Math.sin(Math.PI * Math.min(1, f * 1.15)) * flick * (bright ? 1 : T.emberAlpha))
      ctx.drawImage(sprite, (x - size / 2) * res, (y - size / 2) * res, size * res, size * res)
    }
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
