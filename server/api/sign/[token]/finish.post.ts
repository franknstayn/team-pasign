export default defineEventHandler(async (event) => {
  const { db, signer, doc } = await signerFromToken(getRouterParam(event, 'token')!)
  if (doc.status === 'completed') return { ok: true, completed: true }
  if (doc.status !== 'sent' && doc.status !== 'finalizing') throw createError({ statusCode: 409, statusMessage: 'This document is not open for signing' })

  if (!signer.signed_at) {
    if (doc.status !== 'sent') throw createError({ statusCode: 409, statusMessage: 'This document is not open for signing' })
    const open = Number((await db.get('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM fields WHERE signer_id = ? AND filled_at IS NULL', [signer.id]))!.n)
    if (open) throw createError({ statusCode: 400, statusMessage: `Fill all your fields first (${open} left)` })
    await db.run('UPDATE signers SET signed_at = ?, ip = ?, user_agent = ? WHERE id = ? AND signed_at IS NULL',
      [now(), clientIp(event), getRequestHeader(event, 'user-agent') ?? null, signer.id])
    await logEvent(doc.id, 'signed', event, signer.id)
  }
  // Also reached when this signer already signed: retries a finalization that failed earlier.
  return { ok: true, completed: await tryFinalize(doc.id) }
})
