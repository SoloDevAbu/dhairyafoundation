import { describe, expect, it } from "vitest"

import {
  aidReplacementSchema,
  aidReuploadSchema,
  aidTrackingSchema,
  trackAidApplicationSchema,
} from "@workspace/shared/schemas"

import { aidDate, aidFilesError, aidStatusText } from "../medical-aid"

const file = (type: string, size = 10) =>
  new File([new Uint8Array(size)], "a", { type })

describe("medical aid tracking", () => {
  it("accepts a real Application ID in the shape the backend wants", () => {
    const form = trackAidApplicationSchema.parse({
      applicationId: " aid-2026-0001 ",
      phone: "+91 98000 00000",
    })
    expect(form).toEqual({
      applicationId: "AID-2026-0001",
      phone: "9800000000",
    })
    expect(
      aidTrackingSchema.safeParse({
        reference: form.applicationId,
        phone: form.phone,
      }).success
    ).toBe(true)
    expect(
      trackAidApplicationSchema.safeParse({
        applicationId: "AID-2048",
        phone: "9800000000",
      }).success
    ).toBe(false)
  })

  it("passes the replacement code through to the backend shape", () => {
    const form = aidReuploadSchema.parse({
      applicationId: "AID-2026-0001",
      phone: "9800000000",
      code: " 7F9C24E8-3B12-4FEF-91E0-2D6A5B1C8F00 ",
    })
    expect(
      aidReplacementSchema.safeParse({
        reference: form.applicationId,
        phone: form.phone,
        replacement_token: form.code,
      }).success
    ).toBe(true)
  })

  it("explains every backend status and survives a new one", () => {
    for (const s of [
      "new",
      "under_verification",
      "committee_review",
      "approved",
      "partially_approved",
      "rejected",
      "paid",
      "closed",
    ])
      expect(aidStatusText(s).label).not.toBe("In progress")
    expect(aidStatusText("other").label).toBe("In progress")
  })

  it("checks files before sending", () => {
    expect(aidFilesError([file("image/png")], 1)).toBeNull()
    expect(aidFilesError([], 1)).toMatch(/attach/)
    expect(aidFilesError([file("image/png"), file("image/png")], 1)).toMatch(
      /at most 1 file\./
    )
    expect(aidFilesError([file("text/plain")], 1)).toMatch(/PDF/)
    expect(aidFilesError([file("image/png", 5 * 1024 * 1024 + 1)], 1)).toMatch(
      /5 MB/
    )
  })

  it("shows dates in India time", () => {
    expect(aidDate("2026-12-28T20:00:00Z")).toBe("29 Dec 2026")
  })
})
