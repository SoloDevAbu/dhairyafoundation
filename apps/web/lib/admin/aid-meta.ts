// Labels, tones and view types for medical aid (docs/decisions/B03-medical-aid.md). Safe for client
// components; the data itself is loaded in `lib/admin/aid.ts`.

import type { Tone } from "@/lib/admin-dashboard-content"

/** Same values as the check on `medical_aid_applications.status`. */
export type AidStatus =
  | "new"
  | "under_verification"
  | "committee_review"
  | "approved"
  | "partially_approved"
  | "rejected"
  | "paid"
  | "closed"

export const AID_STATUS_META: Record<AidStatus, { label: string; tone: Tone }> =
  {
    new: { label: "New", tone: "primary" },
    under_verification: { label: "Under verification", tone: "warning" },
    committee_review: { label: "Committee review", tone: "tertiary" },
    approved: { label: "Approved", tone: "success" },
    partially_approved: { label: "Partially approved", tone: "success" },
    rejected: { label: "Rejected", tone: "neutral" },
    paid: { label: "Paid", tone: "primary" },
    closed: { label: "Closed", tone: "neutral" },
  }

/** Status tabs on the applications list. "active" is everything still in progress. */
export const AID_FILTERS = [
  "active",
  "new",
  "verification",
  "committee",
  "to_pay",
  "paid",
  "closed",
  "all",
] as const

export type AidFilter = (typeof AID_FILTERS)[number]

export const AID_FILTER_TABS: { value: AidFilter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "new", label: "New" },
  { value: "verification", label: "Verifying" },
  { value: "committee", label: "Committee" },
  { value: "to_pay", label: "To pay" },
  { value: "paid", label: "Paid" },
  { value: "closed", label: "Closed / rejected" },
  { value: "all", label: "All" },
]

export const AID_FILTER_STATUSES: Record<AidFilter, AidStatus[]> = {
  active: [
    "new",
    "under_verification",
    "committee_review",
    "approved",
    "partially_approved",
  ],
  new: ["new"],
  verification: ["under_verification"],
  committee: ["committee_review"],
  to_pay: ["approved", "partially_approved"],
  paid: ["paid"],
  closed: ["closed", "rejected"],
  all: [],
}

export const AID_URGENCIES = ["urgent", "normal"] as const

export type AidUrgency = (typeof AID_URGENCIES)[number]

export const URGENCY_META: Record<AidUrgency, { label: string; tone: Tone }> = {
  urgent: { label: "Urgent", tone: "warning" },
  normal: { label: "Planned", tone: "neutral" },
}

/** One row of the applications queue. Amounts are in rupees. */
export type AidApplication = {
  id: string
  reference: string
  patient: string
  hospital: string
  city: string
  treatment: string
  amountRequested: number
  urgency: AidUrgency
  status: AidStatus
  /** ISO date (yyyy-mm-dd) the application was received. */
  receivedOn: string
  /** ISO timestamp the application was received. */
  createdAt: string
  daysPending: number
}

/** One card in the verification or committee queue. Amounts are in rupees. */
export type AidQueueItem = AidApplication & {
  phone: string
  admission: "admitted" | "scheduled"
  estimate: number
  monthlyIncome: number
  familyMembers: number
  checklistDone: number
  documents: Record<DocumentStatus, number>
  approvedAmount: number | null
  decisionNotes: string | null
  /** Last change to the case (e.g. when it reached the committee). */
  updatedAt: string
}

export const VERIFICATION_FILTERS = [
  "all",
  "new",
  "in_progress",
  "ready",
] as const
export type VerificationFilter = (typeof VERIFICATION_FILTERS)[number]

export const COMMITTEE_FILTERS = ["awaiting", "decided"] as const
export type CommitteeFilter = (typeof COMMITTEE_FILTERS)[number]

export type DocumentStatus = "verified" | "pending" | "rejected" | "superseded"

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; tone: Tone }
> = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Pending review", tone: "warning" },
  rejected: { label: "Re-upload needed", tone: "primary" },
  superseded: { label: "Replaced", tone: "neutral" },
}

export const DOCUMENT_KIND_LABELS: Record<string, string> = {
  cost_estimate: "Hospital cost estimate",
  medical_reports: "Medical report",
  id_income_proof: "ID / income proof",
}

export type CaseDocument = {
  id: string
  name: string
  kind: string
  size: string
  uploadedOn: string
  status: DocumentStatus
  /** Short-lived signed URL, or null if it could not be created. */
  url: string | null
}

/** Checks the backend needs before a case can go to the committee. */
export const CHECKLIST_ITEMS = [
  { key: "identity", label: "Identity verified (Aadhaar / voter ID)" },
  {
    key: "hospital",
    label: "Admission, estimate and bank details confirmed with hospital",
  },
  { key: "income", label: "Family income proof checked" },
] as const

export type ChecklistKey = (typeof CHECKLIST_ITEMS)[number]["key"]

export type ChecklistItem = {
  key: ChecklistKey
  label: string
  done: boolean
}

export type TimelineEvent = {
  at: string
  title: string
  detail?: string
  tone: Tone
}

export type DuplicateMatch = {
  reference: string
  matchedOn: string
  status: AidStatus
  paid: number | null
  receivedOn: string
}

/**
 * Tabs of the case page, also used in `?tab=`. Kept here, not in the client
 * component: a server page cannot read plain values from a "use client" file.
 */
export const CASE_TABS = [
  "overview",
  "documents",
  "checklist",
  "committee",
  "payment",
  "timeline",
] as const

export type CaseTab = (typeof CASE_TABS)[number]

export type AidCase = AidApplication & {
  ageGender: string
  applicant: string
  relation: string
  primaryPhone: string
  altPhone: string | null
  email: string | null
  address: string
  applicantCity: string
  admission: string
  hospitalFull: string
  doctor: string
  hospitalEstimate: number
  monthlyIncome: number
  familyMembers: number
  otherSupport: string | null
  submittedOn: string
  approvedAmount: number | null
  decisionNotes: string | null
  decidedAt: string | null
  paidAmount: number | null
  paymentReference: string | null
  paidOn: string | null
  /** Admin who started verification, from the audit log. */
  verifier: string | null
  duplicates: DuplicateMatch[]
  documents: CaseDocument[]
  checklist: ChecklistItem[]
  timeline: TimelineEvent[]
}
