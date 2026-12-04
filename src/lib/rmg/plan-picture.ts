// The picture a map was built from, shrunk and encoded for the text service (it reads pictures, never the original file). Desktop webview only (canvas).

import type { PlanPicture } from '@/lib/text-writer'

/** Gemini reads a picture at a fixed small size anyway; this keeps the upload to a few hundred KB. */
const MAX_SIDE = 1024

/** Reads the picture at `url` (the Map Grid's background image) and returns a JPEG copy with its longest side at most 1024 px. */
export async function pictureFromUrl(url: string): Promise<PlanPicture> {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No 2D canvas available')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!jpeg) throw new Error('The picture could not be encoded')
    const bytes = new Uint8Array(await jpeg.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { mime: 'image/jpeg', data: btoa(binary) }
  } finally {
    bitmap.close()
  }
}
