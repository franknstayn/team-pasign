import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const sha256 = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex')
export const newId = () => randomBytes(9).toString('base64url')
export const newToken = () => randomBytes(32).toString('base64url')

function secret() {
  const s = useRuntimeConfig().sessionSecret || useRuntimeConfig().adminPassword
  if (!s) throw createError({ statusCode: 500, statusMessage: 'NUXT_ADMIN_PASSWORD is not set' })
  return s
}

export function signSession(expiresAt: number) {
  const payload = String(expiresAt)
  return `${payload}.${createHmac('sha256', secret()).update(payload).digest('base64url')}`
}

export function verifySession(value?: string) {
  if (!value) return false
  const [payload, sig] = value.split('.')
  if (!payload || !sig) return false
  const expected = createHmac('sha256', secret()).update(payload).digest('base64url')
  const a = Buffer.from(sig), b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b) && Number(payload) > Date.now()
}

export function safeEqual(a: string, b: string) {
  const ha = createHash('sha256').update(a).digest(), hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}
