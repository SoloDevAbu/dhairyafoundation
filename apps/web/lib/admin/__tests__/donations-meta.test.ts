import { describe, expect, it } from "vitest"

import { toCsv } from "../../csv"
import { canReconcile, maskPan } from "../donations-meta"
import { signed } from "../rider-dues-meta"

const NOW = Date.parse("2026-12-27T12:00:00Z")

describe("maskPan", () => {
  it("keeps only the digits", () => {
    expect(maskPan("ABCDE1234F")).toBe("XXXXX1234X")
    expect(maskPan(null)).toBeNull()
    expect(maskPan("short")).toBeNull()
  })
})

describe("canReconcile", () => {
  const old = "2026-12-27T11:00:00Z"
  it("allows unfinished payments older than 10 minutes", () => {
    expect(canReconcile({ status: "created", createdAt: old }, NOW)).toBe(true)
    expect(canReconcile({ status: "authorized", createdAt: old }, NOW)).toBe(
      true
    )
  })
  it("blocks new and finished payments", () => {
    const recent = "2026-12-27T11:55:00Z"
    expect(canReconcile({ status: "created", createdAt: recent }, NOW)).toBe(
      false
    )
    expect(canReconcile({ status: "captured", createdAt: old }, NOW)).toBe(
      false
    )
  })
})

describe("signed", () => {
  it("shows the direction of a dues change", () => {
    const format = (n: number) => `₹${n / 100}`
    expect(signed(20_000, format)).toBe("+₹200")
    expect(signed(-20_000, format)).toBe("-₹200")
    expect(signed(0, format)).toBe("—")
  })
})

describe("toCsv", () => {
  it("quotes cells and disarms spreadsheet formulas", () => {
    expect(
      toCsv([['Asha "A", Pune', 12.5, "=1+1", "-2+3", "+919800000000"]])
    ).toBe(`"Asha ""A"", Pune",12.5,'=1+1,'-2+3,+919800000000`)
  })
})
