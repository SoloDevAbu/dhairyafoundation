import { describe, expect, it } from "vitest"

import {
  activityText,
  auditChanges,
  auditHref,
  auditReason,
  parseAuditType,
} from "../audit-meta"

describe("activity logs", () => {
  it("names known actions and keeps unknown ones readable", () => {
    expect(activityText("facility.created")).toBe("added a facility")
    expect(activityText("thing.did_happen")).toBe("thing did happen")
  })

  it("reads a group, an action, or nothing from the URL", () => {
    expect(parseAuditType("bookings")).toEqual({ entities: ["booking"] })
    expect(parseAuditType("aid.close")).toEqual({ action: "aid.close" })
    expect(parseAuditType("nope")).toBeNull()
    expect(parseAuditType("toString")).toBeNull()
  })

  it("lists only changed fields, in readable words", () => {
    expect(
      auditChanges(
        { commission_rate_bps: 200, intake_mode: "legacy", city_name: "A" },
        { commission_rate_bps: 300, intake_mode: "v2", city_name: "A" }
      )
    ).toEqual([
      { label: "Commission", before: "2%", after: "3%" },
      {
        label: "Ambulance booking mode",
        before: "Old system",
        after: "New system",
      },
    ])
    expect(
      auditChanges({ status: "under_verification" }, { status: "paid" })
    ).toEqual([
      { label: "Status", before: "Under verification", after: "Paid" },
    ])
    expect(auditChanges(null, null)).toEqual([])
  })

  it("hides notes written by the backend", () => {
    expect(
      auditReason("Updated service settings via admin_update_service_settings")
    ).toBeNull()
    expect(auditReason("Rude to a patient")).toBe("Rude to a patient")
  })

  it("links to the record when a page exists", () => {
    expect(auditHref("booking", "b1")).toBe("/admin/bookings/b1")
    expect(auditHref("system", null)).toBeNull()
  })
})
