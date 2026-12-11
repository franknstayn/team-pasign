export default defineEventHandler(async (event) => {
  const { db, signer, doc } = await signerFromToken(getRouterParam(event, 'token')!)
  if (doc.status !== 'sent') throw createError({ statusCode: 409, statusMessage: 'This document is not open for signing' })
  if (signer.signed_at) return { ok: true, completed: false }
  const open = Number((await db.get('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM fields WHERE signer_id = ? AND filled_at IS NULL', [signer.id]))!.n)
  if (open) throw createError({ statusCode: 400, statusMessage: `Fill all your fields first (${open} left)` })

  await db.run('UPDATE signers SET signed_at = ?, ip = ?, user_agent = ? WHERE id = ?',
    [now(), getRequestIP(event, { xForwardedFor: true }) ?? null, getRequestHeader(event, 'user-agent') ?? null, signer.id])
  await logEvent(doc.id, 'signed', event, signer.id)

  const pending = Number((await db.get('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM signers WHERE document_id = ? AND signed_at IS NULL', [doc.id]))!.n)
  if (pending) return { ok: true, completed: false }
  // Skip if another request already finalized it.
  const fresh = await db.get('SELECT status FROM documents WHERE id = ?', [doc.id])
  if (fresh?.status !== 'sent') return { ok: true, completed: fresh?.status === 'completed' }
  await finalizeDocument(doc.id)
  return { ok: true, completed: true }
})
