/** Ambulance requests and bookings: types, labels and small pure helpers. */

import type {
  AmbulanceCategory,
  Database,
  FareDisputeStatus,
  Json,
  V2RequestStatus,
  V2ResponseStatus,
} from "@workspace/shared"

import type { Tone } from "@/lib/admin-dashboard-content"

import type { FareChange, Fares } from "./fare-disputes-meta"
import type { RideRating } from "./feedback-meta"

/** Every stored status, V2 and old app. */
export type BookingStatus = Database["public"]["Enums"]["booking_status"]

export type RequestTab =
  "collecting" | "no_drivers_available" | "confirmed" | "expired" | "cancelled"
export const REQUEST_TABS: { value: RequestTab; label: string }[] = [
  { value: "collecting", label: "Collecting" },
  { value: "no_drivers_available", label: "Needs follow-up" },
  { value: "confirmed", label: "Booked" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
]

export type BookingTab =
  "upcoming" | "late" | "live" | "completed" | "closed" | "legacy"
export const BOOKING_TABS: { value: BookingTab; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "late", label: "Late to start" },
  { value: "live", label: "Live" },
  { value: "completed", label: "Completed" },
  { value: "closed", label: "Cancelled / no-show" },
  { value: "legacy", label: "Old app" },
]

export type RequestRow = {
  id: string
  requester: string
  city: string
  pickupArea: string
  destinationArea: string
  distanceMetres: number
  status: V2RequestStatus
  createdAt: string
  expiresAt: string
  recipients: number
  delivered: number
  failedDeliveries: number
  accepted: number
  declined: number
  booking: { id: string; code: string } | null
}

/** A request the team should call about. */
export type FollowUp = {
  id: string
  requester: string
  city: string
  createdAt: string
  reason: string
}

/** Why a request needs a call, or null when it is fine. */
export function followUpReason(
  r: Pick<RequestRow, "status" | "recipients" | "failedDeliveries">
): string | null {
  if (r.status === "no_drivers_available") return "No driver available"
  if (r.status !== "collecting") return null
  if (r.recipients === 0) return "Not sent to any driver"
  if (r.failedDeliveries > 0) {
    return `${r.failedDeliveries} driver ${r.failedDeliveries === 1 ? "alert" : "alerts"} failed`
  }
  return null
}

export type ResponseRow = {
  id: string
  driver: string
  riderId: string
  category: AmbulanceCategory | null
  ratePaisePerKm: number | null
  estimatePaise: number | null
  status: V2ResponseStatus
  at: string | null
}

export type OpsEvent = {
  id: string
  type: string
  actorRole: string
  at: string
  /** Driver, for response events. */
  detail: string | null
}

export type RequestDetail = {
  id: string
  requester: string
  requesterPhone: string | null
  city: string
  pickupArea: string
  destinationArea: string
  distanceMetres: number
  status: V2RequestStatus
  createdAt: string
  expiresAt: string
  cancellationReason: string | null
  responses: ResponseRow[]
  events: OpsEvent[]
  booking: { id: string; code: string; scheduledStart: string | null } | null
}

export type BookingRow = {
  id: string
  code: string
  legacy: boolean
  city: string | null
  user: string
  userPhone: string | null
  driver: string | null
  driverPhone: string | null
  riderId: string | null
  vehicle: string | null
  category: AmbulanceCategory | null
  status: BookingStatus
  createdAt: string
  scheduledStart: string | null
  expectedEnd: string | null
  revision: number
  paymentMethod: "cash" | "online"
  paid: boolean
  farePaise: number
}

export type BookingDetail = BookingRow & {
  requestId: string | null
  pickupAddress: string
  pickupLandmark: string | null
  destination: string
  patientName: string | null
  patientPhone: string | null
  notes: string | null
  distanceMetres: number
  ratePaisePerKm: number
  commissionBps: number
  cancelReason: string | null
  cancelledByRole: string | null
  noShowNotes: string | null
  fares: Fares
  fareChanges: FareChange[]
  /** `none` unless the paid amounts did not match. */
  disputeStatus: FareDisputeStatus
  rating: RideRating | null
  events: OpsEvent[]
  location: {
    active: boolean
    lat: number | null
    lng: number | null
    updatedAt: string | null
    stale: boolean
  } | null
}

export const REQUEST_STATUS_META: Record<
  V2RequestStatus,
  { label: string; tone: Tone }
> = {
  created: { label: "Created", tone: "primary" },
  broadcasting: { label: "Sending", tone: "primary" },
  collecting: { label: "Collecting", tone: "primary" },
  no_drivers_available: { label: "No drivers", tone: "warning" },
  confirmed: { label: "Booked", tone: "success" },
  expired: { label: "Expired", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
}

export const RESPONSE_STATUS_META: Record<
  V2ResponseStatus,
  { label: string; tone: Tone }
> = {
  pending: { label: "No answer", tone: "neutral" },
  accepted: { label: "Accepted", tone: "primary" },
  rejected: { label: "Declined", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "warning" },
  selected: { label: "Selected", tone: "success" },
  not_selected: { label: "Not selected", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
}

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; tone: Tone }
> = {
  confirmed: { label: "Confirmed", tone: "primary" },
  driver_en_route: { label: "Driver on the way", tone: "success" },
  arrived_at_pickup: { label: "Arrived", tone: "success" },
  in_progress: { label: "In transport", tone: "success" },
  completed: { label: "Completed", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
  no_show: { label: "No-show", tone: "warning" },
  requested: { label: "Requested", tone: "primary" },
  offering: { label: "Finding driver", tone: "primary" },
  accepted: { label: "Accepted", tone: "success" },
  no_rider_available: { label: "No rider", tone: "warning" },
  cancelled_by_user: { label: "Cancelled by user", tone: "neutral" },
  cancelled_by_rider: { label: "Cancelled by rider", tone: "neutral" },
  cancelled_by_admin: { label: "Cancelled by admin", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
}

/** Statuses while the driver is on this trip. */
export const LIVE_STATUSES = [
  "driver_en_route",
  "arrived_at_pickup",
  "in_progress",
] as const satisfies readonly BookingStatus[]

/** V2 bookings can be cancelled until transport starts. */
export const canCancelBooking = (
  b: Pick<BookingRow, "status" | "legacy">
): boolean =>
  !b.legacy &&
  ["confirmed", "driver_en_route", "arrived_at_pickup"].includes(b.status)

/** No-show only after arrival, once the pickup time has passed. */
export const canRecordNoShow = (
  b: Pick<BookingRow, "status" | "legacy" | "scheduledStart">,
  now = Date.now()
): boolean =>
  !b.legacy &&
  b.status === "arrived_at_pickup" &&
  b.scheduledStart !== null &&
  now >= Date.parse(b.scheduledStart)

/** Confirmed, but the driver has not left and the pickup time has passed. */
export const isLate = (
  b: Pick<BookingRow, "status" | "scheduledStart">,
  now = Date.now()
): boolean =>
  b.status === "confirmed" &&
  b.scheduledStart !== null &&
  now > Date.parse(b.scheduledStart)

const EVENT_LABELS: Record<string, string> = {
  request_created: "Request created",
  request_broadcasted: "Sent to drivers",
  request_no_drivers_available: "No drivers available",
  request_expired: "Request expired",
  request_cancelled: "Request cancelled",
  request_confirmed: "User confirmed a driver",
  response_accepted: "Driver accepted",
  response_rejected: "Driver declined",
  response_withdrawn: "Driver withdrew",
  response_expired: "Response expired",
  response_not_selected: "Driver not selected",
  booking_created: "Booking created",
  booking_confirmed: "Booking confirmed",
  booking_rescheduled: "Pickup time changed",
  booking_cancelled: "Booking cancelled",
  booking_no_show: "No-show recorded",
  late_completion_overlap: "Trip ran into the next booking",
  fare_change_requested: "Driver asked to change the fare",
  fare_change_approved: "User approved the new fare",
  fare_change_rejected: "User rejected the new fare",
  user_fare_confirmed: "User confirmed the amount paid",
  fare_mismatch_flagged: "Fare amounts did not match",
  fare_dispute_updated: "Admin updated the fare dispute",
  complaint_updated: "Admin updated a complaint",
}

/** "response_accepted" → "Driver accepted"; unknown types are made readable. */
export function eventLabel(type: string, toStatus?: string | null): string {
  if (type === "status_changed" && toStatus) {
    return (
      BOOKING_STATUS_META[toStatus as BookingStatus]?.label ??
      toStatus.replaceAll("_", " ")
    )
  }
  const known = EVENT_LABELS[type]
  if (known) return known
  const text = type.replaceAll("_", " ")
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Notes from stored no-show evidence, if any. */
export function noShowNotes(evidence: Json | null): string | null {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)) {
    return null
  }
  return typeof evidence.notes === "string" ? evidence.notes : null
}

export const formatKm = (metres: number) => `${(metres / 1000).toFixed(1)} km`

const istTime = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
})

/** ISO timestamp → "3:45 pm" in India. */
export const formatTime = (iso: string | null) =>
  iso ? istTime.format(new Date(iso)) : "—"
