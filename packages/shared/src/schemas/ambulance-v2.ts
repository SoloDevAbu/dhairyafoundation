import { z } from "zod"
import {
  AMBULANCE_CATEGORIES,
  DEFAULT_OPERATIONAL_CONFIG,
  DISPLAY_IMAGE_MIME_TYPES,
  DOCUMENT_VERIFICATION_STATUSES,
  RIDER_APPROVAL_STATUSES,
} from "../constants/domain"
import {
  coordinateSchema,
  e164PhoneSchema,
  normalizeIndianPhone,
  uuidSchema,
} from "./primitives"
import { isoOffsetDatetimeSchema, localIsoDateSchema } from "./booking-v2"

// ----------------------------------------------------------------------------
// Phase 12.1: Service Cities & Driver Service Locations
// ----------------------------------------------------------------------------

export const serviceCityCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "City code must be at least 2 characters")
  .max(64, "City code must be 64 characters or fewer")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "City code must be lowercase alphanumeric with single hyphens",
  )

export const serviceCitySummarySchema = z
  .object({
    id: uuidSchema,
    code: serviceCityCodeSchema,
    label: z.string().trim().min(2).max(100),
  })
  .strict()
export type ServiceCitySummary = z.infer<typeof serviceCitySummarySchema>

export const resolveServiceCityInputSchema = coordinateSchema.strict()
export type ResolveServiceCityInput = z.infer<typeof resolveServiceCityInputSchema>

export const driverServiceLocationSchema = z
  .object({
    id: uuidSchema,
    rider_id: uuidSchema,
    city_id: uuidSchema,
    approval_status: z.enum(RIDER_APPROVAL_STATUSES),
    is_active: z.boolean(),
  })
  .strict()
export type DriverServiceLocation = z.infer<typeof driverServiceLocationSchema>

// ----------------------------------------------------------------------------
// Phase 12.2: Ambulances, Facility Catalogue & Legacy Vehicle Review
// ----------------------------------------------------------------------------

export const MAX_DRIVER_RATE_PAISE_PER_KM = 10_000_000 as const

/**
 * Normalizes a vehicle registration number by trimming, uppercasing,
 * and removing spaces, hyphens, and underscores (e.g. `mh-12 ab 1234` -> `MH12AB1234`).
 */
export function normalizeVehicleRegistration(raw: string): string {
  return raw.trim().toUpperCase().replace(/[\s\-_]+/g, "")
}

export const normalizedVehicleRegistrationSchema = z
  .string()
  .transform(normalizeVehicleRegistration)
  .pipe(
    z
      .string()
      .regex(
        /^[A-Z0-9]{4,20}$/,
        "Vehicle registration must contain 4 to 20 alphanumeric characters",
      ),
  )

export const facilityCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Facility code must be at least 2 characters")
  .max(64, "Facility code must be 64 characters or fewer")
  .regex(
    /^[a-z0-9]+(?:_[a-z0-9]+)*$/,
    "Facility code must be lowercase snake_case",
  )

export const ambulanceFacilitySummarySchema = z
  .object({
    id: uuidSchema,
    code: facilityCodeSchema,
    label: z.string().trim().min(2).max(100),
  })
  .strict()
export type AmbulanceFacilitySummary = z.infer<
  typeof ambulanceFacilitySummarySchema
>

export const registerAmbulanceSchema = z
  .object({
    registration_number: normalizedVehicleRegistrationSchema,
    model: z
      .string()
      .trim()
      .min(2, "Ambulance model must be at least 2 characters")
      .max(120, "Ambulance model must be 120 characters or fewer"),
    category: z.enum(AMBULANCE_CATEGORIES),
    facility_ids: z
      .array(uuidSchema)
      .max(50, "Cannot assign more than 50 facilities to one ambulance")
      .transform((ids) => Array.from(new Set(ids)))
      .default([]),
    is_primary: z.boolean().optional(),
    ambulance_id: uuidSchema.optional(),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type RegisterAmbulanceInput = z.infer<typeof registerAmbulanceSchema>

export const ambulanceProfileRecordSchema = z
  .object({
    id: uuidSchema,
    rider_id: uuidSchema,
    registration_number: normalizedVehicleRegistrationSchema,
    model: z.string().trim().min(2).max(120),
    category: z.enum(AMBULANCE_CATEGORIES),
    review_status: z.enum(RIDER_APPROVAL_STATUSES),
    is_primary: z.boolean(),
  })
  .strict()
export type AmbulanceProfileRecord = z.infer<
  typeof ambulanceProfileRecordSchema
>

export const ambulanceFacilityAssignmentSchema = z
  .object({
    id: uuidSchema,
    ambulance_id: uuidSchema,
    facility_id: uuidSchema,
    verification_status: z.enum(DOCUMENT_VERIFICATION_STATUSES),
  })
  .strict()
export type AmbulanceFacilityAssignment = z.infer<
  typeof ambulanceFacilityAssignmentSchema
>

// ----------------------------------------------------------------------------
// Phase 12.3: Individual Driver Rates & V2 Fare Estimation
// ----------------------------------------------------------------------------

/**
 * Positive integer per-km driver rate in paise (`rate_paise_per_km > 0`).
 */
export const driverRatePaisePerKmSchema = z
  .number()
  .int("Driver rate in paise per km must be a whole integer")
  .positive("Driver rate must be greater than zero")
  .max(
    MAX_DRIVER_RATE_PAISE_PER_KM,
    `Driver rate cannot exceed ${MAX_DRIVER_RATE_PAISE_PER_KM} paise/km`,
  )

const RUPEES_TWO_DECIMAL_REGEX = /^\d+(?:\.\d{1,2})?$/

/**
 * Parses rupees per kilometre (up to 2 decimal places, strictly > 0) into
 * exact integer paise per kilometre without floating-point rounding drift.
 * Rejects `<= 0`, non-finite numbers, and > 2 decimal places (e.g. `15.123`).
 */
export function parseRupeesPerKmToPaise(value: number | string): number {
  let raw: string
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error("Driver rate in rupees/km must be a positive finite number")
    }
    raw = String(value)
  } else if (typeof value === "string") {
    raw = value.trim()
  } else {
    throw new Error("Driver rate in rupees/km must be a number or numeric string")
  }

  if (!RUPEES_TWO_DECIMAL_REGEX.test(raw)) {
    throw new Error(
      "Driver rate in rupees/km must be a positive decimal with at most 2 decimal places",
    )
  }

  const [rupeesPart = "0", paisePart = ""] = raw.split(".")
  const rupees = Number(rupeesPart)
  const paise = Number(paisePart.padEnd(2, "0"))
  const totalPaise = rupees * 100 + paise

  if (
    !Number.isSafeInteger(totalPaise) ||
    totalPaise <= 0 ||
    totalPaise > MAX_DRIVER_RATE_PAISE_PER_KM
  ) {
    throw new Error(
      `Driver rate must convert to an integer between 1 and ${MAX_DRIVER_RATE_PAISE_PER_KM} paise/km`,
    )
  }

  return totalPaise
}

/**
 * Zod schema accepting rupees/km (number or string, > 0, at most 2 decimals)
 * and transforming directly to integer paise/km (`rate_paise_per_km`).
 */
export const driverRateRupeesPerKmSchema = z
  .union([z.number(), z.string()])
  .transform((val, ctx) => {
    try {
      return parseRupeesPerKmToPaise(val)
    } catch (err) {
      ctx.addIssue({
        code: "custom",
        message: err instanceof Error ? err.message : "Invalid driver rate",
      })
      return z.NEVER
    }
  })

export const updateDriverRateSchema = z
  .object({
    rate_paise_per_km: driverRatePaisePerKmSchema,
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type UpdateDriverRateInput = z.infer<typeof updateDriverRateSchema>

/**
 * V2 fare estimation formula (`docs/pricing-and-fare-policy.md`):
 * `ROUND((distance_metres * rate_paise_per_km) / 1000)` half-up to nearest integer paise.
 */
export function estimateV2FarePaise(
  distanceMetres: number,
  ratePaisePerKm: number,
): number {
  if (!Number.isInteger(distanceMetres) || distanceMetres <= 0) {
    throw new Error("distanceMetres must be a positive integer")
  }
  if (!Number.isInteger(ratePaisePerKm) || ratePaisePerKm <= 0) {
    throw new Error("ratePaisePerKm must be a positive integer")
  }
  const product = BigInt(distanceMetres) * BigInt(ratePaisePerKm)
  const rounded = (product + 500n) / 1000n
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Estimated fare exceeds safe integer bounds")
  }
  return Number(rounded)
}

// ----------------------------------------------------------------------------
// Phase 13: Driver Registration, Display Media Moderation & V2 Eligibility
// ----------------------------------------------------------------------------

const normalizedDriverPhoneField = z
  .string()
  .transform(normalizeIndianPhone)
  .pipe(e164PhoneSchema)

const optionalDriverEmailField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.string().email("Must be a valid email address")),
  ])
  .optional()

const optionalDriverPhoneField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    normalizedDriverPhoneField,
  ])
  .optional()

const optionalDriverTrimmedString = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional()

export const displayAssetReviewStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
])
export type DisplayAssetReviewStatus = z.infer<
  typeof displayAssetReviewStatusSchema
>

export const displayImageMimeTypeSchema = z.enum(DISPLAY_IMAGE_MIME_TYPES)

export const driverPortraitRecordSchema = z
  .object({
    id: uuidSchema,
    rider_id: uuidSchema,
    storage_path: z.string().min(5).max(512),
    mime_type: displayImageMimeTypeSchema,
    file_size_bytes: z
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_DOCUMENT_BYTES),
    version: z.number().int().min(1),
    review_status: displayAssetReviewStatusSchema,
    is_current: z.boolean(),
    rejection_reason: z.string().nullable().optional(),
  })
  .strict()
export type DriverPortraitRecord = z.infer<typeof driverPortraitRecordSchema>

export const ambulancePhotoRecordSchema = z
  .object({
    id: uuidSchema,
    ambulance_id: uuidSchema,
    rider_id: uuidSchema,
    storage_path: z.string().min(5).max(512),
    mime_type: displayImageMimeTypeSchema,
    file_size_bytes: z
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_DOCUMENT_BYTES),
    version: z.number().int().min(1),
    review_status: displayAssetReviewStatusSchema,
    is_current: z.boolean(),
    rejection_reason: z.string().nullable().optional(),
  })
  .strict()
export type AmbulancePhotoRecord = z.infer<typeof ambulancePhotoRecordSchema>

/**
 * Strictly requires all 5 private KYC document IDs (`driving_license`,
 * `aadhaar_or_id`, `vehicle_rc`, `vehicle_insurance`, `ambulance_permit`).
 */
export const driverKycDocumentMapSchema = z
  .object({
    driving_license: uuidSchema,
    aadhaar_or_id: uuidSchema,
    vehicle_rc: uuidSchema,
    vehicle_insurance: uuidSchema,
    ambulance_permit: uuidSchema,
  })
  .strict()
export type DriverKycDocumentMap = z.infer<typeof driverKycDocumentMapSchema>

export const submitDriverProfileSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: normalizedDriverPhoneField,
    email: optionalDriverEmailField,
    emergency_contact_phone: optionalDriverPhoneField,
    driving_license_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(5, "Driving license number must be at least 5 characters")
      .max(40, "Driving license number must be 40 characters or fewer")
      .optional(),
    experience_years: z.coerce
      .number()
      .int()
      .min(0, "Experience years cannot be negative")
      .max(60, "Experience years must be 60 or fewer")
      .nullable()
      .optional(),
    notes: optionalDriverTrimmedString(500),
  })
  .strict()
export type SubmitDriverProfileInput = z.infer<typeof submitDriverProfileSchema>

export const submitDriverApplicationSchema = z
  .object({
    profile: submitDriverProfileSchema,
    city_id: uuidSchema,
    ambulance_id: uuidSchema,
    document_ids: driverKycDocumentMapSchema,
    portrait_asset_id: uuidSchema,
    ambulance_photo_id: uuidSchema,
    rate_paise_per_km: driverRatePaisePerKmSchema,
    facility_ids: z
      .array(uuidSchema)
      .max(50, "Cannot assign more than 50 facilities to one ambulance")
      .transform((ids) => Array.from(new Set(ids)))
      .optional(),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type SubmitDriverApplicationInput = z.infer<
  typeof submitDriverApplicationSchema
>

const documentItemDecisionSchema = z
  .object({
    status: z.enum(["verified", "rejected"]),
    reason: optionalDriverTrimmedString(500),
  })
  .strict()
  .refine(
    (item) =>
      item.status !== "rejected" ||
      (typeof item.reason === "string" && item.reason.trim().length >= 3),
    {
      message: "A rejection reason (at least 3 characters) is required",
      path: ["reason"],
    },
  )

const approvalItemDecisionSchema = z
  .object({
    status: z.enum(["approved", "rejected"]),
    reason: optionalDriverTrimmedString(500),
  })
  .strict()
  .refine(
    (item) =>
      item.status !== "rejected" ||
      (typeof item.reason === "string" && item.reason.trim().length >= 3),
    {
      message: "A rejection reason (at least 3 characters) is required",
      path: ["reason"],
    },
  )

export const adminReviewDriverDecisionsSchema = z
  .object({
    application_decision: z.enum(["approved", "rejected"]),
    documents: z
      .object({
        driving_license: documentItemDecisionSchema.optional(),
        aadhaar_or_id: documentItemDecisionSchema.optional(),
        vehicle_rc: documentItemDecisionSchema.optional(),
        vehicle_insurance: documentItemDecisionSchema.optional(),
        ambulance_permit: documentItemDecisionSchema.optional(),
      })
      .strict()
      .optional(),
    portrait: approvalItemDecisionSchema.optional(),
    ambulance_photo: approvalItemDecisionSchema.optional(),
    ambulance: approvalItemDecisionSchema.optional(),
    facilities: z.record(uuidSchema, documentItemDecisionSchema).optional(),
    service_city: approvalItemDecisionSchema.optional(),
  })
  .strict()
export type AdminReviewDriverDecisions = z.infer<
  typeof adminReviewDriverDecisionsSchema
>

export const adminReviewDriverSchema = z
  .object({
    application_id: uuidSchema,
    decisions: adminReviewDriverDecisionsSchema,
    reason: optionalDriverTrimmedString(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.decisions.application_decision === "rejected") {
      const hasOverallReason =
        typeof data.reason === "string" && data.reason.trim().length >= 3
      const docsRejected = Object.values(
        data.decisions.documents ?? {},
      ).some((d) => d?.status === "rejected")
      const facRejected = Object.values(
        data.decisions.facilities ?? {},
      ).some((f) => f.status === "rejected")
      const assetRejected =
        data.decisions.portrait?.status === "rejected" ||
        data.decisions.ambulance_photo?.status === "rejected" ||
        data.decisions.ambulance?.status === "rejected" ||
        data.decisions.service_city?.status === "rejected"

      if (!hasOverallReason && !docsRejected && !facRejected && !assetRejected) {
        ctx.addIssue({
          code: "custom",
          path: ["reason"],
          message:
            "A rejection reason (overall or item-level) is required when rejecting a driver application",
        })
      }
    }
  })
export type AdminReviewDriverInput = z.infer<typeof adminReviewDriverSchema>

export const setRequestAvailabilitySchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict()
export type SetRequestAvailabilityInput = z.infer<
  typeof setRequestAvailabilitySchema
>

export const driverV2EligibilitySchema = z
  .object({
    rider_id: uuidSchema,
    is_eligible_for_requests: z.boolean(),
    is_currently_receiving_requests: z.boolean(),
    requests_enabled: z.boolean(),
    checks: z.object({
      account_active: z.boolean(),
      driver_approved: z.boolean(),
      within_cash_dues_limit: z.boolean(),
      kyc_documents_verified: z.boolean(),
      portrait_approved: z.boolean(),
      primary_ambulance_approved: z.boolean(),
      ambulance_photo_approved: z.boolean(),
      facilities_verified: z.boolean(),
      service_city_approved: z.boolean(),
      rate_configured: z.boolean(),
      working_hours_configured: z.boolean(),
      requests_enabled: z.boolean(),
    }),
    missing_or_unverified_documents: z.array(z.string()),
    dues_summary: z.object({
      unpaid_cash_rides_count: z.number().int().min(0),
      max_unpaid_cash_rides: z.number().int().min(1),
      commission_due_paise: z.number().int().min(0),
      is_dues_blocked: z.boolean(),
    }),
    blocking_reasons: z.array(z.string()),
  })
  .strict()
export type DriverV2Eligibility = z.infer<typeof driverV2EligibilitySchema>

// ----------------------------------------------------------------------------
// Phase 14: Driver Availability Calendar, Exceptions & Capacity Calculation
// ----------------------------------------------------------------------------

const MINUTES_PER_DAY = 1440
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY
const HHMM_TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

/**
 * Converts a local 24-hour `"HH:MM"` string (e.g. `"08:30"`) into integer
 * minutes since midnight (`0..1439`).
 */
export function localTimeToMinutes(hhmm: string): number {
  const match = HHMM_TIME_REGEX.exec(hhmm.trim())
  if (!match) {
    throw new Error("Time must be formatted as 24-hour HH:MM")
  }
  return Number(match[1]) * 60 + Number(match[2])
}

/**
 * Computes `[start_minute, end_minute]` for a same-day or overnight local window.
 * When `endHhmm <= startHhmm`, treats `endHhmm` as next-day local time (`+ 1440`).
 */
export function overnightWindowMinutes(
  startHhmm: string,
  endHhmm: string,
): { start_minute: number; end_minute: number } {
  const startMinute = localTimeToMinutes(startHhmm)
  const rawEndMinute = localTimeToMinutes(endHhmm)
  const endMinute =
    rawEndMinute <= startMinute ? rawEndMinute + MINUTES_PER_DAY : rawEndMinute
  return { start_minute: startMinute, end_minute: endMinute }
}

/**
 * Computes planned journey duration in minutes rounded up to a full
 * `slotGridMinutes` interval (minimum 1 interval) at `planningSpeedKmh`.
 */
export function computePlannedDurationMinutes(
  distanceMetres: number,
  planningSpeedKmh = 40,
  slotGridMinutes = 30,
): number {
  if (!Number.isInteger(distanceMetres) || distanceMetres <= 0) {
    throw new Error("distanceMetres must be a positive integer")
  }
  if (!Number.isFinite(planningSpeedKmh) || planningSpeedKmh <= 0) {
    throw new Error("planningSpeedKmh must be a positive finite number")
  }
  if (
    !Number.isInteger(slotGridMinutes) ||
    slotGridMinutes <= 0 ||
    MINUTES_PER_DAY % slotGridMinutes !== 0
  ) {
    throw new Error("slotGridMinutes must be a positive divisor of 1440")
  }
  const metresPerMinute = (planningSpeedKmh * 1000) / 60
  const rawDurationMinutes = Math.ceil(distanceMetres / metresPerMinute)
  const gridIntervals = Math.max(
    1,
    Math.ceil(rawDurationMinutes / slotGridMinutes),
  )
  return gridIntervals * slotGridMinutes
}

/**
 * Computes total occupied slot length (planned journey duration + turnaround).
 */
export function computeOccupiedMinutes(
  distanceMetres: number,
  planningSpeedKmh = 40,
  slotGridMinutes = 30,
  turnaroundMinutes = 30,
): number {
  if (!Number.isInteger(turnaroundMinutes) || turnaroundMinutes < 0) {
    throw new Error("turnaroundMinutes must be a non-negative integer")
  }
  return (
    computePlannedDurationMinutes(
      distanceMetres,
      planningSpeedKmh,
      slotGridMinutes,
    ) + turnaroundMinutes
  )
}

export const weeklyAvailabilityWindowSchema = z
  .object({
    weekday: z
      .number()
      .int("Weekday must be an integer 0 (Sunday) through 6 (Saturday)")
      .min(0)
      .max(6),
    start_minute: z.number().int().min(0).max(1439),
    end_minute: z.number().int().min(1).max(2880),
  })
  .strict()
  .superRefine((win, ctx) => {
    if (win.end_minute <= win.start_minute) {
      ctx.addIssue({
        code: "custom",
        path: ["end_minute"],
        message: "end_minute must be strictly greater than start_minute",
      })
      return
    }
    if (win.end_minute - win.start_minute > MINUTES_PER_DAY) {
      ctx.addIssue({
        code: "custom",
        path: ["end_minute"],
        message: "A single weekly availability window cannot exceed 24 hours",
      })
    }
  })
export type WeeklyAvailabilityWindow = z.infer<
  typeof weeklyAvailabilityWindowSchema
>

export const setDriverScheduleSchema = z
  .object({
    weekly_windows: z
      .array(weeklyAvailabilityWindowSchema)
      .max(100, "Cannot specify more than 100 weekly availability windows"),
    revision: z.number().int().min(1),
  })
  .strict()
  .superRefine((data, ctx) => {
    const segments: Array<{ owner: number; start: number; end: number }> = []
    data.weekly_windows.forEach((win, idx) => {
      const s = win.weekday * MINUTES_PER_DAY + win.start_minute
      const e = win.weekday * MINUTES_PER_DAY + win.end_minute
      if (e <= MINUTES_PER_WEEK) {
        segments.push({ owner: idx, start: s, end: e })
      } else {
        segments.push({ owner: idx, start: s, end: MINUTES_PER_WEEK })
        segments.push({ owner: idx, start: 0, end: e - MINUTES_PER_WEEK })
      }
    })

    segments.sort((a, b) => a.start - b.start || a.end - b.end)
    for (let i = 1; i < segments.length; i++) {
      const prev = segments[i - 1]!
      const curr = segments[i]!
      if (prev.owner !== curr.owner && curr.start < prev.end) {
        ctx.addIssue({
          code: "custom",
          path: ["weekly_windows"],
          message: "Weekly availability windows cannot overlap",
        })
        return
      }
    }
  })
export type SetDriverScheduleInput = z.infer<typeof setDriverScheduleSchema>

export const blockDriverAvailabilitySchema = z
  .object({
    start_at: isoOffsetDatetimeSchema,
    end_at: isoOffsetDatetimeSchema,
    revision: z.number().int().min(1),
    reason: optionalDriverTrimmedString(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (Date.parse(data.end_at) <= Date.parse(data.start_at)) {
      ctx.addIssue({
        code: "custom",
        path: ["end_at"],
        message: "end_at must be strictly after start_at",
      })
    }
  })
export type BlockDriverAvailabilityInput = z.infer<
  typeof blockDriverAvailabilitySchema
>

export const driverCalendarQuerySchema = z
  .object({
    from: isoOffsetDatetimeSchema,
    to: isoOffsetDatetimeSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (Date.parse(data.to) <= Date.parse(data.from)) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "to must be strictly after from",
      })
    }
  })
export type DriverCalendarQueryInput = z.infer<typeof driverCalendarQuerySchema>

export const availableSlotItemSchema = z
  .object({
    start_at: isoOffsetDatetimeSchema,
    expected_end_at: isoOffsetDatetimeSchema,
    occupied_until: isoOffsetDatetimeSchema,
    duration_minutes: z.number().int().positive(),
    turnaround_minutes: z.number().int().min(0),
  })
  .strict()
export type AvailableSlotItem = z.infer<typeof availableSlotItemSchema>

export const previewDriverAvailableSlotsSchema = z
  .object({
    distance_metres: z.number().int().positive(),
    from_date: localIsoDateSchema.nullable().optional(),
    to_date: localIsoDateSchema.nullable().optional(),
    rider_id: uuidSchema.nullable().optional(),
    exclude_booking_id: uuidSchema.nullable().optional(),
    reference_time: isoOffsetDatetimeSchema.nullable().optional(),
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
export type PreviewDriverAvailableSlotsInput = z.infer<
  typeof previewDriverAvailableSlotsSchema
>
