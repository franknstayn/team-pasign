// Canvas helpers for signature images. Everything ends up as a transparent, trimmed PNG data URL.

/** Crop a canvas to its non-transparent content (plus padding). Returns null if empty. */
export function trimCanvas(src: HTMLCanvasElement, pad = 6): HTMLCanvasElement | null {
  const ctx = src.getContext('2d', { willReadFrequently: true })!
  const { width, height } = src
  const data = ctx.getImageData(0, 0, width, height).data
  let minX = width, minY = height, maxX = -1, maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 12) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad)
  maxX = Math.min(width - 1, maxX + pad); maxY = Math.min(height - 1, maxY + pad)
  const out = document.createElement('canvas')
  out.width = maxX - minX + 1
  out.height = maxY - minY + 1
  out.getContext('2d')!.drawImage(src, minX, minY, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

/** Make near-white pixels transparent (for photos/scans of a signature on paper). */
export function removeLightBackground(canvas: HTMLCanvasElement, threshold = 200) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!
    if (lum >= threshold) d[i + 3] = 0
    else if (lum > threshold - 40) d[i + 3] = Math.round(d[i + 3]! * (threshold - lum) / 40) // soft edge
  }
  ctx.putImageData(img, 0, 0)
}

export function loadImageFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This file is not an image we can read')) }
    img.src = url
  })
}

/** Draw an image into a canvas no wider than maxW. */
export function imageToCanvas(img: HTMLImageElement, maxW = 1200) {
  const scale = Math.min(1, maxW / img.naturalWidth)
  const c = document.createElement('canvas')
  c.width = Math.round(img.naturalWidth * scale)
  c.height = Math.round(img.naturalHeight * scale)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c
}

export const SCRIPT_FONT = '"Snell Roundhand", "Brush Script MT", "Segoe Script", "Apple Chancery", cursive'

export function renderTyped(text: string, px = 72) {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')!
  ctx.font = `${px}px ${SCRIPT_FONT}`
  c.width = Math.ceil(ctx.measureText(text).width + px)
  c.height = Math.ceil(px * 1.8)
  ctx.font = `${px}px ${SCRIPT_FONT}`
  ctx.fillStyle = '#111827'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, px / 2, c.height / 2)
  return trimCanvas(c)
}
