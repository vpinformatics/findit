/** Client-side image optimisation: downscale + re-encode so uploads are small and fast. */
export interface PreparedImage { blob: Blob; previewUrl: string; width: number; height: number; name: string }

export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_INPUT_BYTES = 15 * 1024 * 1024

export async function prepareImage(file: File, maxSide = 1280, quality = 0.82): Promise<PreparedImage> {
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error(`“${file.name}” is not a JPEG, PNG or WebP image.`)
  if (file.size > MAX_INPUT_BYTES) throw new Error(`“${file.name}” is larger than 15 MB.`)
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`“${file.name}” could not be read.`) })
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Image processing is not supported in this browser.')
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h)            // flatten transparency for JPEG
  ctx.drawImage(bitmap, 0, 0, w, h); bitmap.close?.()
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode image.'))), 'image/jpeg', quality))
  return { blob, previewUrl: URL.createObjectURL(blob), width: w, height: h, name: file.name }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(bin)
}
