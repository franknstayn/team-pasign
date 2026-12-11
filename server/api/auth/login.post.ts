export default defineEventHandler(async (event) => {
  const { password } = await readBody<{ password?: string }>(event)
  const expected = useRuntimeConfig().adminPassword
  if (!expected) throw createError({ statusCode: 500, statusMessage: 'NUXT_ADMIN_PASSWORD is not set' })
  if (!import.meta.dev && expected.length < 12) {
    throw createError({ statusCode: 500, statusMessage: 'NUXT_ADMIN_PASSWORD must be at least 12 characters' })
  }

  const key = `login:${clientIp(event) ?? 'unknown'}`
  await assertNotLocked(key)
  if (!password || !safeEqual(password, expected)) {
    await recordFailure(key, LOGIN_POLICY)
    throw createError({ statusCode: 401, statusMessage: 'Wrong password' })
  }
  await clearFailures(key)

  const maxAge = 60 * 60 * 12
  setCookie(event, 'admin_session', signSession(Date.now() + maxAge * 1000), {
    httpOnly: true, sameSite: 'lax', secure: getRequestProtocol(event, { xForwardedProto: true }) === 'https', path: '/', maxAge
  })
  return { ok: true }
})
