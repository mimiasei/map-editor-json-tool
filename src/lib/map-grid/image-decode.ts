// ─── Any image file as RGBA ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// For the land/water reducer, which needs the file's own colours: colour conversion is switched off (a colour-managed decode shifts the blues the user is about to click), the same
// as render-core.ts does. Alpha is ignored by the reducer, so premultiplication does not matter for an opaque picture; a transparent corner reads as black.

export interface DecodedImage { width: number; height: number; rgba: Uint8ClampedArray }

/** Pictures above this many pixels are refused: a 64 MP scan would take seconds to reduce and tells the reducer nothing a 4 MP one does not. */
export const MAX_IMAGE_PIXELS = 16_000_000

export async function decodeImageToRgba(buffer: ArrayBuffer): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(new Blob([buffer]), { colorSpaceConversion: 'none' })
  try {
    if (bitmap.width * bitmap.height > MAX_IMAGE_PIXELS) throw new Error(`The picture is too large (${bitmap.width}x${bitmap.height}); use one under ${MAX_IMAGE_PIXELS / 1_000_000} megapixels`)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('No 2D canvas available')
    context.drawImage(bitmap, 0, 0)
    return { width: bitmap.width, height: bitmap.height, rgba: context.getImageData(0, 0, bitmap.width, bitmap.height).data }
  } finally {
    bitmap.close()
  }
}

/** The MIME type for a file name: an <img> with a Blob that has none shows nothing in Tauri's desktop webview (see MapGridDialog's background image history). */
export function imageMimeType(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase()
  return ext === 'png' ? 'image/png' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : ext === 'bmp' ? 'image/bmp' : ''
}
