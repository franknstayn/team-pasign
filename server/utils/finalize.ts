export async function finalizeDocument(id: string) {
  const db = await useDb()
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', [id])
  const original = await getFile(doc.original_path)
  if (sha256(original) !== doc.original_sha256) throw createError({ statusCode: 500, statusMessage: 'Original file changed in storage; refusing to finalize' })
  const fields = await db.all('SELECT page, x, y, w, h, type, value FROM fields WHERE document_id = ?', [id])
  const signers = await db.all('SELECT name, email, signed_at, ip, user_agent FROM signers WHERE document_id = ? ORDER BY signed_at', [id])
  const completedAt = now()
  await logEvent(id, 'completed')
  const events = await db.all('SELECT e.type, e.at, e.ip, s.name AS who FROM events e LEFT JOIN signers s ON s.id = e.signer_id WHERE e.document_id = ? ORDER BY e.id', [id])

  const bytes = await buildFinalPdf(new Uint8Array(original), fields.map(f => ({ ...f, page: Number(f.page), x: Number(f.x), y: Number(f.y), w: Number(f.w), h: Number(f.h) })), {
    title: doc.title,
    documentId: id,
    originalSha256: doc.original_sha256,
    completedAt,
    signers: signers.map(s => ({ name: s.name, email: s.email, signedAt: s.signed_at, ip: s.ip, userAgent: s.user_agent })),
    events
  })
  const key = `${id}-signed.pdf`
  await putFile(key, bytes)
  await db.run("UPDATE documents SET status = 'completed', completed_at = ?, final_path = ?, final_sha256 = ? WHERE id = ?", [completedAt, key, sha256(bytes), id])
}
