import { describe, expect, it } from "vitest"

import {
  BLOOD_REQUEST_STATUS_META,
  cooldownDaysLeft,
  formatBloodGroup,
  isEmergencyRequest,
  nextDonationDate,
} from "../blood-meta"

describe("formatBloodGroup", () => {
  it("uses a real minus sign", () => {
    expect(formatBloodGroup("AB-")).toBe("AB−")
    expect(formatBloodGroup("O+")).toBe("O+")
  })
})

describe("isEmergencyRequest (mirrors public-blood-request)", () => {
  const now = Date.parse("2026-12-15T10:00:00Z")

  it("treats urgent and critical as emergencies", () => {
    expect(isEmergencyRequest("urgent", null, now)).toBe(true)
    expect(isEmergencyRequest("critical", null, now)).toBe(true)
  })

  it("treats a normal request needed within 24 hours as an emergency", () => {
    expect(isEmergencyRequest("normal", "2026-12-16T09:59:00Z", now)).toBe(true)
    expect(isEmergencyRequest("normal", "2026-12-16T10:00:00Z", now)).toBe(true)
  })

  it("does not alert for planned requests further out", () => {
    expect(isEmergencyRequest("normal", "2026-12-16T10:01:00Z", now)).toBe(
      false
    )
    expect(isEmergencyRequest("normal", null, now)).toBe(false)
    expect(isEmergencyRequest("normal", "not a date", now)).toBe(false)
  })
})

describe("90-day donation gap", () => {
  const today = new Date(2026, 11, 15)

  it("is eligible with no donation on record", () => {
    expect(cooldownDaysLeft(null, today)).toBe(0)
  })

  it("counts the days left", () => {
    expect(cooldownDaysLeft("2026-12-15", today)).toBe(90)
    expect(cooldownDaysLeft("2026-10-16", today)).toBe(30)
    expect(cooldownDaysLeft("2026-09-16", today)).toBe(0)
    expect(cooldownDaysLeft("2025-01-01", today)).toBe(0)
  })

  it("gives the next eligible date", () => {
    expect(nextDonationDate("2026-12-15")).toBe("2027-03-15")
    expect(nextDonationDate("2026-01-01")).toBe("2026-04-01")
  })
})

describe("BLOOD_REQUEST_STATUS_META", () => {
  it("marks only fulfilled, cancelled and expired as final", () => {
    const final = Object.entries(BLOOD_REQUEST_STATUS_META)
      .filter(([, meta]) => meta.terminal)
      .map(([status]) => status)
      .sort()
    expect(final).toEqual(["cancelled", "expired", "fulfilled"])
  })
})
