// Building the signed PDF. Only one request may do it at a time (claimed with a conditional UPDATE),
// and a failed or killed attempt can be retried: the claim expires after FINALIZE_STALE_MS.
const FINALIZE_STALE_MS = 2 * 60_000

/** Finalizes the document if everyone has signed. Returns true once the document is completed. */
export async function tryFinalize(id: string): Promise<boolean> {
  const db = await useDb()
  const pending = Number((await db.get('SELECT CAST(COUNT(*) AS INTEGER) AS n FROM signers WHERE document_id = ? AND signed_at IS NULL', [id]))!.n)
  if (pending) return false

  const staleBefore = new Date(Date.now() - FINALIZE_STALE_MS).toISOString()
  const claimed = await db.run(
    "UPDATE documents SET status = 'finalizing', finalizing_at = ? WHERE id = ? AND (status = 'sent' OR (status = 'finalizing' AND finalizing_at < ?))",
    [now(), id, staleBefore])
  if (!claimed) {
    const doc = await db.get('SELECT status FROM documents WHERE id = ?', [id])
    return doc?.status === 'completed' // otherwise another request is finalizing right now
  }

  try {
    await buildSignedPdf(id)
    return true
  } catch (e) {
    await db.run("UPDATE documents SET status = 'sent', finalizing_at = NULL WHERE id = ? AND status = 'finalizing'", [id])
    throw e
  }
}

async function buildSignedPdf(id: string) {
  const db = await useDb()
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', [id])
  const original = await getFile(doc.original_path)
  if (sha256(original) !== doc.original_sha256) throw createError({ statusCode: 500, statusMessage: 'Original file changed in storage; refusing to finalize' })
  const fields = await db.all('SELECT page, x, y, w, h, type, value FROM fields WHERE document_id = ?', [id])
  const signers = await db.all('SELECT name, email, signed_at, ip, user_agent FROM signers WHERE document_id = ? ORDER BY signed_at', [id])
  const completedAt = now()
  const events = await db.all('SELECT e.type, e.at, e.ip, s.name AS who FROM events e LEFT JOIN signers s ON s.id = e.signer_id WHERE e.document_id = ? ORDER BY e.id', [id])

  const bytes = await buildFinalPdf(new Uint8Array(original), fields.map(f => ({ ...f, page: Number(f.page), x: Number(f.x), y: Number(f.y), w: Number(f.w), h: Number(f.h) })), {
    title: doc.title,
    documentId: id,
    originalSha256: doc.original_sha256,
    completedAt,
    signers: signers.map(s => ({ name: s.name, email: s.email, signedAt: s.signed_at, ip: s.ip, userAgent: s.user_agent })),
    events: [...events, { type: 'completed', at: completedAt, who: null, ip: null }]
  })
  const key = `${id}-signed.pdf`
  await putFile(key, bytes)
  await db.run("UPDATE documents SET status = 'completed', completed_at = ?, final_path = ?, final_sha256 = ?, finalizing_at = NULL WHERE id = ? AND status = 'finalizing'",
    [completedAt, key, sha256(bytes), id])
  await logEvent(id, 'completed')
}
