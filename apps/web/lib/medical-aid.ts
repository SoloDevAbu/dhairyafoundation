/** Public medical aid helpers: status wording and document checks. */
import { MEDICAL_AID_FILE_TYPES } from "@workspace/shared/schemas"

const MAX_FILE_BYTES = 5 * 1024 * 1024
const FILE_TYPES: readonly string[] = MEDICAL_AID_FILE_TYPES

/** Message when the attached files can't be sent, else null. */
export function aidFilesError(files: File[], max: number): string | null {
  if (files.length === 0) return "Please attach this document."
  if (files.length > max)
    return `Attach at most ${max} file${max === 1 ? "" : "s"}.`
  if (files.some((file) => file.size > MAX_FILE_BYTES))
    return "Each file must be 5 MB or smaller."
  if (files.some((file) => !FILE_TYPES.includes(file.type)))
    return "Use PDF, JPG, PNG or WebP files."
  return null
}

/** `public-track-aid-application` response. */
export type AidTracking = {
  reference: string
  status: string
  created_at: string
  updated_at: string
  paid_on: string | null
}

const STATUS: Record<string, { label: string; text: string }> = {
  new: {
    label: "Received",
    text: "We have your application. Our team will call you to check the details.",
  },
  under_verification: {
    label: "Being checked",
    text: "We are checking your details and documents with the hospital.",
  },
  committee_review: {
    label: "With the committee",
    text: "The checks are done. Our committee is making a decision.",
  },
  approved: {
    label: "Approved",
    text: "Your application is approved. We will pay the hospital directly.",
  },
  partially_approved: {
    label: "Partly approved",
    text: "Part of the amount is approved. We will pay the hospital directly.",
  },
  rejected: {
    label: "Not approved",
    text: "We could not approve this application. Call us if you have questions.",
  },
  paid: {
    label: "Paid to the hospital",
    text: "The approved amount has been paid to the hospital.",
  },
  closed: {
    label: "Closed",
    text: "The hospital was paid and this case is complete.",
  },
}

export const aidStatusText = (status: string) =>
  STATUS[status] ?? {
    label: "In progress",
    text: "Call us for the latest update on your application.",
  }

/** Date in India, e.g. "29 Dec 2026". */
export const aidDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
