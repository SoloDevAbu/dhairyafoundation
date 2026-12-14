import type {
  BloodGroup,
  BloodRequestStatus,
  BloodRequestUrgency,
} from "@workspace/shared"

/** Display form of a blood group, with a real minus sign (A− not A-). */
export function formatBloodGroup(group: BloodGroup | string): string {
  return group.replace("-", "−")
}

/** Urgency choices on the public form, most urgent first. */
export const URGENCY_OPTIONS: readonly {
  value: BloodRequestUrgency
  label: string
}[] = [
  { value: "critical", label: "Critical" },
  { value: "urgent", label: "Within 24 hrs" },
  { value: "normal", label: "Planned" },
]

export const URGENCY_LABELS: Record<BloodRequestUrgency, string> = {
  critical: "Critical",
  urgent: "Within 24 hrs",
  normal: "Planned",
}

type Tone = "primary" | "tertiary" | "success" | "warning" | "neutral"

export const URGENCY_TONES: Record<BloodRequestUrgency, Tone> = {
  critical: "primary",
  urgent: "warning",
  normal: "neutral",
}

export const BLOOD_REQUEST_STATUS_META: Record<
  BloodRequestStatus,
  { label: string; tone: Tone; terminal: boolean }
> = {
  open: { label: "Open", tone: "primary", terminal: false },
  in_progress: { label: "In progress", tone: "warning", terminal: false },
  fulfilled: { label: "Fulfilled", tone: "success", terminal: true },
  cancelled: { label: "Cancelled", tone: "neutral", terminal: true },
  expired: { label: "Expired", tone: "neutral", terminal: true },
}

/**
 * Mirrors the backend rule in `public-blood-request`: a request is an
 * emergency (and is auto-broadcast) when it is urgent/critical or needed
 * within 24 hours.
 */
export function isEmergencyRequest(
  urgency: BloodRequestUrgency,
  neededBy: string | null | undefined,
  now = Date.now()
): boolean {
  if (urgency === "urgent" || urgency === "critical") return true
  if (!neededBy) return false
  const time = Date.parse(neededBy)
  return !Number.isNaN(time) && time <= now + 24 * 60 * 60 * 1000
}

/** Days left before a donor can give blood again (0 when eligible). */
export const DONOR_COOLDOWN_DAYS = 90

export function cooldownDaysLeft(
  lastDonatedOn: string | null | undefined,
  today = new Date()
): number {
  if (!lastDonatedOn) return 0
  const [y, m, d] = lastDonatedOn.split("-").map(Number)
  if (!y || !m || !d) return 0
  const last = Date.UTC(y, m - 1, d)
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const passed = Math.floor((now - last) / 86_400_000)
  return Math.max(0, DONOR_COOLDOWN_DAYS - passed)
}

/** Date (YYYY-MM-DD) a donor becomes eligible again. */
export function nextDonationDate(lastDonatedOn: string): string {
  const [y, m, d] = lastDonatedOn.split("-").map(Number)
  const next = new Date(Date.UTC(y!, m! - 1, d! + DONOR_COOLDOWN_DAYS))
  return next.toISOString().slice(0, 10)
}

export const CONTACT_STATUS_META: Record<
  "open" | "responded" | "closed",
  { label: string; tone: Tone }
> = {
  open: { label: "Open", tone: "primary" },
  responded: { label: "Responded", tone: "tertiary" },
  closed: { label: "Closed", tone: "neutral" },
}
