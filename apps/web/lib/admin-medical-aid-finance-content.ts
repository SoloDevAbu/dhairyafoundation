// Sample data for the Medical Aid finance pages:
// Disbursements, Hospital Directory and Reports & Audit.
// TODO(data): load from Supabase (disbursements, partner_hospitals, reports).

import type { Kpi, Tone } from "@/lib/admin-dashboard-content"

/* ── Disbursements ─────────────────────────────────────────── */

export type DisbursementStatus = "pending" | "paid"

export const DISBURSEMENT_STATUS_META: Record<
  DisbursementStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "Pending", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
}

export type Disbursement = {
  applicationId: string
  hospital: string
  amount: number
  /** ISO date (yyyy-mm-dd). */
  date: string
  /** Bank UTR for the transfer; null until paid. */
  utr: string | null
  status: DisbursementStatus
}

export const DISBURSEMENT_KPIS: Kpi[] = [
  {
    label: "Disbursed This Month (Dec)",
    value: "₹14,85,000",
    note: "28 Hospital Transfers",
    noteTone: "success",
    mono: true,
  },
  {
    label: "Pending Payouts (Approved)",
    value: "₹3,40,000",
    note: "5 Cases Awaiting UTR",
    noteTone: "warning",
    valueTone: "warning",
    mono: true,
  },
  {
    label: "FY 2026-27 Total Disbursed",
    value: "₹1,18,40,000",
    note: "100% Direct-to-Hospital",
    noteTone: "neutral",
    mono: true,
  },
]

export const DISBURSEMENTS: Disbursement[] = [
  {
    applicationId: "AID-2026-0415",
    hospital: "VNMC Medical College, Yavatmal",
    amount: 48_000,
    date: "2026-12-01",
    utr: null,
    status: "pending",
  },
  {
    applicationId: "AID-2026-0409",
    hospital: "St. John's Medical, Bengaluru",
    amount: 54_000,
    date: "2026-11-30",
    utr: "HDFCR52026113099124",
    status: "paid",
  },
  {
    applicationId: "AID-2026-0402",
    hospital: "Sahyadri Specialty, Pune",
    amount: 110_000,
    date: "2026-11-28",
    utr: "SBINN26332104821",
    status: "paid",
  },
  {
    applicationId: "AID-2026-0396",
    hospital: "Orange City Hospital, Nagpur",
    amount: 45_000,
    date: "2026-11-26",
    utr: "ICICR52026112688310",
    status: "paid",
  },
]

/* ── Hospital directory ───────────────────────────────────── */

export type PartnerHospital = {
  name: string
  city: string
  contactName: string
  contactPhone: string
  bank: string
  /** Sample numbers only; shown masked in the UI. */
  accountNumber: string
  ifsc: string
  casesHelped: number
  totalAidPaid: number
}

export const PARTNER_HOSPITALS: PartnerHospital[] = [
  {
    name: "Criticare Hospital",
    city: "Yavatmal",
    contactName: "Mr. Anand Deshmukh",
    contactPhone: "+91 98220 44556",
    bank: "SBI",
    accountNumber: "309481000241",
    ifsc: "SBIN0004312",
    casesHelped: 42,
    totalAidPaid: 2_840_000,
  },
  {
    name: "VNMC Medical College",
    city: "Yavatmal",
    contactName: "Dr. S. Kulkarni",
    contactPhone: "+91 98220 11223",
    bank: "Bank of Baroda",
    accountNumber: "1102938475",
    ifsc: "BARB0YAVATM",
    casesHelped: 64,
    totalAidPaid: 3_115_000,
  },
  {
    name: "Sahyadri Specialty",
    city: "Pune",
    contactName: "Ms. Priya Gokhale",
    contactPhone: "+91 98501 77889",
    bank: "HDFC",
    accountNumber: "502000192837",
    ifsc: "HDFC0000148",
    casesHelped: 29,
    totalAidPaid: 2_490_000,
  },
  {
    name: "Orange City Hospital",
    city: "Nagpur",
    contactName: "Mr. Vivek Meshram",
    contactPhone: "+91 98230 99001",
    bank: "ICICI",
    accountNumber: "004105009182",
    ifsc: "ICIC0000041",
    casesHelped: 31,
    totalAidPaid: 1_960_000,
  },
]

/* ── Reports & audit ──────────────────────────────────────── */

export type FundUsage = {
  label: string
  percent: number
  amount: number
  tone: Tone
}

export const FUND_USAGE: FundUsage[] = [
  {
    label: "Direct Hospital Payments",
    percent: 94.2,
    amount: 11_840_000,
    tone: "success",
  },
  {
    label: "Emergency Medicine & Diagnostics",
    percent: 3.8,
    amount: 478_000,
    tone: "tertiary",
  },
  {
    label: "Verification & Audit Operations",
    percent: 2.0,
    amount: 251_000,
    tone: "warning",
  },
]

export type DownloadableReport = {
  title: string
  format: "PDF" | "XLSX"
  detail: string
}

export const AUDIT_REPORTS: DownloadableReport[] = [
  {
    title: "Q3 FY26-27 Medical Aid Utilization Report",
    format: "PDF",
    detail: "112 Verified Cases · Chartered Accountant Signed",
  },
  {
    title: "November 2026 Hospital UTR Ledger",
    format: "XLSX",
    detail: "34 Direct Transfers",
  },
]

export type CaseStudy = {
  code: string
  category: string
  who: string
  place: string
  outcome: string
}

/** Anonymized: no names, phones, IDs or hospitals that identify a patient. */
export const CASE_STUDIES: CaseStudy[] = [
  {
    code: "YAV-402",
    category: "Cardiac Care",
    who: "54-year-old farmer",
    place: "Yavatmal",
    outcome:
      "Sanctioned ₹90,000 directly to hospital for emergency bypass surgery within 18 hours of verification.",
  },
  {
    code: "PUN-391",
    category: "NICU Support",
    who: "Preterm newborn",
    place: "Pune",
    outcome:
      "Sanctioned ₹75,000 for 12-day neonatal ventilator care; discharged healthy.",
  },
  {
    code: "NAG-378",
    category: "Oncology",
    who: "42-year-old daily wage earner",
    place: "Nagpur",
    outcome:
      "Sanctioned ₹45,000 across 3 chemotherapy cycles paid directly to hospital pharmacy.",
  },
]
