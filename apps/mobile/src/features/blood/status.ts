import type { BloodRequestStatus } from "@workspace/shared/constants"

export const BLOOD_STATUS_LABELS: Record<BloodRequestStatus, string> = {
  open: "Received",
  in_progress: "In progress",
  fulfilled: "Blood arranged",
  cancelled: "Cancelled",
  expired: "Closed",
}

export const BLOOD_STATUS_TONES = {
  open: "primary",
  in_progress: "primary",
  fulfilled: "success",
  cancelled: "neutral",
  expired: "neutral",
} as const satisfies Record<BloodRequestStatus, string>
