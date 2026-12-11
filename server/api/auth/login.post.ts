export default defineEventHandler(async (event) => {
  const { password } = await readBody<{ password?: string }>(event)
  const expected = useRuntimeConfig().adminPassword
  if (!expected) throw createError({ statusCode: 500, statusMessage: 'NUXT_ADMIN_PASSWORD is not set' })
  if (!password || !safeEqual(password, expected)) throw createError({ statusCode: 401, statusMessage: 'Wrong password' })
  const maxAge = 60 * 60 * 12
  setCookie(event, 'admin_session', signSession(Date.now() + maxAge * 1000), {
    httpOnly: true, sameSite: 'lax', secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https', path: '/', maxAge
  })
  return { ok: true }
})
