// Fill one of the signer's own fields. The client sends only the value; the PDF is composed on the server.
const SAVE_SQL = 'INSERT INTO saved_signatures (email, kind, png, updated_at) VALUES (?,?,?,?) ON CONFLICT(email, kind) DO UPDATE SET png = excluded.png, updated_at = excluded.updated_at'

export default defineEventHandler(async (event) => {
  const { db, signer, doc } = await signerFromToken(getRouterParam(event, 'token')!)
  if (doc.status !== 'sent') throw createError({ statusCode: 409, statusMessage: 'This document is not open for signing' })
  if (signer.signed_at) throw createError({ statusCode: 409, statusMessage: 'You have already finished signing' })
  const field = await db.get('SELECT * FROM fields WHERE id = ?', [getRouterParam(event, 'fieldId')!])
  if (!field || field.signer_id !== signer.id) throw createError({ statusCode: 403, statusMessage: 'This field is not assigned to you' })

  const body = await readBody<{ value?: string; save?: boolean; useSaved?: boolean }>(event)
  let value: string
  if (field.type === 'signature' || field.type === 'initials') {
    if (body.useSaved) {
      // Saved signatures are looked up by this signer's own email only.
      const saved = await db.get('SELECT png FROM saved_signatures WHERE email = ? AND kind = ?', [signer.email, field.type])
      if (!saved) throw createError({ statusCode: 404, statusMessage: 'No saved signature yet' })
      value = saved.png
    } else {
      value = String(body.value ?? '')
      await assertValidPng(value)
      if (body.save) await db.run(SAVE_SQL, [signer.email, field.type, value, now()])
    }
  } else if (field.type === 'date') {
    value = new Date().toISOString().slice(0, 10) // server date, not client-supplied
  } else {
    value = String(body.value ?? '').trim().slice(0, 200)
    if (!value) throw createError({ statusCode: 400, statusMessage: 'Text is required' })
  }
  await db.run('UPDATE fields SET value = ?, filled_at = ? WHERE id = ?', [value, now(), field.id])
  return { ok: true, value }
})
