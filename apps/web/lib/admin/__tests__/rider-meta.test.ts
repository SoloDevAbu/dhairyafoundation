import { describe, expect, it } from "vitest"

import {
  checklistProgress,
  documentChecklist,
  formatPaise,
  formatPhone,
  timeAgo,
  vehicleTypeLabel,
  type RiderDocument,
} from "../rider-meta"

const doc = (over: Partial<RiderDocument>): RiderDocument => ({
  id: "d1",
  type: "driving_license",
  status: "pending",
  mimeType: "image/jpeg",
  sizeBytes: 1000,
  rejectionReason: null,
  uploadedAt: "2026-12-10T10:00:00Z",
  url: null,
  ...over,
})

describe("documentChecklist", () => {
  it("lists all six documents in order, missing ones marked", () => {
    const items = documentChecklist([])
    expect(items.map((i) => i.type)).toEqual([
      "driving_license",
      "aadhaar_or_id",
      "vehicle_rc",
      "vehicle_insurance",
      "ambulance_permit",
      "profile_photo",
    ])
    expect(items.every((i) => i.status === "missing")).toBe(true)
  })

  it("uses the newest upload of each type", () => {
    const items = documentChecklist([
      doc({
        id: "old",
        status: "rejected",
        uploadedAt: "2026-12-01T00:00:00Z",
      }),
      doc({ id: "new", status: "pending", uploadedAt: "2026-12-05T00:00:00Z" }),
      doc({ id: "rc", type: "vehicle_rc", status: "verified" }),
    ])
    expect(items[0]?.document?.id).toBe("new")
    expect(items[0]?.status).toBe("pending")
    expect(items[2]?.status).toBe("verified")
    expect(checklistProgress(items)).toEqual({
      total: 6,
      uploaded: 2,
      verified: 1,
    })
  })
})

describe("formatters", () => {
  it("formats phones, money and vehicle types", () => {
    expect(formatPhone("+919822055443")).toBe("+91 98220 55443")
    expect(formatPhone(null)).toBe("—")
    expect(formatPaise(125000)).toBe("₹1,250")
    expect(formatPaise(1250)).toBe("₹12.50")
    expect(vehicleTypeLabel("advanced_life_support", true)).toBe("ALS")
    expect(vehicleTypeLabel("something_new")).toBe("something_new")
  })

  it("says how long ago", () => {
    const now = Date.parse("2026-12-15T12:00:00Z")
    expect(timeAgo(null, now)).toBe("never")
    expect(timeAgo("2026-12-15T11:59:30Z", now)).toBe("just now")
    expect(timeAgo("2026-12-15T11:45:00Z", now)).toBe("15 min ago")
    expect(timeAgo("2026-12-15T09:00:00Z", now)).toBe("3 h ago")
    expect(timeAgo("2026-12-14T12:00:00Z", now)).toBe("1 day ago")
  })
})
