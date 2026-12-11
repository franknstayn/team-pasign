// "Forgot PIN": remove the saved signature, initials and PIN for this email. No PIN needed;
// this only deletes, so the worst someone else can do with it is make the owner save again.
export default defineEventHandler(async (event) => {
  const { db, signer, doc } = await signerFromToken(getRouterParam(event, 'token')!)
  await db.batch([
    ['DELETE FROM saved_signatures WHERE email = ?', [signer.email]],
    ['DELETE FROM signature_pins WHERE email = ?', [signer.email]]
  ])
  await logEvent(doc.id, 'saved_signature_removed', event, signer.id)
  return { ok: true }
})
