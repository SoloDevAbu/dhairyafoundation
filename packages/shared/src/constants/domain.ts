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
