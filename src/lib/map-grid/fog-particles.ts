// Fog on the Map Grid as drifting soft puffs (a small particle system on a 2D canvas) instead of the catalog's flat fog picture.
// Each fog tile owns a few puffs that circle slowly around their tile and breathe in and out; neighbouring tiles overlap into one cloud.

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

/**
 * Smoke: one grey-white cloud per tile, about two tiles wide and a little over one tall (seen in a GME recording with its grid turned on: the
 * cloud reaches well past the tile it stands on, is brightest in the middle and billows slowly). Drawn after drawFog, on the same canvas.
 */
export function drawSmoke(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement, tiles: readonly FogTile[], time: number, res: number): void {
  const puffs = tiles.length > DENSE_TILES ? 2 : 4
  for (const tile of tiles) {
    for (let p = 0; p < puffs; p++) {
      const speed = 0.15 + rand(tile.node, p, 11) * 0.25
      const angle = rand(tile.node, p, 12) * Math.PI * 2 + time * speed * (rand(tile.node, p, 13) < 0.5 ? -1 : 1)
      const reach = 0.1 + rand(tile.node, p, 14) * 0.3
      const cx = tile.x + 0.5 + Math.cos(angle) * reach
      const cy = tile.row + 0.5 + Math.sin(angle) * reach * 0.5
      const billow = 1 + 0.08 * Math.sin(time * 0.5 + rand(tile.node, p, 15) * 6.28)
      const w = (1.7 + rand(tile.node, p, 16) * 0.9) * billow
      const h = w * 0.62
      ctx.globalAlpha = (puffs === 2 ? 0.34 : 0.19) * (0.85 + 0.15 * Math.sin(time * 0.7 + rand(tile.node, p, 17) * 6.28))
      ctx.drawImage(sprite, (cx - w / 2) * res, (cy - h / 2) * res, w * res, h * res)
    }
  }
  ctx.globalAlpha = 1
}
