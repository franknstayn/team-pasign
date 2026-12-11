// Locks the document and issues one shared signing link per signer.
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const db = await useDb()
  const doc = await db.get('SELECT status FROM documents WHERE id = ?', [id])
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  if (doc.status !== 'draft') throw createError({ statusCode: 409, statusMessage: 'Already sent' })
  const signers = await db.all('SELECT id, name, email FROM signers WHERE document_id = ? ORDER BY position', [id])
  if (!signers.length) throw createError({ statusCode: 400, statusMessage: 'Add at least one signer' })
  for (const s of signers) {
    const { n } = (await db.get('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM fields WHERE signer_id = ?', [s.id]))!
    if (!Number(n)) throw createError({ statusCode: 400, statusMessage: `${s.name} has no fields to sign` })
  }
  const base = baseUrl(event)
  const tokens = signers.map(() => newToken())
  await db.batch([
    ...signers.map((s, i): [string, unknown[]] => ['UPDATE signers SET token_hash = ? WHERE id = ?', [sha256(tokens[i]!), s.id]]),
    ["UPDATE documents SET status = 'sent', sent_at = ? WHERE id = ?", [now(), id]]
  ])
  await logEvent(id, 'sent', event)
  return { links: signers.map((s, i) => ({ signerId: s.id, name: s.name, email: s.email, url: `${base}/sign/${tokens[i]}` })) }
})
