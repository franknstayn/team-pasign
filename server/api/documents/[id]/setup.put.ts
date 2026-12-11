// Replace signers + fields of a draft document in one go.
interface Body {
  signers: { id?: string; name: string; email: string }[]
  fields: { signerIndex: number; page: number; x: number; y: number; w: number; h: number; type: string }[]
}
const TYPES = ['signature', 'initials', 'date', 'text']

export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const db = await useDb()
  const doc = await db.get('SELECT status, page_count FROM documents WHERE id = ?', [id])
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  if (doc.status !== 'draft') throw createError({ statusCode: 409, statusMessage: 'Document was already sent; fields are locked' })

  const body = await readBody<Body>(event)
  const signers = (body.signers ?? []).map(s => ({ name: String(s.name ?? '').trim(), email: String(s.email ?? '').trim().toLowerCase() }))
  for (const s of signers) {
    if (!s.name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.email)) throw createError({ statusCode: 400, statusMessage: `Signer needs a name and valid email (${s.email || 'empty'})` })
  }
  if (new Set(signers.map(s => s.email)).size !== signers.length) throw createError({ statusCode: 400, statusMessage: 'Each signer email must be unique' })
  for (const f of body.fields ?? []) {
    if (!signers[f.signerIndex]) throw createError({ statusCode: 400, statusMessage: 'Field assigned to unknown signer' })
    if (!TYPES.includes(f.type)) throw createError({ statusCode: 400, statusMessage: `Unknown field type ${f.type}` })
    if (!(f.page >= 1 && f.page <= Number(doc.page_count)) || ![f.x, f.y, f.w, f.h].every(Number.isFinite) || f.w <= 0 || f.h <= 0) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid field position' })
    }
  }

  const ids = signers.map(() => newId())
  await db.batch([
    ['DELETE FROM fields WHERE document_id = ?', [id]],
    ['DELETE FROM signers WHERE document_id = ?', [id]],
    ...signers.map((s, i): [string, unknown[]] => ['INSERT INTO signers (id, document_id, position, name, email) VALUES (?,?,?,?,?)', [ids[i], id, i, s.name, s.email]]),
    ...(body.fields ?? []).map((f): [string, unknown[]] => ['INSERT INTO fields (id, document_id, signer_id, page, x, y, w, h, type) VALUES (?,?,?,?,?,?,?,?,?)',
      [newId(), id, ids[f.signerIndex], f.page, f.x, f.y, f.w, f.h, f.type]])
  ])
  return { ok: true }
})
