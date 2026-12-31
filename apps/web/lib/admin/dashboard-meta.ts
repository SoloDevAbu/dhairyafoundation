/** Small pure helpers for the operations dashboard. */

export type ActivityRow = {
  id: string
  actor: string
  text: string
  /** ISO timestamp. */
  at: string
}

/** ISO instant of the first day of this month, 00:00 in India. */
export function istMonthStart(now: Date): string {
  const [year, month] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  })
    .format(now)
    .split("-")
  return `${year}-${month}-01T00:00:00+05:30`
}
