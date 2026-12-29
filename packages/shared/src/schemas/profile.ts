import { z } from "zod"
import {
  ACCOUNT_STATUSES,
  RIDER_APPROVAL_STATUSES,
  USER_ROLES,
} from "../constants/domain"
import { e164PhoneSchema, uuidSchema } from "./primitives"

/**
 * Self-service profile update schema for PostgREST `PATCH /profiles`.
 * Protected columns (`id`, `email`, `phone`, `role`, `account_status`, `status_reason`)
 * are strictly disallowed and enforced server-side.
 */
export const profileUpdateSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(1, "Full name cannot be empty")
      .max(120, "Full name must be 120 characters or fewer")
      .optional(),
    avatar_url: z
      .string()
      .trim()
      .max(2048, "Avatar URL is too long")
      .refine(
        (val) =>
          val.startsWith("https://") ||
          val.startsWith("http://") ||
          /^[0-9a-f-]{36}\/.+/i.test(val),
        "Avatar URL must be an HTTP(S) URL or a valid storage path",
      )
      .nullable()
      .optional(),
    blood_alert_opt_in: z.boolean().optional(),
    city: z.string().trim().min(2).max(120).nullable().optional(),
    emergency_contact_phone: e164PhoneSchema.nullable().optional(),
    ride_updates_enabled: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.full_name !== undefined ||
      data.avatar_url !== undefined ||
      data.city !== undefined ||
      data.emergency_contact_phone !== undefined ||
      data.ride_updates_enabled !== undefined ||
      data.blood_alert_opt_in !== undefined,
    {
      message: "At least one editable profile field must be provided",
    },
  )
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>

/**
 * Admin payload schema for `admin_update_account_status(target_user_id, status, reason)`.
 */
export const adminUpdateAccountStatusSchema = z
  .object({
    target_user_id: uuidSchema,
    status: z.enum(ACCOUNT_STATUSES),
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(500, "Reason must be 500 characters or fewer")
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.status === "active" ||
      (typeof data.reason === "string" && data.reason.trim().length >= 3),
    {
      message: "A reason is required when suspending or deactivating an account",
      path: ["reason"],
    },
  )
export type AdminUpdateAccountStatusInput = z.infer<
  typeof adminUpdateAccountStatusSchema
>

/**
 * Profile summary returned inside `get_my_session_context()`.
 */
export const sessionProfileSummarySchema = z.object({
  id: uuidSchema,
  full_name: z.string(),
  email: z.string().email().nullable(),
  phone: e164PhoneSchema.nullable(),
  avatar_url: z.string().nullable(),
  role: z.enum(USER_ROLES),
  account_status: z.enum(ACCOUNT_STATUSES),
  status_reason: z.string().nullable(),
  blood_alert_opt_in: z.boolean(),
  city: z.string().nullable(),
  emergency_contact_phone: e164PhoneSchema.nullable(),
  ride_updates_enabled: z.boolean(),
  created_at: z.string(),
  updated_at: z.string(),
})
export type SessionProfileSummary = z.infer<typeof sessionProfileSummarySchema>

/**
 * Rider summary returned inside `get_my_session_context()` when the user has a rider record.
 */
export const sessionRiderSummarySchema = z.object({
  id: uuidSchema,
  approval_status: z.enum(RIDER_APPROVAL_STATUSES),
  is_online: z.boolean(),
  unpaid_cash_rides_count: z.number().int().min(0),
  commission_due_paise: z.number().int().min(0),
  online_earnings_payable_paise: z.number().int().min(0),
  is_dues_blocked: z.boolean(),
  last_commission_settled_at: z.string().nullable(),
  vehicle_number: z.string().nullable(),
  vehicle_type: z.string().nullable(),
})
export type SessionRiderSummary = z.infer<typeof sessionRiderSummarySchema>

/**
 * Response contract for `public.get_my_session_context()`.
 */
export const sessionContextSchema = z.object({
  profile: sessionProfileSummarySchema,
  account_status: z.enum(ACCOUNT_STATUSES),
  role: z.enum(USER_ROLES),
  rider: sessionRiderSummarySchema.nullable(),
})
export type SessionContext = z.infer<typeof sessionContextSchema>
