// Fireflies on the Map Grid as small glowing dots that drift and twinkle, as in the game's editor (seen in a GME recording of the four colours):
// about ten pin-prick dots per effect, scattered one to two tiles round it, wandering slowly, each fading in and out on its own beat, now and then
// flaring brighter. Each firefly tile owns a few dots; neighbouring tiles overlap into one swarm. Same layer idea as fog-particles.ts.

/** Firefly colours by effect sid; the glow colours are matched by eye to the recording. */
export const FIREFLY_GLOWS: Record<string, readonly [number, number, number]> = {
  fx_fireflies_yellow: [236, 244, 110],
  fx_fireflies_red: [255, 96, 64],
  fx_fireflies_blue: [96, 208, 255],
  fx_fireflies_purple: [186, 140, 255],
}

export function fireflyGlow(sid: string): readonly [number, number, number] | undefined {
  return FIREFLY_GLOWS[sid]
}

export interface FireflyTile {
  x: number
  row: number
  node: number
  glow: readonly [number, number, number]
}

const DOTS_PER_TILE = 9
/** Above this many visible tiles each tile gets three dots, so a map full of fireflies still animates smoothly. */
const DENSE_TILES = 700

export function fireflyResolution(sizeX: number, sizeZ: number): number {
  return Math.max(6, Math.min(16, Math.floor(4096 / Math.max(sizeX, sizeZ, 1))))
}

/** A bright core with a soft halo, in the given colour. */
export function makeFireflySprite(glow: readonly [number, number, number]): HTMLCanvasElement {
  const size = 32
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = size
  const ctx = sprite.getContext('2d')
  if (ctx) {
    const [r, g, b] = glow
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.12, `rgba(${r},${g},${b},0.95)`)
    grad.addColorStop(0.4, `rgba(${r},${g},${b},0.22)`)
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, size, size)
  }
  return sprite
}

function rand(node: number, dot: number, salt: number): number {
  let h = Math.imul(node + 1, 374761393) ^ Math.imul(dot + 1, 668265263) ^ Math.imul(salt + 1, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Draws one frame. `sprites` is keyed by the glow's array identity. `time` is in seconds, `res` the canvas pixels per tile. */
export function drawFireflies(ctx: CanvasRenderingContext2D, sprites: Map<readonly [number, number, number], HTMLCanvasElement>, tiles: readonly FireflyTile[], time: number, res: number): void {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  const dots = tiles.length > DENSE_TILES ? 3 : DOTS_PER_TILE
  for (const tile of tiles) {
    const sprite = sprites.get(tile.glow)
    if (!sprite) continue
    for (let d = 0; d < dots; d++) {
      const home = rand(tile.node, d, 1)
      const homeAngle = home * Math.PI * 2
      const homeReach = 0.15 + rand(tile.node, d, 2) * 1.0
      // Darting: the dot flies to a new random spot every half second or so (eased, so it speeds up and settles), plus a quick jitter on top.
      const pace = 1.2 + rand(tile.node, d, 3) * 1.4
      const t = time * pace + rand(tile.node, d, 4) * 50
      const leg = Math.floor(t)
      const ease = t - leg
      const smooth = ease * ease * (3 - 2 * ease)
      const spotX = (leg: number) => (rand(tile.node, d, 20 + (leg & 255)) - 0.5) * 0.9
      const spotZ = (leg: number) => (rand(tile.node, d, 300 + (leg & 255)) - 0.5) * 0.8
      const jitter = time * 7 + rand(tile.node, d, 9) * 6.28
      const cx = tile.x + 0.5 + Math.cos(homeAngle) * homeReach + spotX(leg) + (spotX(leg + 1) - spotX(leg)) * smooth + Math.sin(jitter) * 0.04
      const cy = tile.row + 0.5 + Math.sin(homeAngle) * homeReach + spotZ(leg) + (spotZ(leg + 1) - spotZ(leg)) * smooth + Math.cos(jitter * 1.3) * 0.04
      // Each dot fades in and out on its own beat; some are dark half the time.
      const beat = 0.5 + 0.5 * Math.sin(time * (1.2 + rand(tile.node, d, 5) * 1.8) + rand(tile.node, d, 6) * 6.28)
      const flare = Math.pow(0.5 + 0.5 * Math.sin(time * 0.35 + rand(tile.node, d, 7) * 6.28), 12)
      const alpha = Math.min(1, beat * beat * 0.9 + flare * 0.6)
      if (alpha < 0.03) continue
      const size = 0.16 + flare * 0.22 + rand(tile.node, d, 8) * 0.06
      ctx.globalAlpha = alpha
      ctx.drawImage(sprite, (cx - size / 2) * res, (cy - size / 2) * res, size * res, size * res)
    }
  }
  ctx.globalAlpha = 1
}
