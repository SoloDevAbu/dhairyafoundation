import { describe, expect, it } from "vitest"

import {
  COMPLAINT_TABS,
  complaintActions,
  complaintCategoryLabel,
  isComplaintCategory,
  needsNotes,
} from "../complaints-meta"

describe("complaint actions", () => {
  it("lets admins work on open and in-review complaints", () => {
    const all = ["in_review", "resolved", "dismissed"]
    expect(complaintActions("open")).toEqual(all)
    expect(complaintActions("in_review")).toEqual(all)
  })

  it("keeps closed complaints read-only", () => {
    expect(complaintActions("resolved")).toEqual([])
    expect(complaintActions("dismissed")).toEqual([])
  })

  it("needs an answer only to close a complaint", () => {
    expect(needsNotes("in_review")).toBe(false)
    expect(needsNotes("resolved")).toBe(true)
    expect(needsNotes("dismissed")).toBe(true)
  })
})

describe("complaint filters", () => {
  it("starts with open complaints and ends with all", () => {
    expect(COMPLAINT_TABS.map((t) => t.value)).toEqual([
      "open",
      "in_review",
      "resolved",
      "dismissed",
      "all",
    ])
  })

  it("accepts only known categories", () => {
    expect(isComplaintCategory("safety")).toBe(true)
    expect(isComplaintCategory("drop table")).toBe(false)
    expect(isComplaintCategory(undefined)).toBe(false)
    expect(complaintCategoryLabel("rider_behavior")).toBe("Driver behaviour")
    expect(complaintCategoryLabel("unknown")).toBe("Other")
  })
})
