// Admin retry for a document whose signers have all signed but whose signed PDF wasn't produced.
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const doc = await (await useDb()).get('SELECT status FROM documents WHERE id = ?', [id])
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  if (doc.status === 'completed') return { completed: true }
  if (doc.status === 'draft') throw createError({ statusCode: 409, statusMessage: 'Document has not been sent' })
  const completed = await tryFinalize(id)
  if (!completed) throw createError({ statusCode: 409, statusMessage: 'Not everyone has signed yet, or it is being finalized right now' })
  return { completed }
})
