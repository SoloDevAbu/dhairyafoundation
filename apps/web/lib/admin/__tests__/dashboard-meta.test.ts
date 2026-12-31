import { describe, expect, it } from "vitest"

import { activityText } from "../audit-meta"
import { istMonthStart } from "../dashboard-meta"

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

  it("describes known and unknown actions", () => {
    expect(activityText("facility.created")).toBe("added a facility")
    expect(activityText("medical_aid.status_updated")).toBe(
      "medical aid status updated"
    )
  })
})
