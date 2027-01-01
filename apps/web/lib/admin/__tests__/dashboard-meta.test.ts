import { describe, expect, it } from "vitest"

import { activityText } from "../audit-meta"
import {
  formatWait,
  istMonthStart,
  toCityFunnel,
  toDeliveryHealth,
} from "../dashboard-meta"

describe("dashboard helpers", () => {
  it("starts the month at midnight in India", () => {
    // 31 Dec 20:00 UTC is already 1 Jan in India.
    expect(istMonthStart(new Date("2026-12-31T20:00:00Z"))).toBe(
      "2027-01-01T00:00:00+05:30"
    )
    expect(istMonthStart(new Date("2026-12-27T06:00:00Z"))).toBe(
      "2026-12-01T00:00:00+05:30"
    )
  })

  it("lists cities with the most requests first", () => {
    const city = (city_label: string, total_requests: number) => ({
      city_id: city_label,
      city_label,
      total_requests,
      total_recipients: 9,
      accepted_responses_count: 3,
      confirmed_bookings: 1,
      conversion_rate: 0.3333,
      no_drivers_available_requests: 0,
      expired_requests: 1,
      avg_time_to_first_response_seconds: null,
    })
    const rows = toCityFunnel([city("Pune", 1), city("Yavatmal", 3)])
    expect(rows.map((r) => r.city)).toEqual(["Yavatmal", "Pune"])
    expect(rows[0]).toMatchObject({ booked: 1, bookedPercent: 33 })
  })

  it("colours only delivery problems", () => {
    const items = toDeliveryHealth({
      delivery_backlog: {
        pending_due_now: 0,
        pending_future_scheduled: 4,
        retry_scheduled: 0,
        processing_stale: 0,
        failed_intents: 2,
      },
      stale_reminders: 0,
    })
    expect(items.filter((i) => i.tone !== "neutral")).toEqual([
      { label: "Failed", count: 2, tone: "primary" },
    ])
  })

  it("formats waiting times", () => {
    expect(formatWait(null)).toBe("—")
    expect(formatWait(45.4)).toBe("45 sec")
    expect(formatWait(720)).toBe("12 min")
    expect(formatWait(7200)).toBe("2 hr")
    expect(formatWait(7500)).toBe("2 hr 5 min")
  })

  it("describes known and unknown actions", () => {
    expect(activityText("facility.created")).toBe("added a facility")
    expect(activityText("medical_aid.status_updated")).toBe(
      "medical aid status updated"
    )
  })
})
