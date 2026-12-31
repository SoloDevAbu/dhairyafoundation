/**
 * Returns `next` only when it is a same-site relative path (`/profile`,
 * `/admin/users?page=2`). Anything else, such as `https://evil.test`,
 * `//evil.test` or `/\evil.test`, falls back, so sign-in can never be used as
 * an open redirect.
 */
export function safeNextPath(next: unknown, fallback = "/"): string {
  if (typeof next !== "string") return fallback
  const value = next.trim()
  if (!value.startsWith("/")) return fallback
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback
  // Control characters (tabs, newlines) can be stripped by browsers into `//`.
  if (/[\u0000-\u001F\u007F]/.test(value)) return fallback
  return value
}
