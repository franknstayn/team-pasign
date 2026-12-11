// Client-only pdf.js loader + coordinate helpers shared by the editor and the signer view.
import type { PDFDocumentProxy, PageViewport } from 'pdfjs-dist'

let lib: typeof import('pdfjs-dist') | undefined

export async function loadPdf(url: string): Promise<PDFDocumentProxy> {
  if (!lib) {
    lib = await import('pdfjs-dist')
    const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    lib.GlobalWorkerOptions.workerSrc = worker.default
  }
  return await lib.getDocument({ url, withCredentials: true }).promise
}

export interface PdfRect { x: number; y: number; w: number; h: number } // PDF points, bottom-left origin
export interface ViewRect { left: number; top: number; width: number; height: number } // CSS px on the rendered page

/** Screen rect -> PDF user-space rect. Handles page rotation and CropBox offset via pdf.js. */
export function viewToPdf(vp: PageViewport, r: ViewRect): PdfRect {
  const [x1, y1] = vp.convertToPdfPoint(r.left, r.top) as [number, number]
  const [x2, y2] = vp.convertToPdfPoint(r.left + r.width, r.top + r.height) as [number, number]
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }
}

/** PDF user-space rect -> screen rect. */
export function pdfToView(vp: PageViewport, r: PdfRect): ViewRect {
  const [a, b] = vp.convertToViewportPoint(r.x, r.y) as [number, number]
  const [c, d] = vp.convertToViewportPoint(r.x + r.w, r.y + r.h) as [number, number]
  return { left: Math.min(a, c), top: Math.min(b, d), width: Math.abs(c - a), height: Math.abs(d - b) }
}

export const FIELD_TYPES = [
  { value: 'signature', label: 'Signature', size: [180, 60] },
  { value: 'initials', label: 'Initials', size: [80, 50] },
  { value: 'date', label: 'Date', size: [120, 28] },
  { value: 'text', label: 'Text', size: [180, 28] }
] as const

export const SIGNER_COLORS = ['#6366f1', '#f59e0b', '#10b981', '#ef4444', '#0ea5e9', '#a855f7', '#ec4899', '#84cc16']
