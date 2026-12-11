export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const db = await useDb()
  const docs = await db.all('SELECT id, title, status, page_count, created_at, sent_at, completed_at, final_sha256 FROM documents ORDER BY created_at DESC')
  const signers = await db.all('SELECT id, document_id, name, email, signed_at FROM signers ORDER BY position')
  return docs.map(d => ({ ...d, signers: signers.filter(s => s.document_id === d.id) }))
})
