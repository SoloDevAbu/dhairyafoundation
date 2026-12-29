import { describe, expect, it } from "vitest"

import { istDay } from "../ist-day"

describe("istDay", () => {
  it("covers one day in India", () => {
    expect(istDay("2026-12-27")).toEqual({
      from: "2026-12-26T18:30:00.000Z",
      to: "2026-12-27T18:30:00.000Z",
    })
  })

  it("rejects anything that is not a real date", () => {
    for (const bad of [undefined, "", "27-12-2026", "2026-13-01", "2026-02-31"])
      expect(istDay(bad)).toBeNull()
  })
})
