/** Small pure helpers for the operations dashboard. */

import type { StatusCount } from "@/lib/admin-dashboard-content"

export type ActivityRow = {
  id: string
  actor: string
  text: string
  /** ISO timestamp. */
  at: string
}

/** One city's ambulance requests, from request to booking. */
export type CityFunnelRow = {
  id: string
  city: string
  requests: number
  /** Driver alerts: a driver alerted for two requests counts twice. */
  driversAlerted: number
  accepted: number
  booked: number
  /** Share of requests that became a booking, 0–100. */
  bookedPercent: number
  noDrivers: number
  expired: number
  /** Average seconds until a driver answered. Null when nobody did. */
  firstReplySeconds: number | null
}

/** The parts of `admin_get_v2_funnel_metrics` the dashboard shows. */
export type FunnelMetrics = {
  by_city: {
    city_id: string
    city_label: string
    total_requests: number
    total_recipients: number
    accepted_responses_count: number
    confirmed_bookings: number
    conversion_rate: number
    no_drivers_available_requests: number
    expired_requests: number
    avg_time_to_first_response_seconds: number | null
  }[]
  health_alerts: {
    delivery_backlog: {
      pending_due_now: number
      pending_future_scheduled: number
      retry_scheduled: number
      processing_stale: number
      failed_intents: number
    }
    stale_reminders: number
  }
}

/** Cities with the most requests first. */
export const toCityFunnel = (rows: FunnelMetrics["by_city"]): CityFunnelRow[] =>
  rows
    .map((c) => ({
      id: c.city_id,
      city: c.city_label,
      requests: c.total_requests,
      driversAlerted: c.total_recipients,
      accepted: c.accepted_responses_count,
      booked: c.confirmed_bookings,
      bookedPercent: Math.round(c.conversion_rate * 100),
      noDrivers: c.no_drivers_available_requests,
      expired: c.expired_requests,
      firstReplySeconds: c.avg_time_to_first_response_seconds,
    }))
    .sort((a, b) => b.requests - a.requests || a.city.localeCompare(b.city))

/** Ambulance alerts that have not reached people; only problems are coloured. */
export function toDeliveryHealth(
  alerts: FunnelMetrics["health_alerts"]
): StatusCount[] {
  const b = alerts.delivery_backlog
  const problem = (
    label: string,
    count: number,
    tone: StatusCount["tone"]
  ): StatusCount => ({ label, count, tone: count > 0 ? tone : "neutral" })
  return [
    problem("Failed", b.failed_intents, "primary"),
    problem("Stuck while sending", b.processing_stale, "primary"),
    problem("Waiting to be sent", b.pending_due_now, "warning"),
    problem("Trying again", b.retry_scheduled, "warning"),
    problem("Late trip reminders", alerts.stale_reminders, "warning"),
    {
      label: "Planned for later",
      count: b.pending_future_scheduled,
      tone: "neutral",
    },
  ]
}

/** "45 sec", "12 min" or "2 hr 5 min"; "—" when there is no time. */
export function formatWait(seconds: number | null): string {
  if (seconds === null) return "—"
  if (seconds < 60) return `${Math.round(seconds)} sec`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} hr${rest ? ` ${rest} min` : ""}`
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
