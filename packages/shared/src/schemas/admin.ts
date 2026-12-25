import { z } from "zod"
import {
  BOOKING_STATUSES,
  DEFAULT_OPERATIONAL_CONFIG,
  FARE_DISPUTE_STATUSES,
  INTAKE_MODES,
  RIDER_APPROVAL_STATUSES,
  RIDE_PAYMENT_METHODS,
  V2_BOOKING_STATUSES,
} from "../constants/domain"
import {
  facilityCodeSchema,
  serviceCityCodeSchema,
} from "./ambulance-v2"
import {
  isoOffsetDatetimeSchema,
  localIsoDateSchema,
  v2RequestStatusSchema,
} from "./booking-v2"
import {
  bloodGroupSchema,
  commissionRateBpsSchema,
  donationAmountPaiseSchema,
  e164PhoneSchema,
  panSchema,
  uuidSchema,
} from "./primitives"

export const ADMIN_RIDER_SORT_FIELDS = [
  "created_at",
  "commission_due_paise",
  "unpaid_cash_rides_count",
  "last_online_at",
] as const
export type AdminRiderSortField = (typeof ADMIN_RIDER_SORT_FIELDS)[number]

export const ADMIN_BOOKING_SORT_FIELDS = [
  "created_at",
  "agreed_fare_paise",
  "completed_at",
  "status",
  "scheduled_start_at",
] as const
export type AdminBookingSortField = (typeof ADMIN_BOOKING_SORT_FIELDS)[number]

export const ADMIN_FINANCIAL_RECORD_TYPES = [
  "ride_payments",
  "commission_settlements",
  "commission_ledger",
  "donations",
] as const
export type AdminFinancialRecordType =
  (typeof ADMIN_FINANCIAL_RECORD_TYPES)[number]

export const ADMIN_OPERATIONS_QUEUE_TYPES = [
  "rider_applications",
  "blood_requests",
  "complaints",
  "contact_enquiries",
  "audit_logs",
] as const
export type AdminOperationsQueueType =
  (typeof ADMIN_OPERATIONS_QUEUE_TYPES)[number]

const MAX_ANALYTICS_RANGE_MS = 366 * 24 * 60 * 60 * 1000

const optionalIsoTimestampField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .refine(
        (value) => !Number.isNaN(Date.parse(value)),
        "Timestamp must be a valid ISO-8601 date-time",
      )
      .transform((value) => new Date(value).toISOString()),
  ])
  .optional()

const optionalSearchField = (maxLen = 120) =>
  z
    .union([
      z.null(),
      z
        .string()
        .trim()
        .max(maxLen, `Search query must be ${maxLen} characters or fewer`)
        .transform((value) => (value.length === 0 ? null : value)),
    ])
    .optional()

const optionalStatusFilterField = (maxLen = 80) =>
  z
    .union([
      z.null(),
      z
        .string()
        .trim()
        .toLowerCase()
        .max(maxLen, `Status filter must be ${maxLen} characters or fewer`)
        .transform((value) => (value.length === 0 ? null : value)),
    ])
    .optional()

function validateDateRange(
  fromDate: string | null | undefined,
  toDate: string | null | undefined,
  ctx: z.RefinementCtx,
  enforceMaxDays = false,
): void {
  if (!fromDate || !toDate) {
    return
  }
  const fromMs = Date.parse(fromDate)
  const toMs = Date.parse(toDate)
  if (fromMs > toMs) {
    ctx.addIssue({
      code: "custom",
      path: ["from_date"],
      message: "from_date must be less than or equal to to_date",
    })
    return
  }
  if (enforceMaxDays && toMs - fromMs > MAX_ANALYTICS_RANGE_MS) {
    ctx.addIssue({
      code: "custom",
      path: ["to_date"],
      message: "Date range cannot exceed 366 days",
    })
  }
}

/**
 * Query schema for `admin_get_dashboard_stats` RPC.
 */
export const adminDashboardStatsQuerySchema = z
  .object({
    from_date: optionalIsoTimestampField,
    to_date: optionalIsoTimestampField,
  })
  .strict()
  .superRefine((data, ctx) => {
    validateDateRange(data.from_date, data.to_date, ctx, true)
  })
export type AdminDashboardStatsQuery = z.infer<
  typeof adminDashboardStatsQuerySchema
>

/**
 * Strict payload schema for `admin_update_service_settings` RPC.
 * Rejects unknown keys and enforces bounds + cross-field invariants.
 */
export const adminUpdateServiceSettingsSchema = z
  .object({
    city_name: z
      .string()
      .trim()
      .min(2, "City name must be at least 2 characters")
      .max(100, "City name must be 100 characters or fewer")
      .optional(),
    service_radius_meters: z.number().int().min(1000).max(200000).optional(),
    initial_matching_radius_meters: z
      .number()
      .int()
      .min(500)
      .max(200000)
      .optional(),
    max_matching_radius_meters: z
      .number()
      .int()
      .min(500)
      .max(200000)
      .optional(),
    offer_batch_size: z.number().int().min(1).max(20).optional(),
    max_offer_waves: z.number().int().min(1).max(10).optional(),
    offer_timeout_seconds: z.number().int().min(15).max(300).optional(),
    location_stale_seconds: z.number().int().min(20).max(300).optional(),
    idle_location_interval_seconds: z.number().int().min(5).max(120).optional(),
    active_ride_location_interval_seconds: z
      .number()
      .int()
      .min(3)
      .max(60)
      .optional(),
    emergency_phone: z.string().trim().pipe(e164PhoneSchema).optional(),
    commission_rate_bps: commissionRateBpsSchema.optional(),
    max_unpaid_cash_rides: z.number().int().min(1).max(100).optional(),
    per_km_rate_paise: z.number().int().min(0).max(1000000).optional(),
    base_fare_paise: z.number().int().min(0).max(1000000).optional(),
    minimum_fare_paise: z.number().int().min(0).max(1000000).optional(),
    road_distance_multiplier: z.number().finite().min(1.0).max(3.0).optional(),
    donation_preset_amounts_paise: z
      .array(donationAmountPaiseSchema)
      .min(1, "Provide at least 1 preset donation amount")
      .max(10, "Maximum 10 preset donation amounts allowed")
      .optional(),
    ngo_80g_registration_number: z
      .union([
        z.null(),
        z
          .string()
          .trim()
          .max(100, "80G registration number must be 100 characters or fewer")
          .transform((value) => (value.length === 0 ? null : value)),
      ])
      .optional(),
    ngo_pan: z
      .union([
        z.null(),
        z.literal("").transform(() => null),
        panSchema,
      ])
      .optional(),
    auto_broadcast_blood_requests: z.boolean().optional(),
    intake_mode: z.enum(INTAKE_MODES).optional(),
    calendar_timezone: z
      .string()
      .trim()
      .min(2, "calendar_timezone must be a valid timezone name")
      .max(80, "calendar_timezone must be 80 characters or fewer")
      .optional(),
    calendar_horizon_days: z.number().int().min(1).max(90).optional(),
    slot_grid_minutes: z
      .number()
      .int()
      .min(5)
      .max(120)
      .refine((v) => 1440 % v === 0, {
        message: "slot_grid_minutes must divide 1440 evenly",
      })
      .optional(),
    turnaround_minutes: z.number().int().min(0).max(240).optional(),
    planning_speed_kmh: z.number().finite().gt(0).max(200).optional(),
    earliest_pickup_departure_minutes: z.number().int().min(0).max(360).optional(),
    request_expiry_seconds: z.number().int().min(60).max(86400).optional(),
    request_rate_limit_max: z.number().int().min(1).max(100).optional(),
    request_rate_limit_window_seconds: z.number().int().min(60).max(3600).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasUpdate = Object.values(data).some((value) => value !== undefined)
    if (!hasUpdate) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: "At least one service setting field must be provided",
      })
      return
    }

    if (
      data.initial_matching_radius_meters !== undefined &&
      data.max_matching_radius_meters !== undefined &&
      data.initial_matching_radius_meters > data.max_matching_radius_meters
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["initial_matching_radius_meters"],
        message:
          "initial_matching_radius_meters cannot exceed max_matching_radius_meters",
      })
    }

    if (
      data.max_matching_radius_meters !== undefined &&
      data.service_radius_meters !== undefined &&
      data.max_matching_radius_meters > data.service_radius_meters
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["max_matching_radius_meters"],
        message:
          "max_matching_radius_meters cannot exceed service_radius_meters",
      })
    }

    if (
      data.initial_matching_radius_meters !== undefined &&
      data.service_radius_meters !== undefined &&
      data.initial_matching_radius_meters > data.service_radius_meters
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["initial_matching_radius_meters"],
        message:
          "initial_matching_radius_meters cannot exceed service_radius_meters",
      })
    }

    if (
      data.active_ride_location_interval_seconds !== undefined &&
      data.idle_location_interval_seconds !== undefined &&
      data.active_ride_location_interval_seconds >
        data.idle_location_interval_seconds
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["active_ride_location_interval_seconds"],
        message:
          "active_ride_location_interval_seconds cannot exceed idle_location_interval_seconds",
      })
    }
  })
export type AdminUpdateServiceSettingsInput = z.infer<
  typeof adminUpdateServiceSettingsSchema
>

/**
 * Query schema for `admin_list_riders` RPC.
 */
export const adminListRidersSchema = z
  .object({
    approval_status: z.enum(RIDER_APPROVAL_STATUSES).nullable().optional(),
    is_online: z.boolean().nullable().optional(),
    is_dues_blocked: z.boolean().nullable().optional(),
    city_id: uuidSchema.nullable().optional(),
    requests_enabled: z.boolean().nullable().optional(),
    search: optionalSearchField(120),
    sort_by: z.enum(ADMIN_RIDER_SORT_FIELDS).default("created_at"),
    sort_dir: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
export type AdminListRidersInput = z.infer<typeof adminListRidersSchema>

/**
 * Query schema for `admin_list_bookings` RPC.
 */
export const adminListBookingsSchema = z
  .object({
    status: z
      .union([z.enum(BOOKING_STATUSES), z.enum(V2_BOOKING_STATUSES)])
      .nullable()
      .optional(),
    payment_method: z.enum(RIDE_PAYMENT_METHODS).nullable().optional(),
    fare_dispute_status: z.enum(FARE_DISPUTE_STATUSES).nullable().optional(),
    only_fare_mismatch: z.boolean().default(false),
    from_date: optionalIsoTimestampField,
    to_date: optionalIsoTimestampField,
    city_id: uuidSchema.nullable().optional(),
    rider_id: uuidSchema.nullable().optional(),
    date: localIsoDateSchema.nullable().optional(),
    search: optionalSearchField(120),
    sort_by: z.enum(ADMIN_BOOKING_SORT_FIELDS).default("created_at"),
    sort_dir: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
  .superRefine((data, ctx) => {
    validateDateRange(data.from_date, data.to_date, ctx, false)
  })
export type AdminListBookingsInput = z.infer<typeof adminListBookingsSchema>

/**
 * Query schema for `admin_list_financial_records` RPC.
 */
export const adminListFinancialRecordsSchema = z
  .object({
    record_type: z.enum(ADMIN_FINANCIAL_RECORD_TYPES),
    status: optionalStatusFilterField(50),
    rider_id: uuidSchema.nullable().optional(),
    requires_80g: z.boolean().nullable().optional(),
    from_date: optionalIsoTimestampField,
    to_date: optionalIsoTimestampField,
    sort_dir: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
  .superRefine((data, ctx) => {
    validateDateRange(data.from_date, data.to_date, ctx, false)
  })
export type AdminListFinancialRecordsInput = z.infer<
  typeof adminListFinancialRecordsSchema
>

/**
 * Query schema for `admin_list_operations_queue` RPC.
 */
export const adminListOperationsQueueSchema = z
  .object({
    queue_type: z.enum(ADMIN_OPERATIONS_QUEUE_TYPES),
    status: optionalStatusFilterField(80),
    blood_group: bloodGroupSchema.nullable().optional(),
    from_date: optionalIsoTimestampField,
    to_date: optionalIsoTimestampField,
    sort_dir: z.enum(["asc", "desc"]).default("desc"),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
  .superRefine((data, ctx) => {
    validateDateRange(data.from_date, data.to_date, ctx, false)
  })
export type AdminListOperationsQueueInput = z.infer<
  typeof adminListOperationsQueueSchema
>

// ----------------------------------------------------------------------------
// Phase 19: Admin City/Facility Management, Request Monitoring, No-Show & Funnel
// ----------------------------------------------------------------------------

const geoJsonLngLatSchema = z.tuple([
  z.number().finite().min(-180).max(180),
  z.number().finite().min(-90).max(90),
])

const geoJsonLinearRingSchema = z
  .array(geoJsonLngLatSchema)
  .min(4, "Polygon ring must contain at least 4 coordinates")
  .refine((ring) => {
    const first = ring[0]
    const last = ring[ring.length - 1]
    return first && last && first[0] === last[0] && first[1] === last[1]
  }, "Polygon ring must be closed (first and last coordinate must match)")

export const geoJsonPolygonSchema = z
  .object({
    type: z.literal("Polygon"),
    coordinates: z.array(geoJsonLinearRingSchema).min(1),
  })
  .strict()

export const geoJsonMultiPolygonSchema = z
  .object({
    type: z.literal("MultiPolygon"),
    coordinates: z.array(z.array(geoJsonLinearRingSchema).min(1)).min(1),
  })
  .strict()

export const geoJsonBoundarySchema = z.discriminatedUnion("type", [
  geoJsonPolygonSchema,
  geoJsonMultiPolygonSchema,
])
export type GeoJsonBoundary = z.infer<typeof geoJsonBoundarySchema>

export const adminManageServiceCitySchema = z
  .object({
    city_id: uuidSchema.nullable().optional(),
    code: serviceCityCodeSchema.nullable().optional(),
    label: z
      .string()
      .trim()
      .min(2, "City label must be at least 2 characters")
      .max(100, "City label must be 100 characters or fewer")
      .nullable()
      .optional(),
    boundary_geojson: geoJsonBoundarySchema.nullable().optional(),
    is_active: z.boolean().nullable().optional(),
    idempotency_key: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.city_id) {
      if (!data.code) {
        ctx.addIssue({
          code: "custom",
          path: ["code"],
          message: "code is required when creating a service city",
        })
      }
      if (!data.label) {
        ctx.addIssue({
          code: "custom",
          path: ["label"],
          message: "label is required when creating a service city",
        })
      }
      if (!data.boundary_geojson) {
        ctx.addIssue({
          code: "custom",
          path: ["boundary_geojson"],
          message: "boundary_geojson is required when creating a service city",
        })
      }
    } else if (
      data.code == null &&
      data.label == null &&
      data.boundary_geojson == null &&
      data.is_active == null
    ) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message:
          "At least one field must be provided when updating a service city",
      })
    }
  })
export type AdminManageServiceCityInput = z.infer<
  typeof adminManageServiceCitySchema
>

export const adminManageFacilitySchema = z
  .object({
    facility_id: uuidSchema.nullable().optional(),
    code: facilityCodeSchema.nullable().optional(),
    label: z
      .string()
      .trim()
      .min(2, "Facility label must be at least 2 characters")
      .max(100, "Facility label must be 100 characters or fewer")
      .nullable()
      .optional(),
    is_active: z.boolean().nullable().optional(),
    idempotency_key: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.facility_id) {
      if (!data.code) {
        ctx.addIssue({
          code: "custom",
          path: ["code"],
          message: "code is required when creating a facility",
        })
      }
      if (!data.label) {
        ctx.addIssue({
          code: "custom",
          path: ["label"],
          message: "label is required when creating a facility",
        })
      }
    } else if (
      data.code == null &&
      data.label == null &&
      data.is_active == null
    ) {
      ctx.addIssue({
        code: "custom",
        path: [],
        message: "At least one field must be provided when updating a facility",
      })
    }
  })
export type AdminManageFacilityInput = z.infer<
  typeof adminManageFacilitySchema
>

export const adminListRequestsSchema = z
  .object({
    city_id: uuidSchema.nullable().optional(),
    status: v2RequestStatusSchema.nullable().optional(),
    date: localIsoDateSchema.nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
export type AdminListRequestsInput = z.infer<typeof adminListRequestsSchema>

export const NO_SHOW_CONTACT_CHANNELS = [
  "phone",
  "sms",
  "in_app",
  "other",
] as const
export type NoShowContactChannel = (typeof NO_SHOW_CONTACT_CHANNELS)[number]

export const noShowContactAttemptSchema = z
  .object({
    channel: z.enum(NO_SHOW_CONTACT_CHANNELS),
    outcome: z
      .string()
      .trim()
      .min(2, "Contact outcome must be at least 2 characters")
      .max(200, "Contact outcome must be 200 characters or fewer"),
    attempted_at: isoOffsetDatetimeSchema.optional(),
  })
  .strict()
export type NoShowContactAttempt = z.infer<typeof noShowContactAttemptSchema>

export const noShowEvidenceSchema = z
  .object({
    contact_attempts: z
      .array(noShowContactAttemptSchema)
      .min(1, "At least one documented contact attempt is required")
      .max(20, "Maximum 20 contact attempts allowed"),
    notes: z
      .string()
      .trim()
      .min(5, "No-show notes must be at least 5 characters")
      .max(1000, "No-show notes must be 1000 characters or fewer"),
  })
  .strict()
export type NoShowEvidence = z.infer<typeof noShowEvidenceSchema>

export const adminRecordNoShowSchema = z
  .object({
    booking_id: uuidSchema,
    evidence: noShowEvidenceSchema,
    idempotency_key: uuidSchema.nullable().optional(),
  })
  .strict()
export type AdminRecordNoShowInput = z.infer<typeof adminRecordNoShowSchema>

export const adminV2FunnelMetricsQuerySchema = z
  .object({
    from_date: localIsoDateSchema.nullable().optional(),
    to_date: localIsoDateSchema.nullable().optional(),
    city_id: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.from_date || !data.to_date) {
      return
    }
    if (data.from_date > data.to_date) {
      ctx.addIssue({
        code: "custom",
        path: ["from_date"],
        message: "from_date must be less than or equal to to_date",
      })
      return
    }
    const diffDays =
      (Date.parse(`${data.to_date}T00:00:00Z`) -
        Date.parse(`${data.from_date}T00:00:00Z`)) /
      (24 * 60 * 60 * 1000)
    if (diffDays > 366) {
      ctx.addIssue({
        code: "custom",
        path: ["to_date"],
        message: "Date range cannot exceed 366 days",
      })
    }
  })
export type AdminV2FunnelMetricsQuery = z.infer<
  typeof adminV2FunnelMetricsQuerySchema
>
