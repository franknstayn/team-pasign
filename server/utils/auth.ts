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
