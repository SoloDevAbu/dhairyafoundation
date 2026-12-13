// Sample data for the admin Donor Applications review queue.
// TODO(data): load from Supabase (donor_applications) and persist decisions.

import type { BloodGroup } from "@workspace/shared/types"

import type { Tone } from "@/lib/admin-dashboard-content"

export const APPLICATION_STATUSES = [
  "pending",
  "under_review",
  "info_needed",
  "approved",
  "rejected",
] as const

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

export const APPLICATION_STATUS_META: Record<
  ApplicationStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "Pending", tone: "warning" },
  under_review: { label: "Under Review", tone: "warning" },
  info_needed: { label: "Info Needed", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "primary" },
}

/** Statuses that still need a decision from a verifier. */
export const OPEN_STATUSES: ApplicationStatus[] = [
  "pending",
  "under_review",
  "info_needed",
]

export type ScreeningAnswer = { question: string; passed: boolean }

export type DonorApplication = {
  id: string
  name: string
  phone: string
  bloodGroup: BloodGroup
  city: string
  weightKg: number
  haemoglobin: number
  status: ApplicationStatus
  screening: ScreeningAnswer[]
  notes: string
}

const screening = (
  age = true,
  tattoo = true,
  lastDonation = true
): ScreeningAnswer[] => [
  { question: "Age 18–65 & Weight 45+ kg", passed: age },
  { question: "No tattoo/surgery in last 6 months", passed: tattoo },
  { question: "Last donation > 90 days ago", passed: lastDonation },
]

export const DONOR_APPLICATIONS: DonorApplication[] = [
  {
    id: "DON-4418",
    name: "Rohan Kulkarni",
    phone: "+91 98230 11224",
    bloodGroup: "O-",
    city: "Yavatmal",
    weightKg: 68,
    haemoglobin: 14.2,
    status: "pending",
    screening: screening(),
    notes: "",
  },
  {
    id: "DON-4417",
    name: "Sneha Wagh",
    phone: "+91 97650 88210",
    bloodGroup: "A+",
    city: "Yavatmal",
    weightKg: 54,
    haemoglobin: 12.9,
    status: "approved",
    screening: screening(),
    notes: "Verified ID and Hb on call.",
  },
  {
    id: "DON-4416",
    name: "Amit Deshpande",
    phone: "+91 94221 77412",
    bloodGroup: "B+",
    city: "Pune",
    weightKg: 72,
    haemoglobin: 13.6,
    status: "info_needed",
    screening: screening(true, false),
    notes: "",
  },
  {
    id: "DON-4415",
    name: "Pooja Thakare",
    phone: "+91 98815 40236",
    bloodGroup: "AB+",
    city: "Yavatmal",
    weightKg: 49,
    haemoglobin: 12.6,
    status: "pending",
    screening: screening(),
    notes: "",
  },
  {
    id: "DON-4414",
    name: "Imran Shaikh",
    phone: "+91 90960 31187",
    bloodGroup: "O+",
    city: "Nagpur",
    weightKg: 81,
    haemoglobin: 15.1,
    status: "pending",
    screening: screening(),
    notes: "",
  },
  {
    id: "DON-4413",
    name: "Kiran Bhosale",
    phone: "+91 97302 55418",
    bloodGroup: "B-",
    city: "Pune",
    weightKg: 58,
    haemoglobin: 12.4,
    status: "under_review",
    screening: screening(true, true, false),
    notes: "",
  },
]

/** Total pending in the full queue (the sample list above is one page). */
export const TOTAL_PENDING_APPLICATIONS = 64
