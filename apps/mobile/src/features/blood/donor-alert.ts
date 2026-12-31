import type { BloodGroup } from "@workspace/shared/constants"

/** What the donor said on this phone. The server keeps every "yes" itself. */
export type DonorAnswer = "yes" | "no"

/** An emergency blood alert sent to this donor. */
export type DonorAlert = {
  requestId: string
  bloodGroup: BloodGroup
  /** The alert text, used when its parts cannot be read. */
  text: string
  details: {
    units: number
    patientName: string
    hospital: string
    phone: string
  } | null
  sentAt: string
  answer: DonorAnswer | null
}

/**
 * Reads the parts of the alert text. Donors cannot open the request itself
 * (row security), so the alert is all they have. The text is written by
 * `broadcastEmergencyBloodAlert` in the backend.
 */
export function readAlertText(text: string): DonorAlert["details"] {
  const match =
    /^(\d+) unit\(s\) of \S+ needed for (.+?) at (.+)\. Contact: (\+?\d{10,15})\.$/.exec(
      text.trim()
    )
  if (!match) return null
  return {
    units: Number(match[1]),
    patientName: match[2]!,
    hospital: match[3]!,
    phone: match[4]!,
  }
}

export function sentAgo(iso: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (minutes < 1) return "Just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.floor(hours / 24)
  return `${days} day${days === 1 ? "" : "s"} ago`
}
