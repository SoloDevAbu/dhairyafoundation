/** V2 driver review: the evidence shown and how choices become one request. */

import type {
  AdminReviewDriverDecisions,
  AmbulanceCategory,
} from "@workspace/shared"

export type ReviewState = "pending" | "approved" | "rejected"

/** One thing the admin must check before a driver can be approved. */
export type ReviewItem = {
  /** `document:<type>`, `portrait`, `ambulance_photo`, `ambulance`, `facility:<id>` or `service_city`. */
  key: string
  group: "Documents" | "Photos" | "Ambulance" | "Service city"
  label: string
  detail: string | null
  /** Decision already saved for this item, e.g. from an earlier round. */
  state: ReviewState
  reason: string | null
  /** Short-lived signed link and its type, for files. */
  file: { url: string | null; isImage: boolean } | null
}

export type DriverReview = {
  items: ReviewItem[]
  category: AmbulanceCategory | null
  ratePaisePerKm: number | null
  cityLabel: string | null
  cityActive: boolean
  model: string | null
  registrationNumber: string | null
  /** Earlier review rounds, newest first. */
  history: {
    round: number
    decision: "approved" | "rejected"
    reason: string | null
    at: string
  }[]
}

export type Choice = { state: ReviewState; reason: string }
export type Choices = Record<string, Choice>

export const MIN_REJECT_REASON = 3

export const CATEGORY_LABELS: Record<AmbulanceCategory, string> = {
  basic: "Basic",
  medium: "Medium",
  advanced: "Advanced",
}

export const ratePerKm = (paise: number) => {
  const rupees = paise / 100
  return `₹${Number.isInteger(rupees) ? rupees : rupees.toFixed(2)}/km`
}

export const initialChoices = (items: ReviewItem[]): Choices =>
  Object.fromEntries(
    items.map((i) => [i.key, { state: i.state, reason: i.reason ?? "" }])
  )

/** Counts, and whether the application can be approved or sent back. */
export function reviewProgress(items: ReviewItem[], choices: Choices) {
  const picked = items.map((i) => choices[i.key])
  const approved = picked.filter((c) => c?.state === "approved").length
  const rejected = picked.filter((c) => c?.state === "rejected")
  return {
    approved,
    rejected: rejected.length,
    total: items.length,
    canApprove: items.length > 0 && approved === items.length,
    missingReason: rejected.some(
      (c) => c!.reason.trim().length < MIN_REJECT_REASON
    ),
  }
}

/** The `decisions` object `admin_review_driver` expects. Undecided items are left out. */
export function buildDecisions(
  decision: "approved" | "rejected",
  choices: Choices
): AdminReviewDriverDecisions {
  const result: AdminReviewDriverDecisions = { application_decision: decision }
  for (const [key, choice] of Object.entries(choices)) {
    if (choice.state === "pending") continue
    const rejected = choice.state === "rejected"
    const reason = rejected ? { reason: choice.reason.trim() } : {}
    const checked = {
      status: rejected ? ("rejected" as const) : ("verified" as const),
      ...reason,
    }
    const reviewed = {
      status: rejected ? ("rejected" as const) : ("approved" as const),
      ...reason,
    }

    if (key.startsWith("document:")) {
      const type = key.slice("document:".length)
      result.documents = { ...result.documents, [type]: checked }
    } else if (key.startsWith("facility:")) {
      const id = key.slice("facility:".length)
      result.facilities = { ...result.facilities, [id]: checked }
    } else if (
      key === "portrait" ||
      key === "ambulance_photo" ||
      key === "ambulance" ||
      key === "service_city"
    ) {
      result[key] = reviewed
    }
  }
  return result
}
