// Sample data for a single Medical Aid case (the review screen).
// TODO(data): load the case, its documents and audit trail from Supabase.

import {
  AID_APPLICATIONS,
  type AidApplication,
} from "@/lib/admin-aid-applications-content"
import type { Tone } from "@/lib/admin-dashboard-content"

export type DocumentStatus = "verified" | "pending" | "rejected"

export const DOCUMENT_STATUS_META: Record<
  DocumentStatus,
  { label: string; tone: Tone }
> = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Pending review", tone: "warning" },
  rejected: { label: "Re-upload needed", tone: "primary" },
}

export type CaseDocument = {
  name: string
  kind: string
  uploadedOn: string
  status: DocumentStatus
}

export type ChecklistItem = { label: string; done: boolean }

export type TimelineEvent = {
  at: string
  title: string
  detail?: string
  tone: Tone
}

export type DuplicateMatch = {
  matchedOn: string
  previousId: string
  disbursed: number
  ago: string
}

export type AidCase = AidApplication & {
  ageGender: string
  attendant: string
  primaryPhone: string
  hospitalFull: string
  doctor: string
  hospitalEstimate: number
  incomeNotes: string
  submittedOn: string
  paymentRule: string
  duplicate: DuplicateMatch | null
  documents: CaseDocument[]
  checklist: ChecklistItem[]
  committeeMembers: string[]
  timeline: TimelineEvent[]
}

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { label: "Identity verified (Aadhaar / voter ID)", done: false },
  { label: "Income proof below ₹25,000/month", done: false },
  { label: "Hospital estimate on letterhead", done: false },
  { label: "Treating doctor confirmed by phone", done: false },
  { label: "No other active aid from dhairyafoundation", done: false },
  { label: "Hospital bank details verified", done: false },
]

const DEFAULT_COMMITTEE = [
  "Dr. Rajesh Mehta (Chair)",
  "Kavita Deshmukh",
  "Adv. Nilesh Rane",
]

/** Extra detail we only have for some sample cases. */
const CASE_DETAILS: Record<string, Partial<AidCase>> = {
  "AID-2026-0418": {
    ageGender: "54 yrs · Male",
    attendant: "Suresh Kulkarni (Son)",
    primaryPhone: "+91 98220 11223",
    hospitalFull: "Criticare Hospital, Yavatmal",
    doctor: "Dr. A. Deshpande (Cardiothoracic)",
    hospitalEstimate: 240_000,
    incomeNotes:
      "₹11,500/month (agricultural labor). Ayushman Bharat exhausted on prior stenting.",
    submittedOn: "30 Nov 2026",
    duplicate: {
      matchedOn: "Phone number +91 98220 11223 or Aadhaar last-4 7821",
      previousId: "AID-2025-0912",
      disbursed: 25_000,
      ago: "7 months ago",
    },
    documents: [
      {
        name: "Hospital estimate (CABG)",
        kind: "PDF · 2 pages",
        uploadedOn: "30 Nov",
        status: "verified",
      },
      {
        name: "Aadhaar card — patient",
        kind: "Image",
        uploadedOn: "30 Nov",
        status: "verified",
      },
      {
        name: "Income certificate (Tehsildar)",
        kind: "PDF",
        uploadedOn: "1 Dec",
        status: "pending",
      },
      {
        name: "Angiography report",
        kind: "PDF · 4 pages",
        uploadedOn: "1 Dec",
        status: "pending",
      },
    ],
    checklist: [
      { label: "Identity verified (Aadhaar / voter ID)", done: true },
      { label: "Income proof below ₹25,000/month", done: true },
      { label: "Hospital estimate on letterhead", done: true },
      { label: "Treating doctor confirmed by phone", done: true },
      { label: "No other active aid from dhairyafoundation", done: false },
      { label: "Hospital bank details verified", done: false },
    ],
    timeline: [
      {
        at: "30 Nov, 10:42",
        title: "Application received by phone",
        detail: "Logged by helpline desk",
        tone: "neutral",
      },
      {
        at: "30 Nov, 11:05",
        title: "Assigned to Arjun Nair",
        tone: "tertiary",
      },
      {
        at: "1 Dec, 09:30",
        title: "Hospital estimate verified",
        detail: "Called Criticare billing desk",
        tone: "success",
      },
      {
        at: "1 Dec, 16:12",
        title: "Possible duplicate flagged",
        detail: "Matches AID-2025-0912",
        tone: "warning",
      },
    ],
  },
}

export function getAidCase(id: string): AidCase | null {
  const base = AID_APPLICATIONS.find((a) => a.id === id)
  if (!base) return null
  return {
    ageGender: "",
    attendant: "",
    primaryPhone: "",
    hospitalFull: `${base.hospital}, ${base.city}`,
    doctor: "",
    hospitalEstimate: base.amountRequested,
    incomeNotes: "",
    submittedOn: base.receivedOn,
    paymentRule: "Paid directly to hospital",
    duplicate: null,
    documents: [],
    checklist: DEFAULT_CHECKLIST,
    committeeMembers: DEFAULT_COMMITTEE,
    timeline: [
      {
        at: base.receivedOn,
        title: `Application received (${base.source})`,
        tone: "neutral",
      },
    ],
    ...base,
    ...CASE_DETAILS[id],
  }
}
