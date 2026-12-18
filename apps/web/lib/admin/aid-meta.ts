// Labels, tones and view types for medical aid (ADR-015). Safe for client
// components; the data itself is loaded in `lib/admin/aid.ts`.

import type { BloodRequestUrgency, Database } from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

export type AidStatus = Database["public"]["Enums"]["aid_application_status"]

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

export const AID_URGENCIES = ["critical", "urgent", "normal"] as const

export const URGENCY_META: Record<
  BloodRequestUrgency,
  { label: string; tone: Tone }
> = {
  critical: { label: "Critical", tone: "primary" },
  urgent: { label: "Urgent", tone: "warning" },
  normal: { label: "Planned", tone: "neutral" },
}

export const AID_SOURCE_LABELS: Record<string, string> = {
  website: "Website",
  phone: "Phone call",
  referral: "Referral",
  walk_in: "Walk-in",
}

/** One row of the applications queue. Amounts are in rupees. */
export type AidApplication = {
  id: string
  reference: string
  patient: string
  source: string
  hospital: string
  city: string
  treatment: string
  amountRequested: number
  urgency: BloodRequestUrgency
  status: AidStatus
  verifier: string | null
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
  decidedAt: string | null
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

export type DocumentStatus = "verified" | "pending" | "rejected"

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; tone: Tone }
> = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Pending review", tone: "warning" },
  rejected: { label: "Re-upload needed", tone: "primary" },
}

export const DOCUMENT_KIND_LABELS: Record<string, string> = {
  cost_estimate: "Hospital cost estimate",
  medical_report: "Medical report",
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

/** Checklist keys accepted by `admin_set_aid_checklist_item`. */
export const CHECKLIST_ITEMS = [
  { key: "identity", label: "Identity verified (Aadhaar / voter ID)" },
  { key: "admission", label: "Admission / treatment confirmed with hospital" },
  { key: "cost_estimate", label: "Hospital estimate on letterhead checked" },
  { key: "income", label: "Family income proof checked" },
  { key: "hospital_account", label: "Hospital bank details verified" },
  { key: "no_duplicate", label: "No other active aid for this patient" },
] as const

export type ChecklistKey = (typeof CHECKLIST_ITEMS)[number]["key"]

export type ChecklistItem = {
  key: ChecklistKey
  label: string
  done: boolean
  by: string | null
  at: string | null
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
  adminNotes: string | null
  duplicates: DuplicateMatch[]
  documents: CaseDocument[]
  checklist: ChecklistItem[]
  timeline: TimelineEvent[]
}

/** The case is still being worked on (not decided, paid or finished). */
export const isOpenForReview = (status: AidStatus) =>
  status === "new" ||
  status === "under_verification" ||
  status === "committee_review"

export const isFinal = (status: AidStatus) =>
  status === "rejected" || status === "closed"
