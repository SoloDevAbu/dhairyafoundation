import { z } from "zod"
import {
  DEFAULT_OPERATIONAL_CONFIG,
  RIDER_DOCUMENT_TYPES,
  RIDER_VEHICLE_TYPES,
} from "../constants/domain"
import { e164PhoneSchema, normalizeIndianPhone, uuidSchema } from "./primitives"

const normalizedPhoneField = z
  .string()
  .transform(normalizeIndianPhone)
  .pipe(e164PhoneSchema)

const optionalTrimmedString = (maxLen: number) =>
  z
    .string()
    .trim()
    .max(maxLen)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional()

const optionalEmailField = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => (v.length === 0 ? null : v))
  .pipe(z.string().email("Must be a valid email address").nullable())
  .optional()

const optionalNormalizedPhoneField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional()

/**
 * Supported ambulance vehicle types for riders and applications.
 */
export const riderVehicleTypeSchema = z.enum(RIDER_VEHICLE_TYPES)
export type RiderVehicleTypeSchema = z.infer<typeof riderVehicleTypeSchema>

/**
 * Unauthenticated public website rider application payload (`POST /functions/v1/public-rider-application`).
 */
export const publicRiderApplicationSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: normalizedPhoneField,
    email: optionalEmailField,
    city_area: z
      .string()
      .trim()
      .min(2, "City area must be at least 2 characters")
      .max(120, "City area must be 120 characters or fewer"),
    vehicle_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(4, "Vehicle number must be at least 4 characters")
      .max(24, "Vehicle number must be 24 characters or fewer"),
    vehicle_type: riderVehicleTypeSchema,
    driving_license_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(5, "Driving license number must be at least 5 characters")
      .max(40, "Driving license number must be 40 characters or fewer"),
    experience_years: z.coerce
      .number()
      .int()
      .min(0, "Experience years cannot be negative")
      .max(60, "Experience years must be 60 or fewer")
      .nullable()
      .optional(),
    notes: optionalTrimmedString(500),
  })
  .strict()
export type PublicRiderApplicationInput = z.infer<
  typeof publicRiderApplicationSchema
>

/**
 * Authenticated mobile in-app rider application payload (`POST /functions/v1/rider-apply`).
 */
export const inAppRiderApplicationSchema = publicRiderApplicationSchema
  .extend({
    vehicle_model: optionalTrimmedString(120),
    emergency_contact_phone: optionalNormalizedPhoneField,
  })
  .strict()
export type InAppRiderApplicationInput = z.infer<
  typeof inAppRiderApplicationSchema
>

/**
 * Rider KYC document registration payload (`register_rider_document`).
 */
export const registerRiderDocumentSchema = z
  .object({
    document_type: z.enum(RIDER_DOCUMENT_TYPES),
    storage_path: z
      .string()
      .trim()
      .min(5, "Storage path is too short")
      .max(512, "Storage path is too long")
      .refine(
        (val) => !val.startsWith("/") && !val.includes(".."),
        "Invalid storage path",
      ),
    mime_type: z.enum([
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ]),
    file_size_bytes: z
      .number()
      .int()
      .min(1, "File size must be positive")
      .max(
        DEFAULT_OPERATIONAL_CONFIG.MAX_DOCUMENT_BYTES,
        "File size cannot exceed 5 MB",
      ),
  })
  .strict()
export type RegisterRiderDocumentInput = z.infer<
  typeof registerRiderDocumentSchema
>

/**
 * Self-service non-suspended rider profile update payload (`update_my_rider_profile`).
 */
export const updateMyRiderProfileSchema = z
  .object({
    vehicle_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(4, "Vehicle number must be at least 4 characters")
      .max(24, "Vehicle number must be 24 characters or fewer")
      .optional(),
    vehicle_type: riderVehicleTypeSchema.optional(),
    vehicle_model: optionalTrimmedString(120),
    driving_license_number: z
      .string()
      .trim()
      .toUpperCase()
      .min(5, "Driving license number must be at least 5 characters")
      .max(40, "Driving license number must be 40 characters or fewer")
      .optional(),
    emergency_contact_phone: normalizedPhoneField.optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.vehicle_number !== undefined ||
      data.vehicle_type !== undefined ||
      data.vehicle_model !== undefined ||
      data.driving_license_number !== undefined ||
      data.emergency_contact_phone !== undefined,
    {
      message: "At least one editable rider field must be provided",
    },
  )
export type UpdateMyRiderProfileInput = z.infer<
  typeof updateMyRiderProfileSchema
>

/**
 * Rider online/offline toggle payload (`set_rider_online_status`).
 */
export const setRiderOnlineStatusSchema = z
  .object({
    is_online: z.boolean(),
  })
  .strict()
export type SetRiderOnlineStatusInput = z.infer<
  typeof setRiderOnlineStatusSchema
>

/**
 * Granular 6-check dispatch eligibility breakdown (`get_rider_eligibility_status`).
 */
export const riderEligibilityStatusSchema = z.object({
  rider_id: uuidSchema,
  is_eligible: z.boolean(),
  checks: z.object({
    account_active: z.boolean(),
    rider_approved: z.boolean(),
    is_online: z.boolean(),
    within_cash_dues_limit: z.boolean(),
    no_active_booking: z.boolean(),
    location_fresh: z.boolean(),
    within_service_area: z.boolean(),
  }),
  dues_summary: z.object({
    unpaid_cash_rides_count: z.number().int().min(0),
    max_unpaid_cash_rides: z.number().int().min(1),
    commission_due_paise: z.number().int().min(0),
    is_dues_blocked: z.boolean(),
  }),
  blocking_reasons: z.array(z.string()),
})
export type RiderEligibilityStatus = z.infer<
  typeof riderEligibilityStatusSchema
>

/**
 * Admin rider application review payload (`admin_review_rider_application`).
 */
export const adminReviewRiderApplicationSchema = z
  .object({
    application_id: uuidSchema,
    decision: z.enum(["approved", "rejected"]),
    reason: optionalTrimmedString(500),
    linked_user_id: uuidSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.decision !== "rejected" ||
      (typeof data.reason === "string" && data.reason.trim().length >= 3),
    {
      message: "A rejection reason (at least 3 characters) is required",
      path: ["reason"],
    },
  )
export type AdminReviewRiderApplicationInput = z.infer<
  typeof adminReviewRiderApplicationSchema
>

/**
 * Admin KYC document verification payload (`admin_verify_rider_document`).
 */
export const adminVerifyRiderDocumentSchema = z
  .object({
    document_id: uuidSchema,
    status: z.enum(["verified", "rejected"]),
    reason: optionalTrimmedString(500),
  })
  .strict()
  .refine(
    (data) =>
      data.status !== "rejected" ||
      (typeof data.reason === "string" && data.reason.trim().length >= 3),
    {
      message: "A rejection reason (at least 3 characters) is required",
      path: ["reason"],
    },
  )
export type AdminVerifyRiderDocumentInput = z.infer<
  typeof adminVerifyRiderDocumentSchema
>

/**
 * Admin rider status update payload (`admin_set_rider_status`).
 */
export const adminSetRiderStatusSchema = z
  .object({
    rider_id: uuidSchema,
    approval_status: z.enum(["approved", "suspended"]),
    reason: optionalTrimmedString(500),
  })
  .strict()
  .refine(
    (data) =>
      data.approval_status !== "suspended" ||
      (typeof data.reason === "string" && data.reason.trim().length >= 3),
    {
      message: "A suspension reason (at least 3 characters) is required",
      path: ["reason"],
    },
  )
export type AdminSetRiderStatusInput = z.infer<
  typeof adminSetRiderStatusSchema
>
