const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Start and end (exclusive) of an India day, as ISO timestamps. Null for
 * anything that is not a real `YYYY-MM-DD` date.
 */
export function istDay(
  date: string | undefined
): { from: string; to: string } | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const start = Date.parse(`${date}T00:00:00+05:30`)
  const real =
    !Number.isNaN(start) &&
    new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date
  return real
    ? {
        from: new Date(start).toISOString(),
        to: new Date(start + DAY_MS).toISOString(),
      }
    : null
}
