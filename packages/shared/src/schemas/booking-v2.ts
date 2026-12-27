import { z } from "zod"
import {
  AMBULANCE_CATEGORIES,
  BOOKING_STATUSES,
  INTAKE_MODES,
  LEGACY_DISPATCH_MODES,
  OFFER_STATUSES,
  PAYMENT_STATUSES,
  RIDE_PAYMENT_METHODS,
  V2_BOOKING_STATUSES,
  V2_REQUEST_STATUSES,
  V2_RESPONSE_STATUSES,
  canTransitionBookingStatus,
  canTransitionV2Request,
  canTransitionV2Response,
} from "../constants/domain"
import {
  commissionRateBpsSchema,
  coordinateSchema,
  paiseSchema,
  uuidSchema,
} from "./primitives"

// ----------------------------------------------------------------------------
// Primitives & Disjoint Enum Schemas
// ----------------------------------------------------------------------------

export const intakeModeSchema = z.enum(INTAKE_MODES)
export const ambulanceCategorySchema = z.enum(AMBULANCE_CATEGORIES)

export const legacyBookingStatusSchema = z.enum(BOOKING_STATUSES)
export const legacyOfferStatusSchema = z.enum(OFFER_STATUSES)
export const legacyDispatchModeSchema = z.enum(LEGACY_DISPATCH_MODES)

export const v2RequestStatusSchema = z.enum(V2_REQUEST_STATUSES)
export const v2ResponseStatusSchema = z.enum(V2_RESPONSE_STATUSES)
export const v2BookingStatusSchema = z.enum(V2_BOOKING_STATUSES)

const ISO_OFFSET_DATETIME_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/
const LOCAL_ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export const isoOffsetDatetimeSchema = z
  .string()
  .trim()
  .regex(
    ISO_OFFSET_DATETIME_REGEX,
    "Timestamp must be an ISO 8601 date-time with timezone offset",
  )
  .refine(
    (value) => !Number.isNaN(Date.parse(value)),
    "Timestamp must be a valid calendar date-time",
  )

export const localIsoDateSchema = z
  .string()
  .trim()
  .regex(LOCAL_ISO_DATE_REGEX, "Date must be formatted as YYYY-MM-DD")
  .refine((value) => {
    const [y, m, d] = value.split("-").map(Number)
    if (!y || !m || !d) return false
    const dt = new Date(Date.UTC(y, m - 1, d))
    return (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    )
  }, "Date must be a valid calendar date")

// ----------------------------------------------------------------------------
// V2 Request Schemas (Disjoint from Legacy Create Booking)
// ----------------------------------------------------------------------------

export const v2LocationPointSchema = coordinateSchema
  .extend({
    address: z
      .string()
      .trim()
      .min(3, "Address must be at least 3 characters")
      .max(500, "Address must be 500 characters or fewer"),
  })
  .strict()
export type V2LocationPoint = z.infer<typeof v2LocationPointSchema>

export const createAmbulanceRequestSchema = z
  .object({
    pickup: v2LocationPointSchema,
    destination: v2LocationPointSchema,
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type CreateAmbulanceRequestInput = z.infer<
  typeof createAmbulanceRequestSchema
>

export const cancelAmbulanceRequestSchema = z
  .object({
    request_id: uuidSchema,
    reason: z
      .union([
        z.null(),
        z
          .string()
          .trim()
          .max(500, "Cancellation reason must be 500 characters or fewer")
          .transform((v) => (v.length === 0 ? null : v)),
      ])
      .optional(),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type CancelAmbulanceRequestInput = z.infer<
  typeof cancelAmbulanceRequestSchema
>

export const listIncomingRequestsQuerySchema = z
  .object({
    status: v2ResponseStatusSchema.nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
export type ListIncomingRequestsQuery = z.infer<
  typeof listIncomingRequestsQuerySchema
>

export const myRequestsQuerySchema = z
  .object({
    status: v2RequestStatusSchema.nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
export type MyRequestsQuery = z.infer<typeof myRequestsQuerySchema>

export const deliverBookingNotificationsSchema = z
  .object({
    batch_size: z.coerce.number().int().min(1).max(100).default(50),
    request_id: uuidSchema.nullable().optional(),
    notification_ids: z.array(uuidSchema).max(100).nullable().optional(),
  })
  .strict()
export type DeliverBookingNotificationsInput = z.infer<
  typeof deliverBookingNotificationsSchema
>

export const v2AmbulanceRequestRecordSchema = z
  .object({
    contract_version: z.literal("v2").default("v2"),
    id: uuidSchema,
    user_id: uuidSchema,
    city_id: uuidSchema,
    city_code: z.string().trim().min(1).optional(),
    city_label: z.string().trim().min(1).optional(),
    pickup_lat: z.number().finite().min(-90).max(90),
    pickup_lng: z.number().finite().min(-180).max(180),
    pickup_address: z.string().trim().min(1),
    pickup_coarse_label: z.string().trim().min(1),
    destination_lat: z.number().finite().min(-90).max(90),
    destination_lng: z.number().finite().min(-180).max(180),
    destination_address: z.string().trim().min(1),
    destination_coarse_label: z.string().trim().min(1),
    distance_metres: z.number().int().positive(),
    status: v2RequestStatusSchema,
    expires_at: isoOffsetDatetimeSchema,
    cancelled_at: isoOffsetDatetimeSchema.nullable().optional(),
    cancellation_reason: z.string().nullable().optional(),
    recipient_count: z.number().int().min(0).optional(),
    accepted_count: z.number().int().min(0).optional(),
    emergency_phone: z.string().trim().min(1).optional(),
    booking_id: uuidSchema.nullable().optional(),
    created_at: isoOffsetDatetimeSchema,
    updated_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2AmbulanceRequestRecord = z.infer<
  typeof v2AmbulanceRequestRecordSchema
>

export const v2IncomingRequestItemSchema = z
  .object({
    recipient_id: uuidSchema,
    request_id: uuidSchema,
    pickup_coarse_label: z.string().trim().min(1),
    destination_coarse_label: z.string().trim().min(1),
    distance_metres: z.number().int().positive(),
    rate_paise_per_km: z.number().int().positive().nullable(),
    estimated_fare_paise: paiseSchema.nullable(),
    expires_at: isoOffsetDatetimeSchema,
    response_status: v2ResponseStatusSchema,
    request_status: v2RequestStatusSchema,
    invited_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2IncomingRequestItem = z.infer<typeof v2IncomingRequestItemSchema>

// ----------------------------------------------------------------------------
// V2 Response & Comparison Card Schemas (Disjoint from Legacy Booking Offers)
// ----------------------------------------------------------------------------

export const acceptV2RequestSchema = z
  .object({
    recipient_id: uuidSchema,
    expected_rate_paise_per_km: z
      .number()
      .int()
      .positive("Driver rate must be greater than zero"),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type AcceptV2RequestInput = z.infer<typeof acceptV2RequestSchema>

const optionalV2ReasonField = z
  .union([
    z.null(),
    z
      .string()
      .trim()
      .max(500, "Reason must be 500 characters or fewer")
      .transform((v) => (v.length === 0 ? null : v)),
  ])
  .optional()

export const rejectV2RequestSchema = z
  .object({
    recipient_id: uuidSchema,
    reason: optionalV2ReasonField,
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type RejectV2RequestInput = z.infer<typeof rejectV2RequestSchema>

export const withdrawV2ResponseSchema = z
  .object({
    response_id: uuidSchema,
    reason: optionalV2ReasonField,
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type WithdrawV2ResponseInput = z.infer<typeof withdrawV2ResponseSchema>

export const V2_COMPARISON_SORT_OPTIONS = [
  "accepted_at",
  "fare_asc",
  "rating_desc",
] as const
export type V2ComparisonSortOption =
  (typeof V2_COMPARISON_SORT_OPTIONS)[number]

export const v2ComparisonSortSchema = z.enum(V2_COMPARISON_SORT_OPTIONS)

export const getRequestResponsesQuerySchema = z
  .object({
    request_id: uuidSchema,
    category: ambulanceCategorySchema.nullable().optional(),
    sort: v2ComparisonSortSchema.default("accepted_at"),
  })
  .strict()
export type GetRequestResponsesQuery = z.infer<
  typeof getRequestResponsesQuerySchema
>

export const getAmbulanceProfileQuerySchema = z
  .object({
    response_id: uuidSchema,
  })
  .strict()
export type GetAmbulanceProfileQuery = z.infer<
  typeof getAmbulanceProfileQuerySchema
>

export const v2DriverResponseRecordSchema = z
  .object({
    contract_version: z.literal("v2").default("v2"),
    id: uuidSchema,
    recipient_id: uuidSchema,
    request_id: uuidSchema,
    rider_id: uuidSchema,
    ambulance_id: uuidSchema,
    status: v2ResponseStatusSchema,
    frozen_rate_paise_per_km: z.number().int().positive().nullable(),
    estimated_fare_paise: paiseSchema.nullable(),
    responded_at: isoOffsetDatetimeSchema.nullable(),
    expires_at: isoOffsetDatetimeSchema,
    created_at: isoOffsetDatetimeSchema,
    updated_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2DriverResponseRecord = z.infer<
  typeof v2DriverResponseRecordSchema
>

export const v2ComparisonCardSchema = z
  .object({
    response_id: uuidSchema,
    driver_name: z.string().trim().min(1),
    driver_photo_url: z.string().trim().min(1).nullable(),
    ambulance_photo_url: z.string().trim().min(1).nullable(),
    verified: z.boolean(),
    category: ambulanceCategorySchema,
    facilities: z.array(z.string().trim().min(1)),
    average_rating: z.number().finite().min(1).max(5).nullable(),
    review_count: z.number().int().min(0),
    rate_paise_per_km: z.number().int().positive(),
    estimated_fare_paise: paiseSchema,
    accepted_at: isoOffsetDatetimeSchema.optional(),
    expires_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2ComparisonCard = z.infer<typeof v2ComparisonCardSchema>

export const v2RequestResponsesResultSchema = z
  .object({
    request_id: uuidSchema,
    request_status: v2RequestStatusSchema,
    distance_metres: z.number().int().positive(),
    expires_at: isoOffsetDatetimeSchema,
    items: z.array(v2ComparisonCardSchema),
  })
  .strict()
export type V2RequestResponsesResult = z.infer<
  typeof v2RequestResponsesResultSchema
>

export const v2AmbulanceProfileSchema = v2ComparisonCardSchema
  .extend({
    request_id: uuidSchema,
    distance_metres: z.number().int().positive(),
    ambulance_model: z.string().trim().min(1),
    accepted_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2AmbulanceProfile = z.infer<typeof v2AmbulanceProfileSchema>

// ----------------------------------------------------------------------------
// V2 Scheduled Booking & Ride Lifecycle Schemas
// ----------------------------------------------------------------------------

export const getAvailableSlotsSchema = z
  .object({
    response_id: uuidSchema,
    from_date: localIsoDateSchema.nullable().optional(),
    to_date: localIsoDateSchema.nullable().optional(),
    booking_id: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.from_date && data.to_date && data.from_date > data.to_date) {
      ctx.addIssue({
        code: "custom",
        path: ["from_date"],
        message: "from_date must be less than or equal to to_date",
      })
    }
  })
export type GetAvailableSlotsInput = z.infer<typeof getAvailableSlotsSchema>

export const v2AvailableSlotSchema = z
  .object({
    start_at: isoOffsetDatetimeSchema,
    expected_end_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2AvailableSlot = z.infer<typeof v2AvailableSlotSchema>

export const v2AvailableSlotsResultSchema = z
  .object({
    response_id: uuidSchema,
    request_id: uuidSchema,
    timezone: z.string().trim().min(1),
    horizon_days: z.number().int().min(1),
    distance_metres: z.number().int().positive(),
    slots: z.array(v2AvailableSlotSchema),
  })
  .strict()
export type V2AvailableSlotsResult = z.infer<
  typeof v2AvailableSlotsResultSchema
>

export const confirmSelectedBookingSchema = z
  .object({
    request_id: uuidSchema,
    response_id: uuidSchema,
    start_at: isoOffsetDatetimeSchema,
    payment_method: z.enum(RIDE_PAYMENT_METHODS).default("cash"),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type ConfirmSelectedBookingInput = z.infer<
  typeof confirmSelectedBookingSchema
>

export const rescheduleV2BookingSchema = z
  .object({
    booking_id: uuidSchema,
    start_at: isoOffsetDatetimeSchema,
    revision: z.number().int().min(1),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type RescheduleV2BookingInput = z.infer<
  typeof rescheduleV2BookingSchema
>

export const V2_RIDE_TRANSITION_STATUSES = [
  "driver_en_route",
  "arrived_at_pickup",
  "in_progress",
  "completed",
] as const
export type V2RideTransitionStatus =
  (typeof V2_RIDE_TRANSITION_STATUSES)[number]

export const v2UpdateRideStatusSchema = z
  .object({
    booking_id: uuidSchema,
    next_status: z.enum(V2_RIDE_TRANSITION_STATUSES),
    rider_reported_fare_paise: paiseSchema
      .max(2_147_483_647, "Reported fare exceeds maximum supported integer")
      .nullable()
      .optional(),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.next_status !== "completed" &&
      data.rider_reported_fare_paise !== undefined &&
      data.rider_reported_fare_paise !== null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["rider_reported_fare_paise"],
        message:
          "rider_reported_fare_paise can only be provided when next_status is 'completed'",
      })
    }
  })
export type V2UpdateRideStatusInput = z.infer<typeof v2UpdateRideStatusSchema>

export const startPickupSchema = z
  .object({
    booking_id: uuidSchema,
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type StartPickupInput = z.infer<typeof startPickupSchema>

export const getLiveLocationSchema = z
  .object({
    booking_id: uuidSchema,
  })
  .strict()
export type GetLiveLocationInput = z.infer<typeof getLiveLocationSchema>

export const v2LiveLocationResultSchema = z
  .object({
    booking_id: uuidSchema,
    status: v2BookingStatusSchema,
    tracking_active: z.boolean(),
    latitude: z.number().finite().min(-90).max(90).nullable(),
    longitude: z.number().finite().min(-180).max(180).nullable(),
    heading: z.number().finite().min(0).max(360).nullable(),
    speed_mps: z.number().finite().min(0).nullable(),
    accuracy_meters: z.number().finite().min(0).nullable(),
    updated_at: isoOffsetDatetimeSchema.nullable(),
    is_stale: z.boolean().nullable(),
    stale_after_seconds: z.number().int().positive().nullable().optional(),
  })
  .strict()
export type V2LiveLocationResult = z.infer<typeof v2LiveLocationResultSchema>

export const v2BookingRecordSchema = z
  .object({
    contract_version: z.literal("v2"),
    id: uuidSchema,
    booking_code: z.string().trim().min(1),
    user_id: uuidSchema,
    assigned_rider_id: uuidSchema,
    request_id: uuidSchema,
    selected_response_id: uuidSchema,
    ambulance_id: uuidSchema,
    city_id: uuidSchema.optional(),
    dispatch_mode: z.literal("user_selected"),
    status: v2BookingStatusSchema,
    payment_method: z.enum(RIDE_PAYMENT_METHODS),
    ride_payment_status: z.enum(PAYMENT_STATUSES).nullable(),
    scheduled_start_at: isoOffsetDatetimeSchema,
    expected_end_at: isoOffsetDatetimeSchema,
    schedule_revision: z.number().int().min(1),
    estimated_distance_meters: z.number().int().min(0),
    estimated_fare_paise: paiseSchema,
    agreed_fare_paise: paiseSchema,
    commission_rate_bps_snapshot: commissionRateBpsSchema,
    commission_amount_paise: paiseSchema,
    commission_settled: z.boolean(),
    cancelled_at: isoOffsetDatetimeSchema.nullable().optional(),
    cancelled_by_role: z.enum(["user", "rider", "admin"]).nullable().optional(),
    cancellation_reason: z.string().nullable().optional(),
    no_show_at: isoOffsetDatetimeSchema.nullable().optional(),
    no_show_recorded_by: uuidSchema.nullable().optional(),
    no_show_evidence: z
      .object({
        contact_attempts: z.array(
          z
            .object({
              channel: z.enum(["phone", "sms", "in_app", "other"]),
              outcome: z.string().trim().min(2).max(200),
              attempted_at: isoOffsetDatetimeSchema,
            })
            .strict(),
        ),
        notes: z.string().trim().min(5).max(1000),
      })
      .strict()
      .nullable()
      .optional(),
    created_at: isoOffsetDatetimeSchema,
    updated_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type V2BookingRecord = z.infer<typeof v2BookingRecordSchema>

export const myBookingsQuerySchema = z
  .object({
    status: z.string().trim().min(1).nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict()
export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>

export const cancelV2BookingSchema = z
  .object({
    booking_id: uuidSchema,
    reason: z
      .string()
      .trim()
      .min(1, "Cancellation reason is required")
      .max(500, "Cancellation reason must be 500 characters or fewer"),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type CancelV2BookingInput = z.infer<typeof cancelV2BookingSchema>

export const v2BookingConfirmationResultSchema = z
  .object({
    booking: v2BookingRecordSchema,
    request_status: z.literal("confirmed"),
    selected_response_id: uuidSchema,
    notification_intent_ids: z.array(uuidSchema),
  })
  .strict()
export type V2BookingConfirmationResult = z.infer<
  typeof v2BookingConfirmationResultSchema
>

export const v2RescheduleResultSchema = z
  .object({
    booking: v2BookingRecordSchema,
    previous_revision: z.number().int().min(1),
    schedule_revision: z.number().int().min(1),
    notification_intent_ids: z.array(uuidSchema),
  })
  .strict()
export type V2RescheduleResult = z.infer<typeof v2RescheduleResultSchema>

// ----------------------------------------------------------------------------
// Legacy Decoding & Versioned Booking Discriminated Union
// ----------------------------------------------------------------------------

export const legacyBookingRecordSchema = z
  .object({
    contract_version: z.literal("legacy"),
    id: uuidSchema,
    booking_code: z.string().trim().min(1),
    user_id: uuidSchema,
    assigned_rider_id: uuidSchema.nullable(),
    dispatch_mode: legacyDispatchModeSchema,
    status: legacyBookingStatusSchema,
    payment_method: z.enum(RIDE_PAYMENT_METHODS),
    ride_payment_status: z.enum(PAYMENT_STATUSES).nullable(),
    estimated_distance_meters: z.number().int().min(0),
    estimated_fare_paise: paiseSchema,
    agreed_fare_paise: paiseSchema.nullable(),
    commission_rate_bps_snapshot: commissionRateBpsSchema,
    commission_amount_paise: paiseSchema,
    commission_settled: z.boolean(),
    created_at: isoOffsetDatetimeSchema,
    updated_at: isoOffsetDatetimeSchema,
  })
  .strict()
export type LegacyBookingRecord = z.infer<typeof legacyBookingRecordSchema>

export const versionedBookingRecordSchema = z.discriminatedUnion(
  "contract_version",
  [legacyBookingRecordSchema, v2BookingRecordSchema],
)
export type VersionedBookingRecord = z.infer<
  typeof versionedBookingRecordSchema
>

/**
 * Decodes a persisted legacy `bookings` row (which omits `contract_version`
 * and V2 link columns) into the tagged `LegacyBookingRecord` representation.
 */
const legacyRawBookingRowSchema = z
  .object({
    contract_version: z.literal("legacy").optional(),
    id: uuidSchema,
    booking_code: z.string().trim().min(1),
    user_id: uuidSchema,
    assigned_rider_id: uuidSchema.nullable().default(null),
    request_id: z.null().optional(),
    selected_response_id: z.null().optional(),
    ambulance_id: z.null().optional(),
    dispatch_mode: legacyDispatchModeSchema,
    status: legacyBookingStatusSchema,
    payment_method: z.enum(RIDE_PAYMENT_METHODS),
    ride_payment_status: z.enum(PAYMENT_STATUSES).nullable().default(null),
    estimated_distance_meters: z.number().int().min(0),
    estimated_fare_paise: paiseSchema,
    agreed_fare_paise: paiseSchema.nullable().default(null),
    commission_rate_bps_snapshot: commissionRateBpsSchema,
    commission_amount_paise: paiseSchema,
    commission_settled: z.boolean(),
    created_at: isoOffsetDatetimeSchema,
    updated_at: isoOffsetDatetimeSchema,
  })
  .transform((row): LegacyBookingRecord => ({
    contract_version: "legacy",
    id: row.id,
    booking_code: row.booking_code,
    user_id: row.user_id,
    assigned_rider_id: row.assigned_rider_id,
    dispatch_mode: row.dispatch_mode,
    status: row.status,
    payment_method: row.payment_method,
    ride_payment_status: row.ride_payment_status,
    estimated_distance_meters: row.estimated_distance_meters,
    estimated_fare_paise: row.estimated_fare_paise,
    agreed_fare_paise: row.agreed_fare_paise,
    commission_rate_bps_snapshot: row.commission_rate_bps_snapshot,
    commission_amount_paise: row.commission_amount_paise,
    commission_settled: row.commission_settled,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }))

const v2RawBookingRowSchema = v2BookingRecordSchema.extend({
  contract_version: z.literal("v2").optional(),
}).transform(
  (row): V2BookingRecord => ({
    ...row,
    contract_version: "v2",
  }),
)

/**
 * Decodes either a legacy booking row or a V2 booking row into a disjoint
 * discriminated union while rejecting mixed/cross-model payloads.
 */
export function decodeBookingRecord(raw: unknown): VersionedBookingRecord {
  if (typeof raw !== "object" || raw === null) {
    throw new z.ZodError([
      {
        code: "custom",
        path: [],
        message: "Booking payload must be a non-null object",
      },
    ])
  }

  const candidate = raw as Record<string, unknown>
  const isV2Shape =
    candidate.contract_version === "v2" ||
    candidate.dispatch_mode === "user_selected" ||
    (candidate.request_id !== undefined && candidate.request_id !== null)

  if (isV2Shape) {
    return v2RawBookingRowSchema.parse(raw)
  }

  return legacyRawBookingRowSchema.parse(raw)
}

export function decodeLegacyBookingStatus(value: unknown) {
  return legacyBookingStatusSchema.parse(value)
}

export function decodeLegacyOfferStatus(value: unknown) {
  return legacyOfferStatusSchema.parse(value)
}

export const v2RequestTransitionSchema = z
  .object({
    from: v2RequestStatusSchema,
    to: v2RequestStatusSchema,
  })
  .strict()
  .refine((pair) => canTransitionV2Request(pair.from, pair.to), {
    message: "Invalid V2 request status transition",
  })

export const v2ResponseTransitionSchema = z
  .object({
    from: v2ResponseStatusSchema,
    to: v2ResponseStatusSchema,
  })
  .strict()
  .refine((pair) => canTransitionV2Response(pair.from, pair.to), {
    message: "Invalid V2 response status transition",
  })

export const bookingTransitionSchema = z
  .object({
    model: z.enum(["legacy", "v2"]),
    from: z.string(),
    to: z.string(),
  })
  .strict()
  .refine((pair) => canTransitionBookingStatus(pair.model, pair.from, pair.to), {
    message: "Invalid booking status transition for the specified model",
  })
