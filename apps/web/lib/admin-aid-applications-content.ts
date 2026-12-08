// Sample data for the admin Medical Aid Applications queue.
// TODO(data): load from Supabase (medical_aid_applications) with real counts.

import type { UrgencyLevel } from "@workspace/shared/types"

import type { Tone } from "@/lib/admin-dashboard-content"

export const AID_STATUSES = [
  "new",
  "under_verification",
  "committee_review",
  "approved",
  "partially_approved",
  "paid",
  "closed",
] as const

export type AidStatus = (typeof AID_STATUSES)[number]

export const AID_STATUS_META: Record<AidStatus, { label: string; tone: Tone }> =
  {
    new: { label: "New", tone: "primary" },
    under_verification: { label: "Under verification", tone: "warning" },
    committee_review: { label: "Committee review", tone: "tertiary" },
    approved: { label: "Approved", tone: "success" },
    partially_approved: { label: "Partially approved", tone: "success" },
    paid: { label: "Paid", tone: "primary" },
    closed: { label: "Closed", tone: "neutral" },
  }

/** Pipeline stages, in order. A stage can group several statuses. */
export const AID_STAGES = [
  { key: "new", label: "New", statuses: ["new"], tone: "primary", total: 14 },
  {
    key: "under_verification",
    label: "Under verification",
    statuses: ["under_verification"],
    tone: "warning",
    total: 22,
  },
  {
    key: "committee_review",
    label: "Committee review",
    statuses: ["committee_review"],
    tone: "tertiary",
    total: 9,
  },
  {
    key: "approved",
    label: "Approved / Partial",
    statuses: ["approved", "partially_approved"],
    tone: "success",
    total: 11,
  },
  {
    key: "paid",
    label: "Paid",
    statuses: ["paid"],
    tone: "primary",
    total: 38,
  },
  {
    key: "closed",
    label: "Closed",
    statuses: ["closed"],
    tone: "neutral",
    total: 124,
  },
] as const satisfies readonly {
  key: string
  label: string
  statuses: readonly AidStatus[]
  tone: Tone
  /** Queue-wide count (the table below shows one page). */
  total: number
}[]

export type AidStageKey = (typeof AID_STAGES)[number]["key"]

/** Admin wording for the shared urgency levels. */
export const URGENCY_META: Record<UrgencyLevel, { label: string; tone: Tone }> =
  {
    critical: { label: "Critical", tone: "primary" },
    within_24_hours: { label: "Urgent", tone: "warning" },
    planned: { label: "Planned", tone: "neutral" },
  }

export const AMOUNT_RANGES = [
  { key: "under_50k", label: "Under ₹50,000", min: 0, max: 50_000 },
  { key: "50k_1l", label: "₹50,000 – ₹1,00,000", min: 50_000, max: 100_000 },
  { key: "over_1l", label: "Over ₹1,00,000", min: 100_000, max: Infinity },
] as const

export type AidSource = "Phone call" | "Website" | "Referral" | "Walk-in"

export type AidApplication = {
  id: string
  patient: string
  source: AidSource
  hospital: string
  city: string
  treatment: string
  amountRequested: number
  urgency: UrgencyLevel
  status: AidStatus
  verifier: string | null
  /** ISO date (yyyy-mm-dd) the application was received. */
  receivedOn: string
  daysPending: number
}

export const AID_APPLICATIONS: AidApplication[] = [
  {
    id: "AID-2026-0418",
    patient: "Ramesh Kulkarni",
    source: "Phone call",
    hospital: "Criticare Hospital",
    city: "Yavatmal",
    treatment: "Cardiac Bypass (CABG)",
    amountRequested: 120_000,
    urgency: "critical",
    status: "under_verification",
    verifier: "Arjun Nair",
    receivedOn: "2026-12-05",
    daysPending: 1,
  },
  {
    id: "AID-2026-0417",
    patient: "Sunita More",
    source: "Website",
    hospital: "Sahyadri Specialty",
    city: "Pune",
    treatment: "Neonatal ICU Care",
    amountRequested: 85_000,
    urgency: "critical",
    status: "committee_review",
    verifier: "Kavita Deshmukh",
    receivedOn: "2026-12-04",
    daysPending: 2,
  },
  {
    id: "AID-2026-0415",
    patient: "Prakash Jadhav",
    source: "Referral",
    hospital: "VNMC Medical College",
    city: "Yavatmal",
    treatment: "Renal Dialysis & Stent",
    amountRequested: 48_000,
    urgency: "within_24_hours",
    status: "approved",
    verifier: "Arjun Nair",
    receivedOn: "2026-12-03",
    daysPending: 3,
  },
  {
    id: "AID-2026-0411",
    patient: "Meena Pawar",
    source: "Walk-in",
    hospital: "Orange City Hospital",
    city: "Nagpur",
    treatment: "Chemotherapy Cycle 3",
    amountRequested: 65_000,
    urgency: "planned",
    status: "partially_approved",
    verifier: "Sneha Joshi",
    receivedOn: "2026-12-02",
    daysPending: 4,
  },
  {
    id: "AID-2026-0409",
    patient: "Imran Shaikh",
    source: "Website",
    hospital: "St. John's Medical",
    city: "Bengaluru",
    treatment: "Orthopedic Trauma",
    amountRequested: 54_000,
    urgency: "within_24_hours",
    status: "paid",
    verifier: "Kavita Deshmukh",
    receivedOn: "2026-12-01",
    daysPending: 5,
  },
  {
    id: "AID-2026-0404",
    patient: "Vijayalakshmi Rao",
    source: "Phone call",
    hospital: "Max Super Speciality",
    city: "New Delhi",
    treatment: "Neuro Surgery",
    amountRequested: 150_000,
    urgency: "critical",
    status: "new",
    verifier: null,
    receivedOn: "2026-12-06",
    daysPending: 0,
  },
]
