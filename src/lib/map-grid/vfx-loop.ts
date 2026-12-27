// Pre-rendered loops for the particle effects that are too heavy to draw live (smoke, fire): one tile's effect is drawn once into a strip of frames
// covering a whole loop, and every tile then costs two image draws per frame (this frame and the next, cross-faded) instead of hundreds.
// The effect code makes its own timing repeat every `period` seconds (see loopTtl and loopFreq) so the last frame runs into the first.

export interface LoopSheet {
  canvas: HTMLCanvasElement
  frames: number
  cols: number
  /** One frame's size in sheet pixels. */
  fw: number
  fh: number
  /** The area one frame covers, in tiles, and where the effect's centre sits in it. */
  tilesW: number
  tilesH: number
  anchorX: number
  anchorY: number
  period: number
  /** Cross-fade neighbouring frames. Only exact for additive drawing: with normal blending the faded pair dips in opacity half way between frames and flickers. */
  blend: boolean
}

/** A lifetime rounded so a whole number of lives fit in the loop. */
export function loopTtl(raw: number, period: number): number {
  return period / Math.max(1, Math.round(period / raw))
}

/** A frequency (radians per second) rounded to a whole number of turns per loop, so a wobble ends the loop where it began. */
export function loopFreq(freq: number, period: number | undefined): number {
  if (period === undefined) return freq
  const turn = (2 * Math.PI) / period
  return Math.max(1, Math.round(freq / turn)) * turn
}

export interface LoopOptions {
  frames: number
  period: number
  /** See LoopSheet.blend. */
  blend: boolean
  tilesW: number
  tilesH: number
  anchorX: number
  anchorY: number
  /** Sheet pixels per tile. */
  res: number
  /** Draws the effect at `time` (0 to period) with one tile being `res` pixels and the effect's centre tile at (anchorX - 0.5, anchorY - 0.5). */
  render: (ctx: CanvasRenderingContext2D, time: number) => void
}

export function buildLoopSheet(o: LoopOptions): LoopSheet {
  const fw = Math.ceil(o.tilesW * o.res)
  const fh = Math.ceil(o.tilesH * o.res)
  const cols = Math.max(1, Math.min(o.frames, Math.floor(8192 / fw)))
  const rows = Math.ceil(o.frames / cols)
  const canvas = document.createElement('canvas')
  canvas.width = cols * fw
  canvas.height = rows * fh
  const ctx = canvas.getContext('2d')
  if (ctx) {
    for (let i = 0; i < o.frames; i++) {
      ctx.save()
      ctx.translate((i % cols) * fw, Math.floor(i / cols) * fh)
      ctx.beginPath()
      ctx.rect(0, 0, fw, fh)
      ctx.clip()
      o.render(ctx, (i / o.frames) * o.period)
      ctx.restore()
    }
  }
  return { canvas, frames: o.frames, cols, fw, fh, tilesW: o.tilesW, tilesH: o.tilesH, anchorX: o.anchorX, anchorY: o.anchorY, period: o.period, blend: o.blend }
}

/** Draws the loop's frame for `time + phase`, cross-faded with the next one, centred on (centreX, centreY) tiles; `res` is the destination pixels per tile. */
export function drawLoop(ctx: CanvasRenderingContext2D, sheet: LoopSheet, centreX: number, centreY: number, time: number, phase: number, res: number): void {
  const t = (((time + phase) % sheet.period) + sheet.period) % sheet.period
  const f = (t / sheet.period) * sheet.frames
  const i = Math.floor(f) % sheet.frames
  const w = f - Math.floor(f)
  const dx = (centreX - sheet.anchorX) * res
  const dy = (centreY - sheet.anchorY) * res
  const dw = sheet.tilesW * res
  const dh = sheet.tilesH * res
  const draw = (frame: number, alpha: number) => {
    ctx.globalAlpha = alpha
    ctx.drawImage(sheet.canvas, (frame % sheet.cols) * sheet.fw, Math.floor(frame / sheet.cols) * sheet.fh, sheet.fw, sheet.fh, dx, dy, dw, dh)
  }
  if (!sheet.blend) {
    draw(i, 1)
    return
  }
  draw(i, 1 - w)
  if (w > 0.01) draw((i + 1) % sheet.frames, w)
}
