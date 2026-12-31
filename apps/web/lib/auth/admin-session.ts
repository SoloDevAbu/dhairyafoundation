/**
 * Admin session limits (`docs/decisions/016-login-sessions.md`). Pure rules,
 * shared by the proxy, `requireAdmin()` and the browser idle watcher.
 */

/** Signed out after this long without using the admin portal. */
export const ADMIN_IDLE_MS = 30 * 60 * 1000
/** Signed out this long after sign-in, even while working. */
export const ADMIN_MAX_MS = 8 * 60 * 60 * 1000

/** When this browser last used the admin portal (epoch ms, HTTP-only). */
export const ADMIN_SEEN_COOKIE = "dhairya-admin-seen"

type Claims = { amr?: unknown; iat?: unknown }

/** When the user last proved who they are (epoch ms), from the verified JWT. */
export function signedInAt(claims: Claims): number {
  const times = Array.isArray(claims.amr)
    ? claims.amr.flatMap((entry: unknown) => {
        const time = (entry as { timestamp?: unknown } | null)?.timestamp
        return typeof time === "number" ? [time] : []
      })
    : []
  if (times.length > 0) return Math.max(...times) * 1000
  return typeof claims.iat === "number" ? claims.iat * 1000 : 0
}

/**
 * Is this admin session too old, or unused for too long? A missing or invalid
 * cookie counts from the sign-in time, so deleting it never helps.
 */
export function isAdminSessionExpired(
  claims: Claims,
  seenCookie: string | undefined,
  now: number
): boolean {
  const signedIn = signedInAt(claims)
  if (now - signedIn > ADMIN_MAX_MS) return true
  const seen = Number(seenCookie)
  const lastSeen =
    Number.isFinite(seen) && seen <= now ? Math.max(seen, signedIn) : signedIn
  return now - lastSeen > ADMIN_IDLE_MS
}
