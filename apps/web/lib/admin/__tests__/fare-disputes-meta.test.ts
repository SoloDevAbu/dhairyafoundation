import { describe, expect, it } from "vitest"

import { disputeActions, fareGaps } from "../fare-disputes-meta"

const fares = {
  estimatedPaise: 100_000,
  agreedPaise: 100_000,
  driverPaise: 100_000,
  userPaise: 100_000,
}

describe("fareGaps", () => {
  it("finds nothing when every amount matches", () => {
    expect(fareGaps(fares)).toEqual([])
  })

  it("shows a user who paid more than agreed", () => {
    expect(fareGaps({ ...fares, userPaise: 120_050 })).toEqual([
      { paise: 20_050, text: "User paid ₹200.50 more than the agreed fare" },
      {
        paise: 20_050,
        text: "User paid ₹200.50 more than the driver reported",
      },
    ])
  })

  it("puts the largest difference first", () => {
    const gaps = fareGaps({ ...fares, driverPaise: 90_000, userPaise: 130_000 })
    expect(gaps.map((g) => g.paise)).toEqual([40_000, 30_000, -10_000])
    expect(gaps[2]!.text).toBe("Driver reported ₹100 less than the agreed fare")
  })

  it("skips amounts nobody gave", () => {
    expect(fareGaps({ ...fares, agreedPaise: null, userPaise: null })).toEqual(
      []
    )
    expect(
      fareGaps({ ...fares, driverPaise: null, userPaise: 0 })
    ).toHaveLength(1)
  })
})

describe("disputeActions", () => {
  it("allows review and resolve until it is resolved", () => {
    expect(disputeActions("flagged")).toEqual(["under_review", "resolved"])
    expect(disputeActions("under_review")).toEqual(["under_review", "resolved"])
    expect(disputeActions("resolved")).toEqual([])
  })
})
