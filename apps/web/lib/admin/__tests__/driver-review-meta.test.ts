import { adminReviewDriverSchema } from "@workspace/shared"
import { describe, expect, it } from "vitest"

import {
  buildDecisions,
  initialChoices,
  reviewProgress,
  type ReviewItem,
} from "../driver-review-meta"

const FACILITY = "0b0e7a52-6f0e-4d8f-9a53-0f3d6a1b2c3d"
const item = (key: string): ReviewItem => ({
  key,
  group: "Documents",
  label: key,
  detail: null,
  state: "pending",
  reason: null,
  file: null,
})
const items = [
  item("document:driving_license"),
  item("portrait"),
  item(`facility:${FACILITY}`),
  item("service_city"),
]
const approved = { state: "approved" as const, reason: "" }

describe("driver review", () => {
  it("can approve only when every item is approved", () => {
    const choices = initialChoices(items)
    expect(reviewProgress(items, choices).canApprove).toBe(false)
    for (const i of items) choices[i.key] = approved
    expect(reviewProgress(items, choices).canApprove).toBe(true)
    expect(reviewProgress([], {}).canApprove).toBe(false)
  })

  it("asks for a reason on each rejected item", () => {
    const choices = {
      ...initialChoices(items),
      portrait: { state: "rejected" as const, reason: " x " },
    }
    expect(reviewProgress(items, choices).missingReason).toBe(true)
    choices.portrait.reason = "Face not visible"
    expect(reviewProgress(items, choices).missingReason).toBe(false)
  })

  it("builds decisions the backend schema accepts", () => {
    const decisions = buildDecisions("rejected", {
      "document:driving_license": approved,
      portrait: { state: "rejected", reason: " Face not visible " },
      [`facility:${FACILITY}`]: approved,
      service_city: { state: "pending", reason: "" },
    })
    expect(decisions).toEqual({
      application_decision: "rejected",
      documents: { driving_license: { status: "verified" } },
      portrait: { status: "rejected", reason: "Face not visible" },
      facilities: { [FACILITY]: { status: "verified" } },
    })
    expect(
      adminReviewDriverSchema.safeParse({
        application_id: FACILITY,
        decisions,
      }).success
    ).toBe(true)
  })
})
