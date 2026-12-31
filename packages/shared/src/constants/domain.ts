/**
 * Domain enums, status constants, and default operational configuration
 * derived from `docs/database-design.md` and `specs/phase-01-backend-foundation.md`.
 */

export const USER_ROLES = ["user", "admin"] as const
export type UserRole = (typeof USER_ROLES)[number]

export const ACCOUNT_STATUSES = ["active", "suspended", "deactivated"] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const RIDER_APPROVAL_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "suspended",
] as const
export type RiderApprovalStatus = (typeof RIDER_APPROVAL_STATUSES)[number]

export const RIDER_VEHICLE_TYPES = [
  "basic_life_support",
  "advanced_life_support",
  "patient_transport",
] as const
export type RiderVehicleType = (typeof RIDER_VEHICLE_TYPES)[number]

export const RIDER_DOCUMENT_TYPES = [
  "driving_license",
  "aadhaar_or_id",
  "vehicle_rc",
  "vehicle_insurance",
  "ambulance_permit",
  "profile_photo",
] as const
export type RiderDocumentType = (typeof RIDER_DOCUMENT_TYPES)[number]

export const REQUIRED_DRIVER_KYC_DOCUMENT_TYPES = [
  "driving_license",
  "aadhaar_or_id",
  "vehicle_rc",
  "vehicle_insurance",
  "ambulance_permit",
] as const
export type RequiredDriverKycDocumentType =
  (typeof REQUIRED_DRIVER_KYC_DOCUMENT_TYPES)[number]

export const DISPLAY_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const
export type DisplayImageMimeType = (typeof DISPLAY_IMAGE_MIME_TYPES)[number]

export const KYC_DOCUMENTS_BUCKET = "rider-documents" as const
export const DISPLAY_MEDIA_BUCKET = "driver-display-media" as const

export const DOCUMENT_VERIFICATION_STATUSES = [
  "pending",
  "verified",
  "rejected",
] as const
export type DocumentVerificationStatus =
  (typeof DOCUMENT_VERIFICATION_STATUSES)[number]

export const RIDE_PAYMENT_METHODS = ["cash", "online"] as const
export type RidePaymentMethod = (typeof RIDE_PAYMENT_METHODS)[number]

export const COMMISSION_LEDGER_ENTRY_TYPES = [
  "cash_ride_commission",
  "online_ride_commission",
  "settlement_payment",
  "admin_adjustment",
] as const
export type CommissionLedgerEntryType =
  (typeof COMMISSION_LEDGER_ENTRY_TYPES)[number]

export const COMMISSION_SETTLEMENT_METHODS = [
  "razorpay_online",
  "admin_manual",
] as const
export type CommissionSettlementMethod =
  (typeof COMMISSION_SETTLEMENT_METHODS)[number]

export const PAYMENT_STATUSES = [
  "created",
  "authorized",
  "captured",
  "failed",
  "refunded",
] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

export const BOOKING_STATUSES = [
  "requested",
  "offering",
  "accepted",
  "arrived_at_pickup",
  "in_progress",
  "completed",
  "no_rider_available",
  "cancelled_by_user",
  "cancelled_by_rider",
  "cancelled_by_admin",
  "expired",
] as const
export type BookingStatus = (typeof BOOKING_STATUSES)[number]

export const ACTIVE_BOOKING_STATUSES = [
  "requested",
  "offering",
  "accepted",
  "arrived_at_pickup",
  "in_progress",
] as const
export type ActiveBookingStatus = (typeof ACTIVE_BOOKING_STATUSES)[number]

export const TERMINAL_BOOKING_STATUSES = [
  "completed",
  "cancelled_by_user",
  "cancelled_by_rider",
  "cancelled_by_admin",
  "expired",
] as const
export type TerminalBookingStatus = (typeof TERMINAL_BOOKING_STATUSES)[number]

export const OFFER_STATUSES = [
  "pending",
  "accepted",
  "rejected",
  "expired",
  "superseded",
] as const
export type OfferStatus = (typeof OFFER_STATUSES)[number]

export const FARE_CHANGE_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "expired",
] as const
export type FareChangeStatus = (typeof FARE_CHANGE_STATUSES)[number]

export const FARE_DISPUTE_STATUSES = [
  "none",
  "flagged",
  "under_review",
  "resolved",
] as const
export type FareDisputeStatus = (typeof FARE_DISPUTE_STATUSES)[number]

export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const
export type BloodGroup = (typeof BLOOD_GROUPS)[number]

export const BLOOD_REQUEST_URGENCIES = ["normal", "urgent", "critical"] as const
export type BloodRequestUrgency = (typeof BLOOD_REQUEST_URGENCIES)[number]

export const BLOOD_REQUEST_STATUSES = [
  "open",
  "in_progress",
  "fulfilled",
  "cancelled",
  "expired",
] as const
export type BloodRequestStatus = (typeof BLOOD_REQUEST_STATUSES)[number]

export const COMPLAINT_CATEGORIES = [
  "overcharging",
  "rider_behavior",
  "delay",
  "safety",
  "vehicle_condition",
  "other",
] as const
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number]

export const COMPLAINT_STATUSES = [
  "open",
  "in_review",
  "resolved",
  "dismissed",
] as const
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number]

export const DEVICE_PLATFORMS = ["android", "ios", "web"] as const
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number]

export const NOTIFICATION_DELIVERY_STATUSES = [
  "pending",
  "sent",
  "partial",
  "failed",
  "skipped",
] as const
export type NotificationDeliveryStatus =
  (typeof NOTIFICATION_DELIVERY_STATUSES)[number]

export const DONATION_STATUSES = [
  "created",
  "authorized",
  "captured",
  "failed",
  "refunded",
] as const
export type DonationStatus = (typeof DONATION_STATUSES)[number]

export const SMS_DELIVERY_STATUSES = [
  "not_applicable",
  "pending",
  "sent",
  "failed",
  "skipped",
] as const
export type SmsDeliveryStatus = (typeof SMS_DELIVERY_STATUSES)[number]

export const DEFAULT_DONATION_PRESETS_PAISE = [
  50_000,
  100_000,
  250_000,
  500_000,
] as const

export const BLOOD_DONATION_COOLDOWN_DAYS = 90 as const

export const DEFAULT_OPERATIONAL_CONFIG = {
  IDLE_LOCATION_INTERVAL_SECONDS: 20,
  ACTIVE_RIDE_LOCATION_INTERVAL_SECONDS: 10,
  LOCATION_STALE_SECONDS: 60,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
  MAX_DOCUMENT_BYTES: 5 * 1024 * 1024,
  BLOOD_DONATION_COOLDOWN_DAYS,
  DEFAULT_COMMISSION_RATE_BPS: 200,
  DEFAULT_MAX_UNPAID_CASH_RIDES: 5,
  DEFAULT_PER_KM_RATE_PAISE: 1000,
} as const

/**
 * Profile photo rules. Bucket limits mirror the `avatars` bucket in
 * docs/database-design.md (2 MB; JPEG, PNG or WebP; `{uid}/{uuid}.{ext}`).
 * Photos are cropped to a 1:1 square, since every avatar is shown as a circle.
 */
export const AVATAR_UPLOAD = {
  BUCKET: "avatars",
  MAX_BYTES: 2 * 1024 * 1024,
  MIME_TYPES: ["image/jpeg", "image/png", "image/webp"],
  /** Largest original a user may pick, before it is cropped and compressed. */
  MAX_SOURCE_BYTES: 15 * 1024 * 1024,
  /** Side of the square image that is uploaded, in pixels. */
  OUTPUT_SIZE: 512,
  /** Smallest side of the picked image, in pixels. */
  MIN_SOURCE_SIZE: 200,
  ASPECT_RATIO: 1,
} as const

export const DEFAULT_V2_SCHEDULING_CONFIG = {
  CALENDAR_TIMEZONE: "Asia/Kolkata",
  CALENDAR_HORIZON_DAYS: 30,
  SLOT_GRID_MINUTES: 30,
  TURNAROUND_MINUTES: 30,
  PLANNING_SPEED_KMH: 40,
  EARLIEST_PICKUP_DEPARTURE_MINUTES: 60,
} as const

// ----------------------------------------------------------------------------
// Ambulance V2 & Migration Constants (`docs/booking-state-machines.md`)
// ----------------------------------------------------------------------------

export const INTAKE_MODES = ["legacy", "paused", "v2"] as const
export type IntakeMode = (typeof INTAKE_MODES)[number]

export const BOOKING_CONTRACT_MODELS = ["legacy", "v2"] as const
export type BookingContractModel = (typeof BOOKING_CONTRACT_MODELS)[number]

export const LEGACY_DISPATCH_MODES = ["auto", "manual_admin"] as const
export type LegacyDispatchMode = (typeof LEGACY_DISPATCH_MODES)[number]

export const DISPATCH_MODES = ["auto", "manual_admin", "user_selected"] as const
export type DispatchMode = (typeof DISPATCH_MODES)[number]

export const AMBULANCE_CATEGORIES = ["basic", "medium", "advanced"] as const
export type AmbulanceCategory = (typeof AMBULANCE_CATEGORIES)[number]

export const V2_REQUEST_STATUSES = [
  "created",
  "broadcasting",
  "collecting",
  "no_drivers_available",
  "confirmed",
  "expired",
  "cancelled",
] as const
export type V2RequestStatus = (typeof V2_REQUEST_STATUSES)[number]

export const V2_TERMINAL_REQUEST_STATUSES = [
  "no_drivers_available",
  "confirmed",
  "expired",
  "cancelled",
] as const
export type V2TerminalRequestStatus =
  (typeof V2_TERMINAL_REQUEST_STATUSES)[number]

export const V2_RESPONSE_STATUSES = [
  "pending",
  "accepted",
  "rejected",
  "withdrawn",
  "selected",
  "not_selected",
  "expired",
] as const
export type V2ResponseStatus = (typeof V2_RESPONSE_STATUSES)[number]

export const V2_TERMINAL_RESPONSE_STATUSES = [
  "rejected",
  "withdrawn",
  "selected",
  "not_selected",
  "expired",
] as const
export type V2TerminalResponseStatus =
  (typeof V2_TERMINAL_RESPONSE_STATUSES)[number]

export const V2_BOOKING_STATUSES = [
  "confirmed",
  "driver_en_route",
  "arrived_at_pickup",
  "in_progress",
  "completed",
  "cancelled",
  "no_show",
] as const
export type V2BookingStatus = (typeof V2_BOOKING_STATUSES)[number]

export const V2_ACTIVE_BOOKING_STATUSES = [
  "confirmed",
  "driver_en_route",
  "arrived_at_pickup",
  "in_progress",
] as const
export type V2ActiveBookingStatus = (typeof V2_ACTIVE_BOOKING_STATUSES)[number]

export const V2_LIVE_TRACKING_BOOKING_STATUSES = [
  "driver_en_route",
  "arrived_at_pickup",
  "in_progress",
] as const
export type V2LiveTrackingBookingStatus =
  (typeof V2_LIVE_TRACKING_BOOKING_STATUSES)[number]

export const V2_TERMINAL_BOOKING_STATUSES = [
  "completed",
  "cancelled",
  "no_show",
] as const
export type V2TerminalBookingStatus =
  (typeof V2_TERMINAL_BOOKING_STATUSES)[number]

export const V2_REQUEST_TRANSITIONS: Record<
  V2RequestStatus,
  readonly V2RequestStatus[]
> = {
  created: ["broadcasting"],
  broadcasting: ["collecting", "no_drivers_available"],
  collecting: ["no_drivers_available", "confirmed", "expired", "cancelled"],
  no_drivers_available: [],
  confirmed: [],
  expired: [],
  cancelled: [],
}

export const V2_RESPONSE_TRANSITIONS: Record<
  V2ResponseStatus,
  readonly V2ResponseStatus[]
> = {
  pending: ["accepted", "rejected", "expired"],
  accepted: ["withdrawn", "selected", "not_selected", "expired"],
  rejected: [],
  withdrawn: [],
  selected: [],
  not_selected: [],
  expired: [],
}

export const V2_BOOKING_TRANSITIONS: Record<
  V2BookingStatus,
  readonly V2BookingStatus[]
> = {
  confirmed: ["driver_en_route", "cancelled"],
  driver_en_route: ["arrived_at_pickup", "cancelled"],
  arrived_at_pickup: ["in_progress", "cancelled", "no_show"],
  in_progress: ["completed"],
  completed: [],
  cancelled: [],
  no_show: [],
}

export const LEGACY_BOOKING_TRANSITIONS: Record<
  BookingStatus,
  readonly BookingStatus[]
> = {
  requested: [
    "offering",
    "accepted",
    "no_rider_available",
    "cancelled_by_user",
    "cancelled_by_admin",
  ],
  offering: [
    "accepted",
    "no_rider_available",
    "cancelled_by_user",
    "cancelled_by_admin",
    "expired",
  ],
  no_rider_available: [
    "offering",
    "accepted",
    "cancelled_by_user",
    "cancelled_by_admin",
    "expired",
  ],
  accepted: [
    "arrived_at_pickup",
    "offering",
    "accepted",
    "cancelled_by_user",
    "cancelled_by_rider",
    "cancelled_by_admin",
  ],
  arrived_at_pickup: [
    "in_progress",
    "accepted",
    "cancelled_by_user",
    "cancelled_by_rider",
    "cancelled_by_admin",
  ],
  in_progress: ["completed", "cancelled_by_admin"],
  completed: [],
  cancelled_by_user: [],
  cancelled_by_rider: [],
  cancelled_by_admin: [],
  expired: [],
}

export function isLegacyBookingStatus(value: string): value is BookingStatus {
  return (BOOKING_STATUSES as readonly string[]).includes(value)
}

export function isV2BookingStatus(value: string): value is V2BookingStatus {
  return (V2_BOOKING_STATUSES as readonly string[]).includes(value)
}

export function isV2RequestStatus(value: string): value is V2RequestStatus {
  return (V2_REQUEST_STATUSES as readonly string[]).includes(value)
}

export function isV2ResponseStatus(value: string): value is V2ResponseStatus {
  return (V2_RESPONSE_STATUSES as readonly string[]).includes(value)
}

export function canTransitionV2Request(
  from: string,
  to: string,
): boolean {
  if (!isV2RequestStatus(from) || !isV2RequestStatus(to)) {
    return false
  }
  return V2_REQUEST_TRANSITIONS[from].includes(to)
}

export function canTransitionV2Response(
  from: string,
  to: string,
): boolean {
  if (!isV2ResponseStatus(from) || !isV2ResponseStatus(to)) {
    return false
  }
  return V2_RESPONSE_TRANSITIONS[from].includes(to)
}

export function canTransitionV2Booking(
  from: string,
  to: string,
): boolean {
  if (!isV2BookingStatus(from) || !isV2BookingStatus(to)) {
    return false
  }
  return V2_BOOKING_TRANSITIONS[from].includes(to)
}

export function canTransitionLegacyBooking(
  from: string,
  to: string,
): boolean {
  if (!isLegacyBookingStatus(from) || !isLegacyBookingStatus(to)) {
    return false
  }
  return LEGACY_BOOKING_TRANSITIONS[from].includes(to)
}

export function canTransitionBookingStatus(
  model: BookingContractModel,
  from: string,
  to: string,
): boolean {
  return model === "v2"
    ? canTransitionV2Booking(from, to)
    : canTransitionLegacyBooking(from, to)
}
