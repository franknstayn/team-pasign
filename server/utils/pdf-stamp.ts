import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage, type PDFFont } from 'pdf-lib'

export interface StampField {
  page: number // 1-based
  x: number; y: number; w: number; h: number // PDF user-space points, bottom-left origin
  type: 'signature' | 'initials' | 'date' | 'text'
  value: string // base64 PNG for signature/initials, plain text otherwise
}

/**
 * Field rects are stored in unrotated user space (what pdf.js convertToPdfPoint returns).
 * A page with /Rotate r is shown turned r degrees clockwise, so content is drawn turned r
 * degrees counter-clockwise to look upright. u/v are the on-screen "right" and "up" directions
 * expressed in user space; origin is the on-screen bottom-left corner of the rect.
 */
function frame(f: StampField, rotation: number) {
  const { x, y, w, h } = f
  switch (rotation) {
    case 90: return { origin: [x + w, y], u: [0, 1], v: [-1, 0], vw: h, vh: w }
    case 180: return { origin: [x + w, y + h], u: [-1, 0], v: [0, -1], vw: w, vh: h }
    case 270: return { origin: [x, y + h], u: [0, -1], v: [1, 0], vw: h, vh: w }
    default: return { origin: [x, y], u: [1, 0], v: [0, 1], vw: w, vh: h }
  }
}

function at(fr: ReturnType<typeof frame>, a: number, b: number) {
  return { x: fr.origin[0]! + fr.u[0]! * a + fr.v[0]! * b, y: fr.origin[1]! + fr.u[1]! * a + fr.v[1]! * b }
}

export async function pngBytes(dataUrlOrB64: string) {
  const b64 = dataUrlOrB64.replace(/^data:image\/png;base64,/, '')
  return Uint8Array.from(Buffer.from(b64, 'base64'))
}

/** Throws unless the bytes are a PNG that pdf-lib can embed. */
export async function assertValidPng(dataUrl: string, maxBytes = 2 * 1024 * 1024) {
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    throw createError({ statusCode: 400, statusMessage: 'Signature must be a PNG image' })
  }
  const bytes = await pngBytes(dataUrl)
  if (bytes.length > maxBytes) throw createError({ statusCode: 413, statusMessage: 'Signature image is too large (max 2 MB)' })
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (!sig.every((b, i) => bytes[i] === b)) throw createError({ statusCode: 400, statusMessage: 'Not a valid PNG file' })
  try {
    const probe = await PDFDocument.create()
    await probe.embedPng(bytes)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Could not read the PNG image' })
  }
}

/** Standard PDF fonts only cover WinAnsi; swap anything else for '?' so drawText can't throw. */
export function encodable(font: PDFFont, text: string) {
  let out = ''
  for (const ch of text.replace(/[\r\n\t]+/g, ' ')) {
    try { font.encodeText(ch); out += ch } catch { out += '?' }
  }
  return out
}

function drawFieldText(page: PDFPage, font: PDFFont, f: StampField, rotation: number) {
  const fr = frame(f, rotation)
  const size = Math.max(6, Math.min(fr.vh * 0.6, 14))
  let text = encodable(font, f.value)
  while (text.length > 1 && font.widthOfTextAtSize(text, size) > fr.vw - 4) text = text.slice(0, -1)
  const p = at(fr, 2, (fr.vh - size) / 2 + size * 0.2)
  page.drawText(text, { ...p, size, font, color: rgb(0.05, 0.05, 0.2), rotate: degrees(rotation) })
}

export interface AuditInfo {
  title: string
  documentId: string
  originalSha256: string
  completedAt: string
  signers: { name: string; email: string; signedAt: string; ip: string | null; userAgent: string | null }[]
  events: { type: string; at: string; who: string | null; ip: string | null }[]
}

export async function buildFinalPdf(original: Uint8Array, fields: StampField[], audit: AuditInfo) {
  const pdf = await PDFDocument.load(original, { ignoreEncryption: false })
  try { pdf.getForm().flatten() } catch { /* no AcroForm */ }
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const pages = pdf.getPages()

  for (const f of fields) {
    const page = pages[f.page - 1]
    if (!page) continue
    const rotation = ((page.getRotation().angle % 360) + 360) % 360
    if (f.type === 'signature' || f.type === 'initials') {
      const img = await pdf.embedPng(await pngBytes(f.value))
      const fr = frame(f, rotation)
      const scale = Math.min(fr.vw / img.width, fr.vh / img.height)
      const dw = img.width * scale, dh = img.height * scale
      const p = at(fr, (fr.vw - dw) / 2, (fr.vh - dh) / 2)
      page.drawImage(img, { ...p, width: dw, height: dh, rotate: degrees(rotation) })
    } else {
      drawFieldText(page, font, f, rotation)
    }
  }

  // Audit trail page
  let page = pdf.addPage([595.28, 841.89])
  let y = 790
  const line = (text: string, opts: { size?: number; f?: PDFFont; gap?: number } = {}) => {
    const size = opts.size ?? 9
    if (y < 60) { page = pdf.addPage([595.28, 841.89]); y = 790 }
    const fnt = opts.f ?? font
    let t = encodable(fnt, text)
    while (t.length > 1 && fnt.widthOfTextAtSize(t, size) > 495) t = t.slice(0, -1)
    page.drawText(t, { x: 50, y, size, font: fnt, color: rgb(0.1, 0.1, 0.1) })
    y -= opts.gap ?? size + 5
  }
  line('Team PaSign · Signature audit trail', { size: 16, f: bold, gap: 26 })
  line(`Document: ${audit.title}`)
  line(`Document ID: ${audit.documentId}`)
  line(`Original file SHA-256: ${audit.originalSha256}`)
  line(`Completed: ${audit.completedAt}`, { gap: 22 })
  line('Signers', { size: 12, f: bold, gap: 18 })
  for (const s of audit.signers) {
    line(`${s.name} <${s.email}>`, { f: bold })
    line(`Signed at ${s.signedAt}   IP ${s.ip ?? 'unknown'}`)
    line(`Browser: ${s.userAgent ?? 'unknown'}`, { gap: 18 })
  }
  line('Events', { size: 12, f: bold, gap: 18 })
  for (const e of audit.events) line(`${e.at}  ${e.type}${e.who ? `  ${e.who}` : ''}${e.ip ? `  (${e.ip})` : ''}`)
  y -= 14
  line('Signed electronically with an audit trail. This is not a certificate-based (PKCS#7) digital signature.', { size: 8 })

  return await pdf.save()
}
