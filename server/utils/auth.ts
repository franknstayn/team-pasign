import type { H3Event } from 'h3'

export function requireAdmin(event: H3Event) {
  if (!verifySession(getCookie(event, 'admin_session'))) {
    throw createError({ statusCode: 401, statusMessage: 'Admin login required' })
  }
}

/** Resolve a shared-link token to its signer + document. */
export async function signerFromToken(token: string) {
  const db = await useDb()
  const signer = await db.get('SELECT * FROM signers WHERE token_hash = ?', [sha256(token)])
  if (!signer) throw createError({ statusCode: 404, statusMessage: 'Signing link not found or revoked' })
  const doc = await db.get('SELECT * FROM documents WHERE id = ?', [signer.document_id])
  return { db, signer, doc }
}

export const baseUrl = (event: H3Event) => (useRuntimeConfig().public.publicUrl || getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin).replace(/\/$/, '')

export function pdfResponse(event: H3Event, title: string, signed: boolean) {
  setResponseHeaders(event, {
    'content-type': 'application/pdf',
    'cache-control': 'private, no-store',
    'content-disposition': `${getQuery(event).download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(title)}${signed ? '-signed' : ''}.pdf`
  })
}

/**
 * The caller's IP. On Netlify, `x-nf-client-connection-ip` is set by Netlify's edge; X-Forwarded-For
 * is not used because a client can put anything in it (which would let them dodge the login lockout).
 * Behind your own reverse proxy (Docker), set TRUST_PROXY=1 to read X-Forwarded-For instead.
 */
export function clientIp(event: H3Event): string | null {
  // Only trust Netlify's header when built for Netlify; elsewhere a client could send it.
  const nf = useRuntimeConfig().fileStorage === 'netlify-blobs' ? getRequestHeader(event, 'x-nf-client-connection-ip') : undefined
  if (nf) return nf
  return getRequestIP(event, { xForwardedFor: process.env.TRUST_PROXY === '1' }) ?? null
}
