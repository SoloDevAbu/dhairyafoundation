/** Complaints: types, labels and small pure helpers. */

import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  type ComplaintCategory,
  type ComplaintStatus,
} from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

export const COMPLAINT_CATEGORY_LABELS: Record<ComplaintCategory, string> = {
  overcharging: "Overcharging",
  rider_behavior: "Driver behaviour",
  delay: "Delay",
  safety: "Safety",
  vehicle_condition: "Ambulance condition",
  other: "Other",
}

export const COMPLAINT_STATUS_META: Record<
  ComplaintStatus,
  { label: string; tone: Tone }
> = {
  open: { label: "Open", tone: "primary" },
  in_review: { label: "In review", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
  dismissed: { label: "Dismissed", tone: "neutral" },
}

export type ComplaintFilter = ComplaintStatus | "all"

export const COMPLAINT_TABS: { value: ComplaintFilter; label: string }[] = [
  ...COMPLAINT_STATUSES.map((value) => ({
    value,
    label: COMPLAINT_STATUS_META[value].label,
  })),
  { value: "all", label: "All" },
]

export const isComplaintCategory = (
  value: string | undefined
): value is ComplaintCategory =>
  COMPLAINT_CATEGORIES.some((category) => category === value)

export type ComplaintRow = {
  id: string
  category: string
  description: string
  status: ComplaintStatus
  createdAt: string
  reporter: { id: string; name: string; phone: string | null }
  /** The driver the complaint is about; null for general complaints. */
  driver: { id: string; name: string } | null
  booking: { id: string; code: string } | null
  owner: { id: string; name: string } | null
  notes: string | null
  resolvedBy: string | null
  resolvedAt: string | null
}

export type ComplaintAction = "in_review" | "resolved" | "dismissed"

/** What an admin may do next. Closed complaints are final in the backend. */
export function complaintActions(status: ComplaintStatus): ComplaintAction[] {
  return status === "open" || status === "in_review"
    ? ["in_review", "resolved", "dismissed"]
    : []
}

/** Resolving or dismissing needs an answer of at least 3 characters. */
export const needsNotes = (action: ComplaintAction) => action !== "in_review"

export const complaintCategoryLabel = (category: string) =>
  isComplaintCategory(category)
    ? COMPLAINT_CATEGORY_LABELS[category]
    : COMPLAINT_CATEGORY_LABELS.other
