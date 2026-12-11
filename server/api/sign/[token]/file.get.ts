export default defineEventHandler(async (event) => {
  const { doc } = await signerFromToken(getRouterParam(event, 'token')!)
  const wantFinal = getQuery(event).which === 'final'
  if (wantFinal && !doc.final_path) throw createError({ statusCode: 404, statusMessage: 'Signed PDF not ready yet' })
  const data = await getFile(wantFinal ? doc.final_path : doc.original_path)
  pdfResponse(event, doc.title, wantFinal)
  return data
})
