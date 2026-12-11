// ?which=original|final
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const wantFinal = getQuery(event).which === 'final'
  const doc = await (await useDb()).get('SELECT title, original_path, final_path FROM documents WHERE id = ?', [id])
  if (!doc) throw createError({ statusCode: 404, statusMessage: 'Document not found' })
  const key = wantFinal ? doc.final_path : doc.original_path
  if (!key) throw createError({ statusCode: 404, statusMessage: 'Signed PDF not ready yet' })
  const data = await getFile(key)
  pdfResponse(event, doc.title, wantFinal)
  return data
})
