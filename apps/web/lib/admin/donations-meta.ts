/** Admin donations: types, labels and small pure helpers. */

import type { DonationStatus } from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

export const DONATION_STATUS_META: Record<
  DonationStatus,
  { label: string; tone: Tone }
> = {
  captured: { label: "Received", tone: "success" },
  created: { label: "Not paid", tone: "neutral" },
  authorized: { label: "Processing", tone: "warning" },
  failed: { label: "Failed", tone: "primary" },
  refunded: { label: "Refunded", tone: "neutral" },
}

export type DonationTab = DonationStatus | "all"
export const DONATION_TABS: { value: DonationTab; label: string }[] = [
  { value: "all", label: "All" },
  ...(Object.keys(DONATION_STATUS_META) as DonationStatus[]).map((value) => ({
    value,
    label: DONATION_STATUS_META[value].label,
  })),
]

export type DonationFilter = {
  tab: DonationTab
  tax: "yes" | "no" | null
  /** India days (`YYYY-MM-DD`), both included. */
  from: string | null
  to: string | null
}

export type AdminDonation = {
  id: string
  orderId: string
  paymentId: string | null
  createdAt: string
  capturedAt: string | null
  donor: string
  email: string | null
  phone: string | null
  /** Full PAN: show it only in the detail panel. */
  pan: string | null
  address: string | null
  amountPaise: number
  requires80g: boolean
  status: DonationStatus
  receiptNumber: string | null
  notes: string | null
  failureReason: string | null
}

/** "ABCDE1234F" → "XXXXX1234X", the same mask as the donor's receipt. */
export const maskPan = (pan: string | null) =>
  pan?.length === 10 ? `XXXXX${pan.slice(5, 9)}X` : null

const RECONCILE_AFTER_MS = 10 * 60 * 1000

/** Unfinished payments older than 10 minutes can be checked with Razorpay. */
export const canReconcile = (
  d: Pick<AdminDonation, "status" | "createdAt">,
  now = Date.now()
) =>
  (d.status === "created" || d.status === "authorized") &&
  now - Date.parse(d.createdAt) > RECONCILE_AFTER_MS

export const DONATION_EXPORT_HEADER = [
  "Date",
  "Donor",
  "Amount (INR)",
  "80G",
  "PAN (masked)",
  "Status",
  "Receipt No",
  "Razorpay Order",
  "Razorpay Payment",
]
