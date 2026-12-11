// Counts failed attempts per key (e.g. "login:<ip>", "pin:<email>") and locks the key out for a while after too many.
interface Policy { max: number; windowMs: number; lockMs: number }

export const LOGIN_POLICY: Policy = { max: 8, windowMs: 15 * 60_000, lockMs: 15 * 60_000 }
export const PIN_POLICY: Policy = { max: 5, windowMs: 15 * 60_000, lockMs: 30 * 60_000 }

export async function assertNotLocked(key: string) {
  const row = await (await useDb()).get('SELECT locked_until FROM throttle WHERE key = ?', [key])
  if (row?.locked_until && row.locked_until > now()) {
    const minutes = Math.ceil((Date.parse(row.locked_until) - Date.now()) / 60_000)
    throw createError({ statusCode: 429, statusMessage: `Too many failed attempts. Try again in ${minutes} minute(s).` })
  }
}

export async function recordFailure(key: string, policy: Policy) {
  const db = await useDb()
  const row = await db.get('SELECT failures, window_start FROM throttle WHERE key = ?', [key])
  const t = Date.now()
  const inWindow = row && t - Date.parse(row.window_start) < policy.windowMs
  const failures = inWindow ? Number(row.failures) + 1 : 1
  const windowStart = inWindow ? row.window_start : new Date(t).toISOString()
  const lockedUntil = failures >= policy.max ? new Date(t + policy.lockMs).toISOString() : null
  await db.run('INSERT INTO throttle (key, failures, window_start, locked_until) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, window_start = excluded.window_start, locked_until = excluded.locked_until',
    [key, failures, windowStart, lockedUntil])
}

export async function clearFailures(key: string) {
  await (await useDb()).run('DELETE FROM throttle WHERE key = ?', [key])
}
