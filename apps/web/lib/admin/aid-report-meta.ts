// Yearly medical aid report: totals, hospitals and the two export files. Safe
// for client components; the rows are loaded in `lib/admin/aid-reports.ts`.
//
// Two dates are used. Applications belong to the year they were received in;
// payments belong to the year the hospital was paid in, as in the bank books.

import { AID_STATUS_META, type AidStatus } from "./aid-meta"
import { indiaDay } from "./disbursement-meta"
import { financialYearLabel, financialYearOf } from "./financial-year"

type Rows = (string | number)[][]

/** Never includes the patient's or applicant's name, phone or address. */
export type AidReportRecord = {
  reference: string
  status: string
  decision: string | null
  hospital_name: string
  hospital_city: string
  amount_requested_paise: number
  approved_amount_paise: number | null
  paid_amount_paise: number | null
  bank_reference: string | null
  paid_on: string | null
  created_at: string
}

/** One application, in rupees and India days. */
export type AidReportCase = {
  reference: string
  status: AidStatus
  outcome: "approved" | "rejected" | "undecided"
  hospital: string
  city: string
  requested: number
  approved: number | null
  paid: number | null
  bankReference: string | null
  receivedOn: string
  paidOn: string | null
}

const rupees = (paise: number | null) => (paise === null ? null : paise / 100)

export function toReportCase(r: AidReportRecord): AidReportCase {
  return {
    reference: r.reference,
    status: r.status as AidStatus,
    outcome:
      r.decision === null
        ? "undecided"
        : r.decision === "rejected"
          ? "rejected"
          : "approved",
    hospital: r.hospital_name.trim(),
    city: r.hospital_city.trim(),
    requested: r.amount_requested_paise / 100,
    approved: rupees(r.approved_amount_paise),
    paid: rupees(r.paid_amount_paise),
    bankReference: r.bank_reference,
    receivedOn: indiaDay(new Date(r.created_at)),
    paidOn: r.paid_on,
  }
}

const receivedIn = (c: AidReportCase, year: number) =>
  financialYearOf(c.receivedOn) === year
const paidIn = (c: AidReportCase, year: number) =>
  c.paidOn !== null && financialYearOf(c.paidOn) === year

/** Financial years to choose from, newest first; always has the current one. */
export function reportYears(cases: AidReportCase[], today: string): number[] {
  const current = financialYearOf(today)
  const first = cases.reduce(
    (min, c) => Math.min(min, financialYearOf(c.receivedOn)),
    current
  )
  return Array.from({ length: current - first + 1 }, (_, i) => current - i)
}

export type PlaceTotal = {
  name: string
  city: string
  cases: number
  paid: number
}

/** Adds up paid cases by `keyOf`, biggest amount first. Case is ignored. */
function groupPaid(
  cases: AidReportCase[],
  keyOf: (c: AidReportCase) => string[]
): PlaceTotal[] {
  const groups = new Map<string, PlaceTotal>()
  for (const c of cases) {
    const key = JSON.stringify(
      keyOf(c).map((part) => part.toLowerCase().replace(/\s+/g, " "))
    )
    const group = groups.get(key) ?? {
      name: c.hospital,
      city: c.city,
      cases: 0,
      paid: 0,
    }
    group.cases += 1
    group.paid += c.paid ?? 0
    groups.set(key, group)
  }
  return [...groups.values()].sort(
    (a, b) => b.paid - a.paid || a.name.localeCompare(b.name)
  )
}

export type AidReport = {
  yearLabel: string
  received: number
  approved: number
  rejected: number
  undecided: number
  requested: number
  paidCases: number
  paidAmount: number
  hospitals: PlaceTotal[]
  cities: PlaceTotal[]
  /** Received or paid in the year, oldest first. */
  cases: AidReportCase[]
}

export function aidReport(all: AidReportCase[], year: number): AidReport {
  const received = all.filter((c) => receivedIn(c, year))
  const paid = all.filter((c) => paidIn(c, year))
  const outcome = (value: AidReportCase["outcome"]) =>
    received.filter((c) => c.outcome === value).length
  return {
    yearLabel: financialYearLabel(year),
    received: received.length,
    approved: outcome("approved"),
    rejected: outcome("rejected"),
    undecided: outcome("undecided"),
    requested: received.reduce((sum, c) => sum + c.requested, 0),
    paidCases: paid.length,
    paidAmount: paid.reduce((sum, c) => sum + (c.paid ?? 0), 0),
    hospitals: groupPaid(paid, (c) => [c.hospital, c.city]),
    cities: groupPaid(paid, (c) => [c.city]),
    cases: all
      .filter((c) => receivedIn(c, year) || paidIn(c, year))
      .sort(
        (a, b) =>
          a.receivedOn.localeCompare(b.receivedOn) ||
          a.reference.localeCompare(b.reference)
      ),
  }
}

/** Every case with its amounts and bank reference, for the auditor. */
export const auditRows = (report: AidReport): Rows => [
  [
    "Application ID",
    "Received on",
    "Hospital",
    "City",
    "Status",
    "Requested (INR)",
    "Approved (INR)",
    "Paid (INR)",
    "Paid on",
    "Bank / UTR reference",
  ],
  ...report.cases.map((c) => [
    c.reference,
    c.receivedOn,
    c.hospital,
    c.city,
    AID_STATUS_META[c.status].label,
    c.requested,
    c.approved ?? "",
    c.paid ?? "",
    c.paidOn ?? "",
    c.bankReference ?? "",
  ]),
]

/** Totals only, for donors: no single case can be read from it. */
export const donorRows = (report: AidReport): Rows => [
  [`Medical aid summary, ${report.yearLabel}`, ""],
  ["Applications received", report.received],
  ["Approved", report.approved],
  ["Not approved", report.rejected],
  ["Still being checked", report.undecided],
  ["Cases paid", report.paidCases],
  ["Paid directly to hospitals (INR)", report.paidAmount],
  ["Hospitals paid", report.hospitals.length],
  ["Cities", report.cities.length],
]
