// Saved signatures are keyed by email, which nobody verifies, so every read or use needs the PIN
// the owner chose when saving. Failed PIN attempts are throttled per email.
export const PIN_RE = /^\d{6,12}$/

export async function hasPin(email: string) {
  return !!(await (await useDb()).get('SELECT 1 AS x FROM signature_pins WHERE email = ?', [email]))
}

/** Throws unless `pin` is this email's PIN. */
export async function requirePin(email: string, pin: unknown) {
  const key = `pin:${email}`
  await assertNotLocked(key)
  const row = await (await useDb()).get('SELECT pin_hash FROM signature_pins WHERE email = ?', [email])
  if (!row) throw createError({ statusCode: 404, statusMessage: 'No saved signature yet' })
  if (typeof pin !== 'string' || !(await verifyPin(pin, row.pin_hash))) {
    await recordFailure(key, PIN_POLICY)
    throw createError({ statusCode: 403, statusMessage: 'Wrong PIN' })
  }
  await clearFailures(key)
}

/**
 * Save (or replace) a signature/initials image. The first save sets the PIN;
 * later saves must present the same PIN, so nobody else can swap the image.
 */
export async function saveSignature(email: string, kind: 'signature' | 'initials', png: string, pin: unknown) {
  const db = await useDb()
  if (await hasPin(email)) {
    await requirePin(email, pin)
  } else {
    if (typeof pin !== 'string' || !PIN_RE.test(pin)) throw createError({ statusCode: 400, statusMessage: 'Choose a PIN of 6 to 12 digits to protect your saved signature' })
    await db.run('INSERT INTO signature_pins (email, pin_hash, updated_at) VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET pin_hash = excluded.pin_hash, updated_at = excluded.updated_at',
      [email, await hashPin(pin), now()])
  }
  await db.run('INSERT INTO saved_signatures (email, kind, png, updated_at) VALUES (?,?,?,?) ON CONFLICT(email, kind) DO UPDATE SET png = excluded.png, updated_at = excluded.updated_at',
    [email, kind, png, now()])
}

/** Which kinds are saved and usable (saved before PINs existed doesn't count). */
export async function savedKinds(email: string) {
  if (!(await hasPin(email))) return { signature: false, initials: false }
  const rows = await (await useDb()).all('SELECT kind FROM saved_signatures WHERE email = ?', [email])
  return { signature: rows.some(r => r.kind === 'signature'), initials: rows.some(r => r.kind === 'initials') }
}
