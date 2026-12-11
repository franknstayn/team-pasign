export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const db = await useDb()
  const doc = await db.get('SELECT id, title, status, page_count, original_sha256, final_sha256, created_at, sent_at, completed_at FROM documents WHERE id = ?', [id])
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  const [signers, fields, events] = await Promise.all([
    db.all('SELECT id, name, email, signed_at, (token_hash IS NOT NULL) AS has_link FROM signers WHERE document_id = ? ORDER BY position', [id]),
    db.all('SELECT id, signer_id, page, x, y, w, h, type, (filled_at IS NOT NULL) AS filled FROM fields WHERE document_id = ?', [id]),
    db.all('SELECT e.type, e.at, e.ip, s.name AS who FROM events e LEFT JOIN signers s ON s.id = e.signer_id WHERE e.document_id = ? ORDER BY e.id', [id])
  ])
  return { ...doc, signers, fields, events }
})
