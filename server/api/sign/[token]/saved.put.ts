// Replace the signer's saved signature or initials ("My signature" panel).
export default defineEventHandler(async (event) => {
  const { db, signer } = await signerFromToken(getRouterParam(event, 'token')!)
  const { kind, png } = await readBody<{ kind?: string; png?: string }>(event)
  if (kind !== 'signature' && kind !== 'initials') throw createError({ statusCode: 400, statusMessage: 'kind must be signature or initials' })
  await assertValidPng(String(png ?? ''))
  await db.run('INSERT INTO saved_signatures (email, kind, png, updated_at) VALUES (?,?,?,?) ON CONFLICT(email, kind) DO UPDATE SET png = excluded.png, updated_at = excluded.updated_at',
    [signer.email, kind, png!, now()])
  return { ok: true }
})
