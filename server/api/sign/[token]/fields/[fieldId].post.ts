// Fill one of the signer's own fields. The client sends only the value; the PDF is composed on the server.

/** Today's date as YYYY-MM-DD in the signer's timezone (falls back to UTC if it isn't a valid IANA name). */
function localDate(timeZone: unknown) {
  const tz = typeof timeZone === 'string' && timeZone.length < 64 ? timeZone : 'UTC'
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

export default defineEventHandler(async (event) => {
  const { db, signer, doc } = await signerFromToken(getRouterParam(event, 'token')!)
  if (doc.status !== 'sent') throw createError({ statusCode: 409, statusMessage: 'This document is not open for signing' })
  if (signer.signed_at) throw createError({ statusCode: 409, statusMessage: 'You have already finished signing' })
  const field = await db.get('SELECT * FROM fields WHERE id = ?', [getRouterParam(event, 'fieldId')!])
  if (!field || field.signer_id !== signer.id) throw createError({ statusCode: 403, statusMessage: 'This field is not assigned to you' })

  const body = await readBody<{ value?: string; save?: boolean; useSaved?: boolean; pin?: string; timeZone?: string }>(event)
  let value: string
  if (field.type === 'signature' || field.type === 'initials') {
    if (body.useSaved) {
      // Saved signatures are keyed by an unverified email, so using one needs the owner's PIN.
      await requirePin(signer.email, body.pin)
      const saved = await db.get('SELECT png FROM saved_signatures WHERE email = ? AND kind = ?', [signer.email, field.type])
      if (!saved) throw createError({ statusCode: 404, statusMessage: 'No saved signature yet' })
      value = saved.png
    } else {
      value = String(body.value ?? '')
      await assertValidPng(value)
      if (body.save) await saveSignature(signer.email, field.type, value, body.pin)
    }
  } else if (field.type === 'date') {
    value = localDate(body.timeZone) // server clock, in the signer's timezone
  } else {
    value = String(body.value ?? '').trim().slice(0, 200)
    if (!value) throw createError({ statusCode: 400, statusMessage: 'Text is required' })
  }
  await db.run('UPDATE fields SET value = ?, filled_at = ? WHERE id = ?', [value, now(), field.id])
  return { ok: true, value }
})
