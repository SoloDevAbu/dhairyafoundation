/** Volunteer application types and wording, shared by server and client. */
import type { Database } from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"
import type {
  VolunteerAvailability,
  VolunteerInterest,
} from "@/lib/volunteer-content"

export const VOLUNTEER_STATUSES = ["pending", "approved", "rejected"] as const
export type VolunteerStatus = (typeof VOLUNTEER_STATUSES)[number]
/** What an admin can decide. The backend keeps a decision for good. */
export type VolunteerDecision = Exclude<VolunteerStatus, "pending">

export const VOLUNTEER_NOTES_MAX = 2000

export const VOLUNTEER_STATUS_META: Record<
  VolunteerStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "Pending", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "primary" },
}

export const VOLUNTEER_COLUMNS =
  "id, reference, full_name, email, phone, date_of_birth, city, occupation, interests, availability, motivation, status, admin_notes, reviewed_at, created_at"

type Row = Database["public"]["Tables"]["volunteer_applications"]["Row"]

/** One application. Check constraints in the database limit the text values. */
export type VolunteerApplication = Pick<
  Row,
  | "id"
  | "reference"
  | "full_name"
  | "email"
  | "phone"
  | "date_of_birth"
  | "city"
  | "occupation"
  | "motivation"
  | "admin_notes"
  | "reviewed_at"
  | "created_at"
> & {
  interests: VolunteerInterest[]
  availability: VolunteerAvailability
  status: VolunteerStatus
}

/** A date or timestamp as a day in India, e.g. "29 Dec 2026". */
export const volunteerDate = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
