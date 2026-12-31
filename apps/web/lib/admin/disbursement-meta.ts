// Types, filters and totals for payments to hospitals. Safe for client
// components; the rows are loaded in `lib/admin/disbursements.ts`.

import type { Tone } from "@/lib/admin-dashboard-content"

import { financialYearLabel, financialYearOf } from "./financial-year"

export type DisbursementStatus = "pending" | "paid"

export const DISBURSEMENT_STATUS_META: Record<
  DisbursementStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "To pay", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
}

/** One aid case the committee approved, paid or still to be paid. */
export type Disbursement = {
  /** Application ID, e.g. `AID-2026-0001`. */
  reference: string
  patient: string
  hospital: string
  hospitalCity: string
  /** Rupees: the paid amount, or the approved amount until then. */
  amount: number
  /** India day (yyyy-mm-dd): paid on, or approved on until then. */
  date: string
  /** Bank reference typed by the admin; null until paid. */
  bankReference: string | null
  status: DisbursementStatus
}

/** The columns of `medical_aid_applications` a payment row needs. */
export type DisbursementRecord = {
  reference: string
  patient_name: string
  hospital_name: string
  hospital_city: string
  status: string
  approved_amount_paise: number | null
  paid_amount_paise: number | null
  bank_reference: string | null
  paid_on: string | null
  updated_at: string
}

/** Calendar day in India (yyyy-mm-dd). */
export const indiaDay = (date: Date) =>
  date.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })

export function toDisbursement(r: DisbursementRecord): Disbursement {
  const paid = r.paid_on !== null && r.paid_amount_paise !== null
  return {
    reference: r.reference,
    patient: r.patient_name,
    hospital: r.hospital_name,
    hospitalCity: r.hospital_city,
    amount: ((paid ? r.paid_amount_paise : r.approved_amount_paise) ?? 0) / 100,
    // An approved case does not change again until it is paid, so its last
    // update is the approval.
    date: paid ? r.paid_on! : indiaDay(new Date(r.updated_at)),
    bankReference: r.bank_reference,
    status: paid ? "paid" : "pending",
  }
}

/** To pay first (longest waiting on top), then paid, latest first. */
export function byPaymentOrder(a: Disbursement, b: Disbursement) {
  if (a.status !== b.status) return a.status === "pending" ? -1 : 1
  const order =
    a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference)
  return a.status === "pending" ? order : -order
}

export const DISBURSEMENT_FILTERS = ["all", "pending", "paid"] as const
export type DisbursementFilter = (typeof DISBURSEMENT_FILTERS)[number]

export const DISBURSEMENT_FILTER_LABELS: Record<DisbursementFilter, string> = {
  all: "All",
  pending: "To pay",
  paid: "Paid",
}

/** Valid status tab from a query-string value; "all" by default. */
export const parseDisbursementFilter = (value: string): DisbursementFilter =>
  DISBURSEMENT_FILTERS.includes(value as DisbursementFilter)
    ? (value as DisbursementFilter)
    : "all"

export function matchesDisbursement(row: Disbursement, query: string) {
  const term = query.trim().toLowerCase()
  return [
    row.reference,
    row.patient,
    row.hospital,
    row.hospitalCity,
    row.bankReference ?? "",
  ].some((value) => value.toLowerCase().includes(term))
}

export type DisbursementTotal = { amount: number; count: number }

export type DisbursementTotals = {
  month: DisbursementTotal
  pending: DisbursementTotal
  year: DisbursementTotal
  /** e.g. "Dec 2026". */
  monthLabel: string
  /** Financial year, April to March, e.g. "FY 2026-27". */
  yearLabel: string
}

/** Totals for the India month and financial year that `today` falls in. */
export function disbursementTotals(
  rows: Disbursement[],
  today: string
): DisbursementTotals {
  const year = financialYearOf(today)

  const total = (keep: (row: Disbursement) => boolean): DisbursementTotal => {
    const kept = rows.filter(keep)
    return {
      amount: kept.reduce((sum, row) => sum + row.amount, 0),
      count: kept.length,
    }
  }
  return {
    month: total(
      (r) => r.status === "paid" && r.date.slice(0, 7) === today.slice(0, 7)
    ),
    pending: total((r) => r.status === "pending"),
    year: total((r) => r.status === "paid" && financialYearOf(r.date) === year),
    monthLabel: new Date(`${today}T00:00:00Z`).toLocaleDateString("en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }),
    yearLabel: financialYearLabel(year),
  }
}
