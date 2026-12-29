import { describe, expect, it } from "vitest"

import { summarizeRatings } from "../feedback-meta"

describe("summarizeRatings", () => {
  it("has no average without ratings", () => {
    const summary = summarizeRatings([])
    expect(summary.average).toBeNull()
    expect(summary.distribution.every((d) => d.count === 0)).toBe(true)
  })

  it("averages to one decimal and counts each star", () => {
    const summary = summarizeRatings([5, 5, 4, 1])
    expect(summary).toMatchObject({ count: 4, average: 3.8 })
    expect(summary.distribution).toEqual([
      { stars: 5, count: 2 },
      { stars: 4, count: 1 },
      { stars: 3, count: 0 },
      { stars: 2, count: 0 },
      { stars: 1, count: 1 },
    ])
  })
})
