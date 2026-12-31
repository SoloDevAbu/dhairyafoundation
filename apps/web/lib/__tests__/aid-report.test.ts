import { describe, expect, it } from "vitest"

import {
  aidReport,
  auditRows,
  donorRows,
  reportYears,
  toReportCase,
  type AidReportRecord,
} from "../admin/aid-report-meta"

const make = (over: Partial<AidReportRecord> = {}) =>
  toReportCase({
    reference: "AID-2026-0001",
    status: "new",
    decision: null,
    hospital_name: "VNMC",
    hospital_city: "Yavatmal",
    amount_requested_paise: 10_000_000,
    approved_amount_paise: null,
    paid_amount_paise: null,
    bank_reference: null,
    paid_on: null,
    created_at: "2026-12-30T06:00:00Z",
    ...over,
  })

const paid = (reference: string, over: Partial<AidReportRecord> = {}) =>
  make({
    reference,
    status: "paid",
    decision: "partially_approved",
    approved_amount_paise: 5_000_000,
    paid_amount_paise: 5_000_000,
    bank_reference: "UTR1",
    paid_on: "2026-12-30",
    ...over,
  })

describe("yearly medical aid report", () => {
  it("counts outcomes and money for the financial year", () => {
    const report = aidReport(
      [
        make(),
        make({ status: "rejected", decision: "rejected" }),
        paid("AID-2026-0003"),
      ],
      2026
    )
    expect(report).toMatchObject({
      yearLabel: "FY 2026-27",
      received: 3,
      approved: 1,
      rejected: 1,
      undecided: 1,
      requested: 300_000,
      paidCases: 1,
      paidAmount: 50_000,
    })
  })

  it("puts a payment in the year it was made, not the year of the form", () => {
    const late = paid("AID-2027-0001", {
      // 1 April 2027, 00:30 in India would be the next year; this is 31 March.
      created_at: "2027-03-31T18:00:00Z",
      paid_on: "2027-04-02",
    })
    const before = aidReport([late], 2026)
    const after = aidReport([late], 2027)
    expect([before.received, before.paidCases]).toEqual([1, 0])
    expect([after.received, after.paidCases]).toEqual([0, 1])
    // The auditor sees the case in both years.
    expect(before.cases).toHaveLength(1)
    expect(after.cases).toHaveLength(1)
  })

  it("joins the same hospital typed in different ways, biggest first", () => {
    const { hospitals, cities } = aidReport(
      [
        paid("a", { hospital_name: "City Care", hospital_city: "Pune" }),
        paid("b"),
        paid("c", { hospital_name: " vnmc ", hospital_city: "yavatmal" }),
      ],
      2026
    )
    expect(hospitals).toEqual([
      { name: "VNMC", city: "Yavatmal", cases: 2, paid: 100_000 },
      { name: "City Care", city: "Pune", cases: 1, paid: 50_000 },
    ])
    expect(cities).toHaveLength(2)
  })

  it("offers every year since the first application", () => {
    const old = make({ created_at: "2025-02-01T00:00:00Z" })
    expect(reportYears([old], "2026-12-30")).toEqual([2026, 2025, 2024])
    expect(reportYears([], "2026-03-31")).toEqual([2025])
  })

  it("keeps single cases out of the donor file", () => {
    const report = aidReport([paid("AID-2026-0003")], 2026)
    const audit = auditRows(report)
    expect(audit[1]).toEqual([
      "AID-2026-0003",
      "2026-12-30",
      "VNMC",
      "Yavatmal",
      "Paid",
      100_000,
      50_000,
      50_000,
      "2026-12-30",
      "UTR1",
    ])
    expect(audit[1]).toHaveLength(audit[0]!.length)
    const donor = JSON.stringify(donorRows(report))
    for (const text of ["AID-2026-0003", "UTR1", "VNMC"])
      expect(donor).not.toContain(text)
  })
})
