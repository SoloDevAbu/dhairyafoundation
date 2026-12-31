// Labels, colours and small pure helpers for the admin rider pages.
// Safe to import from client components (no server-only code here).

import {
  RIDER_DOCUMENT_TYPES,
  type DocumentVerificationStatus,
  type RiderApprovalStatus,
  type RiderDocumentType,
  type RiderVehicleType,
} from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

export const RIDER_STATUS_META: Record<
  RiderApprovalStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "Pending", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "neutral" },
  suspended: { label: "Suspended", tone: "primary" },
}

export const VEHICLE_TYPE_LABELS: Record<RiderVehicleType, string> = {
  basic_life_support: "Basic Life Support (BLS)",
  advanced_life_support: "Advanced Life Support (ALS)",
  patient_transport: "Patient Transport",
}

export const VEHICLE_TYPE_SHORT: Record<RiderVehicleType, string> = {
  basic_life_support: "BLS",
  advanced_life_support: "ALS",
  patient_transport: "Transport",
}

/**
 * Label for a vehicle type, tolerating values added later on the backend.
 * V2 drivers have no legacy vehicle type, so null shows a dash.
 */
export const vehicleTypeLabel = (type: string | null, short = false) =>
  (short ? VEHICLE_TYPE_SHORT : VEHICLE_TYPE_LABELS)[
    type as RiderVehicleType
  ] ??
  type ??
  "—"

export const APPLICATION_SOURCE_LABELS: Record<string, string> = {
  mobile_app: "Mobile app",
  public_web: "Website",
}

export const DOCUMENT_TYPE_LABELS: Record<RiderDocumentType, string> = {
  driving_license: "Driving License",
  aadhaar_or_id: "Aadhaar / Government ID",
  vehicle_rc: "Vehicle RC",
  vehicle_insurance: "Vehicle Insurance",
  ambulance_permit: "Ambulance Permit / Fitness",
  profile_photo: "Profile Photo",
}

export const DOCUMENT_STATUS_META: Record<
  DocumentVerificationStatus | "missing",
  { label: string; tone: Tone }
> = {
  pending: { label: "To review", tone: "warning" },
  verified: { label: "Verified", tone: "success" },
  rejected: { label: "Rejected", tone: "primary" },
  missing: { label: "Not uploaded", tone: "neutral" },
}

/** One uploaded KYC file, as the admin pages use it. */
export type RiderDocument = {
  id: string
  type: RiderDocumentType
  status: DocumentVerificationStatus
  mimeType: string
  sizeBytes: number
  rejectionReason: string | null
  /** ISO timestamp. */
  uploadedAt: string
  /** Short-lived signed URL made on the server; null if it could not be made. */
  url: string | null
}

/** One row of the six-document checklist. */
export type ChecklistItem = {
  type: RiderDocumentType
  label: string
  /** The latest upload of this type, if any. */
  document: RiderDocument | null
  status: DocumentVerificationStatus | "missing"
}

/**
 * The six required documents in a fixed order, each with its latest upload
 * (a rider uploads again after a rejection; the newest file counts).
 */
export function documentChecklist(documents: RiderDocument[]): ChecklistItem[] {
  return RIDER_DOCUMENT_TYPES.map((type) => {
    const latest =
      documents
        .filter((d) => d.type === type)
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))[0] ?? null
    return {
      type,
      label: DOCUMENT_TYPE_LABELS[type],
      document: latest,
      status: latest?.status ?? "missing",
    }
  })
}

/** How many of the six documents are uploaded and verified. */
export function checklistProgress(items: ChecklistItem[]) {
  return {
    total: items.length,
    uploaded: items.filter((i) => i.document).length,
    verified: items.filter((i) => i.status === "verified").length,
  }
}

/** "+919822055443" → "+91 98220 55443". */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "—"
  if (phone.startsWith("+91") && phone.length === 13) {
    return `+91 ${phone.slice(3, 8)} ${phone.slice(8)}`
  }
  return phone
}

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
})
const rupeesAndPaise = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** Paise → "₹1,250" (or "₹12.50" when there are paise). */
export const formatPaise = (paise: number) =>
  (paise % 100 === 0 ? rupees : rupeesAndPaise).format(paise / 100)

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
})

const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  day: "2-digit",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
})

/** ISO timestamp → "14 Dec 2026". */
export const formatDay = (iso: string | null | undefined) =>
  iso ? dateFmt.format(new Date(iso)) : "—"

/** ISO timestamp → "14 Dec, 3:45 pm". */
export const formatDateTime = (iso: string | null | undefined) =>
  iso ? dateTimeFmt.format(new Date(iso)) : "—"

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return "never"
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (seconds < 60) return "just now"
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  return `${days} day${days === 1 ? "" : "s"} ago`
}

/** File size for people: "820 KB", "1.4 MB". */
export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
