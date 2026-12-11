export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const db = await useDb()
  const doc = await db.get('SELECT original_path, final_path FROM documents WHERE id = ?', [id])
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  await db.batch([
    ['DELETE FROM events WHERE document_id = ?', [id]],
    ['DELETE FROM fields WHERE document_id = ?', [id]],
    ['DELETE FROM signers WHERE document_id = ?', [id]],
    ['DELETE FROM documents WHERE id = ?', [id]]
  ])
  await removeFile(doc.original_path)
  if (doc.final_path) await removeFile(doc.final_path)
  return { ok: true }
})
