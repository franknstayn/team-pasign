// Returns the signer's saved images once they enter their PIN.
export default defineEventHandler(async (event) => {
  const { db, signer } = await signerFromToken(getRouterParam(event, 'token')!)
  const { pin } = await readBody<{ pin?: string }>(event)
  await requirePin(signer.email, pin)
  const rows = await db.all('SELECT kind, png FROM saved_signatures WHERE email = ?', [signer.email])
  return Object.fromEntries(rows.map(r => [r.kind, r.png])) as { signature?: string; initials?: string }
})
