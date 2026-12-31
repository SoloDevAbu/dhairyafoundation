import { describe, expect, it } from "vitest"

import {
  byPaymentOrder,
  disbursementTotals,
  matchesDisbursement,
  parseDisbursementFilter,
  toDisbursement,
  type DisbursementRecord,
} from "../admin/disbursement-meta"

const record = (over: Partial<DisbursementRecord> = {}) =>
  toDisbursement({
    reference: "AID-2026-0001",
    patient_name: "Test Patient",
    hospital_name: "VNMC",
    hospital_city: "Yavatmal",
    status: "approved",
    approved_amount_paise: 5_000_000,
    paid_amount_paise: null,
    bank_reference: null,
    paid_on: null,
    updated_at: "2026-12-10T20:00:00Z",
    ...over,
  })

const paid = (reference: string, paid_on: string, rupees = 1000) =>
  record({
    reference,
    status: "paid",
    paid_amount_paise: rupees * 100,
    bank_reference: "UTR1",
    paid_on,
  })

describe("payments to hospitals", () => {
  it("shows the approved amount and India day until the hospital is paid", () => {
    expect(record()).toMatchObject({
      status: "pending",
      amount: 50_000,
      date: "2026-12-11",
      bankReference: null,
    })
    expect(paid("AID-2026-0002", "2026-12-20")).toMatchObject({
      status: "paid",
      amount: 1000,
      date: "2026-12-20",
    })
  })

  it("counts a closed case as paid", () => {
    const closed = record({
      status: "closed",
      paid_amount_paise: 5_000_000,
      bank_reference: "UTR9",
      paid_on: "2026-12-20",
    })
    expect(closed.status).toBe("paid")
  })

  it("puts unpaid cases first, longest waiting on top", () => {
    const rows = [
      paid("P-old", "2026-11-01"),
      record({ reference: "W-new", updated_at: "2026-12-12T00:00:00Z" }),
      paid("P-new", "2026-12-01"),
      record({ reference: "W-old", updated_at: "2026-12-02T00:00:00Z" }),
    ].sort(byPaymentOrder)
    expect(rows.map((r) => r.reference)).toEqual([
      "W-old",
      "W-new",
      "P-new",
      "P-old",
    ])
  })

  it("adds up the month, the financial year and what is still to be paid", () => {
    const rows = [
      record(),
      paid("a", "2026-12-01", 100),
      paid("b", "2026-12-31", 200),
      paid("c", "2026-04-01", 400),
      paid("d", "2026-03-31", 800),
    ]
    expect(disbursementTotals(rows, "2026-12-30")).toEqual({
      month: { amount: 300, count: 2 },
      pending: { amount: 50_000, count: 1 },
      year: { amount: 700, count: 3 },
      monthLabel: "Dec 2026",
      yearLabel: "FY 2026-27",
    })
    // January to March still belong to the year that began last April.
    expect(disbursementTotals(rows, "2026-03-31")).toMatchObject({
      year: { amount: 800, count: 1 },
      yearLabel: "FY 2025-26",
    })
    expect(disbursementTotals([], "2099-05-01").yearLabel).toBe("FY 2099-00")
  })

  it("searches by ID, patient, hospital, city and bank reference", () => {
    const row = paid("AID-2026-0007", "2026-12-01")
    for (const term of ["0007", "test pat", "vnmc", "yavat", "utr1", ""])
      expect(matchesDisbursement(row, term)).toBe(true)
    expect(matchesDisbursement(row, "pune")).toBe(false)
  })

  it("ignores an unknown status tab", () => {
    expect(parseDisbursementFilter("paid")).toBe("paid")
    expect(parseDisbursementFilter("x")).toBe("all")
  })
})
