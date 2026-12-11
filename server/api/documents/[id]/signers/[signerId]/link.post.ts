// Re-issue a signer link; the old one stops working. Raw tokens are never stored, so this is how a lost link is recovered.
export default defineEventHandler(async (event) => {
  requireAdmin(event)
  const id = getRouterParam(event, 'id')!
  const signerId = getRouterParam(event, 'signerId')!
  const db = await useDb()
  const doc = await db.get('SELECT status FROM documents WHERE id = ?', [id])
  if (doc?.status !== 'sent') throw createError({ statusCode: 409, statusMessage: 'Links exist only while the document is out for signing' })
  const s = await db.get('SELECT id, name, email, signed_at FROM signers WHERE id = ? AND document_id = ?', [signerId, id])
  if (!s) throw createError({ statusCode: 404, statusMessage: 'Signer not found' })
  if (s.signed_at) throw createError({ statusCode: 409, statusMessage: 'This signer has already signed' })
  const token = newToken()
  await db.run('UPDATE signers SET token_hash = ? WHERE id = ?', [sha256(token), s.id])
  await logEvent(id, 'link_reissued', event, s.id)
  return { url: `${baseUrl(event)}/sign/${token}` }
})
