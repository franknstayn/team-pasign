export default defineEventHandler(async (event) => {
  const { db, signer, doc } = await signerFromToken(getRouterParam(event, 'token')!)
  const [fields, saved, others] = await Promise.all([
    db.all('SELECT id, page, x, y, w, h, type, value, (filled_at IS NOT NULL) AS filled FROM fields WHERE signer_id = ?', [signer.id]),
    savedKinds(signer.email),
    db.all('SELECT name, signed_at FROM signers WHERE document_id = ? AND id != ? ORDER BY position', [doc.id, signer.id])
  ])
  // Log the first view only; the events_one_view unique index rejects concurrent duplicates.
  await db.run(`INSERT INTO events (document_id, signer_id, type, ip, user_agent, at)
    SELECT ?, ?, 'viewed', ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM events WHERE signer_id = ? AND type = 'viewed')
    ON CONFLICT DO NOTHING`,
  [doc.id, signer.id, clientIp(event), getRequestHeader(event, 'user-agent') ?? null, now(), signer.id])
  return {
    document: { title: doc.title, status: doc.status, pageCount: Number(doc.page_count) },
    signer: { name: signer.name, email: signer.email, signedAt: signer.signed_at },
    others,
    fields: fields.map(f => ({ ...f, page: Number(f.page), x: Number(f.x), y: Number(f.y), w: Number(f.w), h: Number(f.h) })),
    // Only which kinds exist; the images themselves need the PIN (POST saved/unlock).
    saved,
    hasPin: await hasPin(signer.email)
  }
})
