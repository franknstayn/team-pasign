// Replace the signer's saved signature or initials ("My signature" panel).
export default defineEventHandler(async (event) => {
  const { signer } = await signerFromToken(getRouterParam(event, 'token')!)
  const { kind, png, pin } = await readBody<{ kind?: string; png?: string; pin?: string }>(event)
  if (kind !== 'signature' && kind !== 'initials') throw createError({ statusCode: 400, statusMessage: 'kind must be signature or initials' })
  await assertValidPng(String(png ?? ''))
  await saveSignature(signer.email, kind, png!, pin)
  return { ok: true }
})
