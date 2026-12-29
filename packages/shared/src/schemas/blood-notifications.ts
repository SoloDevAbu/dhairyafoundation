import { z } from "zod"
import {
  BLOOD_REQUEST_STATUSES,
  BLOOD_REQUEST_URGENCIES,
  DEFAULT_OPERATIONAL_CONFIG,
  DEVICE_PLATFORMS,
} from "../constants/domain"
import {
  bloodGroupSchema,
  e164PhoneSchema,
  normalizeIndianPhone,
  uuidSchema,
} from "./primitives"

const normalizedPhoneField = z
  .string()
  .transform(normalizeIndianPhone)
  .pipe(e164PhoneSchema)

const optionalTrimmedString = (maxLen: number, label = "Value") =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} must be ${maxLen} characters or fewer`)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional()

const optionalEmailField = z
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
  .transform((v) => (v === undefined ? null : v))

const optionalNormalizedPhoneField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v))

function isValidIsoCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }
  const [yearStr, monthStr, dayStr] = value.split("-")
  const year = Number(yearStr)
  const month = Number(monthStr)
  const day = Number(dayStr)
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

function getTodayUtcIsoDate(): string {
  return new Date().toISOString().slice(0, 10)
}

const CONTROL_CHARS_REGEX = /[\u0000-\u001f\u007f]/
const URL_OR_DOMAIN_REGEX =
  /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(?:com|in|org|net|io|co|xyz|info|biz|link|ly|me|app)\b)/i

const safeBroadcastTextField = (
  minLen: number,
  maxLen: number,
  label: string,
) =>
  z
    .string()
    .trim()
    .min(minLen, `${label} must be at least ${minLen} characters`)
    .max(maxLen, `${label} must be ${maxLen} characters or fewer`)
    .refine(
      (value) => !CONTROL_CHARS_REGEX.test(value),
      `${label} cannot contain line breaks or control characters`,
    )
    .refine(
      (value) => !URL_OR_DOMAIN_REGEX.test(value),
      `${label} cannot contain URLs or website links`,
    )
    .transform((value) => value.replace(/\s+/g, " "))

const optionalPastOrTodayDateField = z
  .union([
    z.literal("").transform(() => null),
    z.null(),
    z
      .string()
      .trim()
      .refine(isValidIsoCalendarDate, "Date must be a valid YYYY-MM-DD calendar date")
      .refine(
        (value) => value <= getTodayUtcIsoDate(),
        "Date cannot be in the future",
      ),
  ])
  .optional()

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

export const CONTACT_ENQUIRY_STATUSES = [
  "open",
  "responded",
  "closed",
] as const
export type ContactEnquiryStatus = (typeof CONTACT_ENQUIRY_STATUSES)[number]

/**
 * Payload for `POST /functions/v1/public-blood-donor-register`.
 */
export const publicBloodDonorRegisterSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: normalizedPhoneField,
    email: optionalEmailField,
    blood_group: bloodGroupSchema,
    age: z
      .union([
        z.null(),
        z.coerce
          .number()
          .int("Age must be a whole number")
          .min(18, "Donor age must be at least 18")
          .max(65, "Donor age must be 65 or younger"),
      ])
      .optional(),
    city_area: z
      .string()
      .trim()
      .min(2, "City area must be at least 2 characters")
      .max(120, "City area must be 120 characters or fewer"),
    last_donated_on: optionalPastOrTodayDateField,
    is_available: z.boolean().default(true),
    notes: optionalTrimmedString(500, "Notes"),
  })
  .strict()
export type PublicBloodDonorRegisterInput = z.infer<
  typeof publicBloodDonorRegisterSchema
>

/**
 * Payload for `POST /functions/v1/public-blood-request`.
 */
export const publicBloodRequestSchema = z
  .object({
    requester_name: safeBroadcastTextField(2, 120, "Requester name"),
    requester_phone: normalizedPhoneField,
    patient_name: safeBroadcastTextField(2, 120, "Patient name"),
    blood_group: bloodGroupSchema,
    units_required: z
      .number()
      .int("Units required must be a whole number")
      .min(1, "At least 1 unit is required")
      .max(20, "Maximum 20 units per request")
      .default(1),
    urgency: z.enum(BLOOD_REQUEST_URGENCIES).default("normal"),
    hospital_name: safeBroadcastTextField(2, 200, "Hospital name"),
    hospital_address: z
      .string()
      .trim()
      .min(5, "Hospital address must be at least 5 characters")
      .max(500, "Hospital address must be 500 characters or fewer"),
    needed_by: optionalIsoTimestampField,
  })
  .strict()
export type PublicBloodRequestInput = z.infer<typeof publicBloodRequestSchema>

/**
 * Payload for `POST /functions/v1/admin-broadcast-blood-request`.
 */
export const adminBroadcastBloodRequestSchema = z
  .object({
    request_id: uuidSchema,
    force_rebroadcast: z.boolean().default(false),
    include_general_app_users: z.boolean().default(true),
    reason: optionalTrimmedString(500, "Reason"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.force_rebroadcast &&
      (!data.reason || data.reason.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message:
          "A reason (at least 3 characters) is required when force_rebroadcast is true",
      })
    }
  })
export type AdminBroadcastBloodRequestInput = z.infer<
  typeof adminBroadcastBloodRequestSchema
>

/**
 * Payload for `admin_search_blood_donors` RPC.
 */
export const adminSearchBloodDonorsSchema = z
  .object({
    blood_group: bloodGroupSchema.nullable().optional(),
    city_area: optionalTrimmedString(120, "City area"),
    only_available: z.boolean().nullable().optional(),
    only_eligible_cooldown: z.boolean().default(false),
    only_verified: z.boolean().nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
export type AdminSearchBloodDonorsInput = z.infer<
  typeof adminSearchBloodDonorsSchema
>

/**
 * Payload for `admin_update_blood_donor` RPC.
 */
export const adminUpdateBloodDonorSchema = z
  .object({
    donor_id: uuidSchema,
    is_verified: z.boolean().optional(),
    is_available: z.boolean().optional(),
    last_donated_on: optionalPastOrTodayDateField,
    notes: optionalTrimmedString(1000, "Notes"),
  })
  .strict()
  .refine(
    (data) =>
      data.is_verified !== undefined ||
      data.is_available !== undefined ||
      data.last_donated_on !== undefined ||
      data.notes !== undefined,
    {
      message: "At least one donor field must be provided for update",
    },
  )
export type AdminUpdateBloodDonorInput = z.infer<
  typeof adminUpdateBloodDonorSchema
>

/**
 * Payload for `admin_update_blood_request` RPC.
 */
export const adminUpdateBloodRequestSchema = z
  .object({
    request_id: uuidSchema,
    status: z.enum(BLOOD_REQUEST_STATUSES),
    admin_notes: optionalTrimmedString(1000, "Admin notes"),
  })
  .strict()
export type AdminUpdateBloodRequestInput = z.infer<
  typeof adminUpdateBloodRequestSchema
>

/**
 * Payload for `POST /functions/v1/public-contact-enquiry`.
 */
export const publicContactEnquirySchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    phone: optionalNormalizedPhoneField,
    email: optionalEmailField,
    subject: z
      .string()
      .trim()
      .min(2, "Subject must be at least 2 characters")
      .max(200, "Subject must be 200 characters or fewer"),
    message: z
      .string()
      .trim()
      .min(10, "Message must be at least 10 characters")
      .max(2000, "Message must be 2000 characters or fewer"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (!data.phone && !data.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["phone"],
        message: "At least one contact method (phone or email) is required",
      })
    }
  })
export type PublicContactEnquiryInput = z.infer<
  typeof publicContactEnquirySchema
>

/**
 * Payload for `admin_update_contact_enquiry` RPC.
 */
export const adminUpdateContactEnquirySchema = z
  .object({
    enquiry_id: uuidSchema,
    status: z.enum(CONTACT_ENQUIRY_STATUSES),
  })
  .strict()
export type AdminUpdateContactEnquiryInput = z.infer<
  typeof adminUpdateContactEnquirySchema
>

/**
 * Payload for `register_device_token` RPC.
 */
export const registerDeviceTokenSchema = z
  .object({
    fcm_token: z
      .string()
      .trim()
      .min(10, "FCM token must be at least 10 characters")
      .max(4096, "FCM token must be 4096 characters or fewer"),
    platform: z.enum(DEVICE_PLATFORMS),
    device_id: optionalTrimmedString(255, "Device ID"),
  })
  .strict()
export type RegisterDeviceTokenInput = z.infer<
  typeof registerDeviceTokenSchema
>

/**
 * Payload for `deactivate_device_token` RPC.
 */
export const deactivateDeviceTokenSchema = z
  .object({
    fcm_token: z
      .string()
      .trim()
      .min(1, "FCM token is required")
      .max(4096, "FCM token must be 4096 characters or fewer"),
  })
  .strict()
export type DeactivateDeviceTokenInput = z.infer<
  typeof deactivateDeviceTokenSchema
>

/**
 * Payload for `mark_notifications_read` RPC.
 */
export const markNotificationsReadSchema = z
  .object({
    notification_ids: z
      .array(uuidSchema)
      .min(1, "Provide at least one notification ID or omit/null to mark all")
      .max(200, "Maximum 200 notification IDs per batch")
      .nullable()
      .optional(),
  })
  .strict()
export type MarkNotificationsReadInput = z.infer<
  typeof markNotificationsReadSchema
>

/**
 * Payload for internal `POST /functions/v1/dispatch-notification`.
 */
export const dispatchNotificationSchema = z
  .object({
    user_id: uuidSchema,
    type: z
      .string()
      .trim()
      .min(2, "Notification type must be at least 2 characters")
      .max(100, "Notification type must be 100 characters or fewer"),
    title: z
      .string()
      .trim()
      .min(1, "Notification title is required")
      .max(200, "Notification title must be 200 characters or fewer"),
    body: z
      .string()
      .trim()
      .min(1, "Notification body is required")
      .max(1000, "Notification body must be 1000 characters or fewer"),
    data: z.record(z.string(), z.unknown()).optional(),
    send_sms: z.boolean().default(false),
  })
  .strict()
export type DispatchNotificationInput = z.infer<
  typeof dispatchNotificationSchema
>

export const bloodResponseArgsSchema = z.object({ p_request_id: uuidSchema }).strict()
export type BloodResponseArgs = z.infer<typeof bloodResponseArgsSchema>

export const bloodResponseSummarySchema = z.object({
  response_id: uuidSchema,
  donor_name: z.string(),
  responded_at: z.iso.datetime({ offset: true }),
}).strict()
export type BloodResponseSummary = z.infer<typeof bloodResponseSummarySchema>
