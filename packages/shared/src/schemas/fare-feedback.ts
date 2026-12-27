import { z } from "zod"
import { COMPLAINT_CATEGORIES } from "../constants/domain"
import { paiseSchema, uuidSchema } from "./primitives"

const optionalTrimmedString = (maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} must be ${maxLen} characters or fewer`)
    .transform((v) => (v.length === 0 ? null : v))
    .nullable()
    .optional()

/**
 * Allowed user decisions on a pending fare change request.
 */
export const FARE_CHANGE_DECISIONS = ["approved", "rejected"] as const
export type FareChangeDecision = (typeof FARE_CHANGE_DECISIONS)[number]

/**
 * Allowed admin transition targets for flagged fare disputes.
 */
export const ADMIN_FARE_DISPUTE_STATUSES = ["under_review", "resolved"] as const
export type AdminFareDisputeStatus =
  (typeof ADMIN_FARE_DISPUTE_STATUSES)[number]

/**
 * Allowed admin transition targets for complaints.
 */
export const ADMIN_COMPLAINT_STATUSES = [
  "in_review",
  "resolved",
  "dismissed",
] as const
export type AdminComplaintStatus = (typeof ADMIN_COMPLAINT_STATUSES)[number]

/**
 * Payload for `POST /functions/v1/request-fare-change` and `request_fare_change` RPC.
 */
export const requestFareChangeSchema = z
  .object({
    booking_id: uuidSchema,
    proposed_fare_paise: paiseSchema.max(
      2_147_483_647,
      "Proposed fare exceeds maximum supported integer",
    ),
    reason: z
      .string()
      .trim()
      .min(3, "Reason must be at least 3 characters")
      .max(500, "Reason must be 500 characters or fewer"),
  })
  .strict()
export type RequestFareChangeInput = z.infer<typeof requestFareChangeSchema>

/**
 * Payload for `POST /functions/v1/respond-fare-change` and `respond_fare_change` RPC.
 */
export const respondFareChangeSchema = z
  .object({
    request_id: uuidSchema,
    decision: z.enum(FARE_CHANGE_DECISIONS),
  })
  .strict()
export type RespondFareChangeInput = z.infer<typeof respondFareChangeSchema>

/**
 * Payload for `submit_user_fare_confirmation` RPC.
 */
export const submitUserFareConfirmationSchema = z
  .object({
    booking_id: uuidSchema,
    confirmed_fare_paise: paiseSchema.max(
      2_147_483_647,
      "Confirmed fare exceeds maximum supported integer",
    ),
  })
  .strict()
export type SubmitUserFareConfirmationInput = z.infer<
  typeof submitUserFareConfirmationSchema
>

/**
 * Payload for `submit_ride_feedback` RPC.
 */
export const submitRideFeedbackSchema = z
  .object({
    booking_id: uuidSchema,
    rating: z
      .number()
      .int("Rating must be a whole number")
      .min(1, "Rating must be at least 1")
      .max(5, "Rating must be 5 or fewer"),
    comment: optionalTrimmedString(1000, "Comment"),
  })
  .strict()
export type SubmitRideFeedbackInput = z.infer<typeof submitRideFeedbackSchema>

/**
 * Payload for `submit_complaint` RPC.
 */
export const submitComplaintSchema = z
  .object({
    booking_id: uuidSchema.nullable().optional(),
    category: z.enum(COMPLAINT_CATEGORIES),
    description: z
      .string()
      .trim()
      .min(10, "Description must be at least 10 characters")
      .max(2000, "Description must be 2000 characters or fewer"),
  })
  .strict()
export type SubmitComplaintInput = z.infer<typeof submitComplaintSchema>

/**
 * Payload for `admin_resolve_fare_dispute` RPC.
 */
export const adminResolveFareDisputeSchema = z
  .object({
    booking_id: uuidSchema,
    status: z.enum(ADMIN_FARE_DISPUTE_STATUSES),
    notes: z
      .string()
      .trim()
      .min(3, "Notes must be at least 3 characters")
      .max(1000, "Notes must be 1000 characters or fewer"),
  })
  .strict()
export type AdminResolveFareDisputeInput = z.infer<
  typeof adminResolveFareDisputeSchema
>

/**
 * Payload for `admin_update_complaint` RPC.
 */
export const adminUpdateComplaintSchema = z
  .object({
    complaint_id: uuidSchema,
    status: z.enum(ADMIN_COMPLAINT_STATUSES),
    resolution_notes: optionalTrimmedString(1000, "Resolution notes"),
    assigned_to: uuidSchema.nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      (data.status === "resolved" || data.status === "dismissed") &&
      (!data.resolution_notes || data.resolution_notes.trim().length < 3)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["resolution_notes"],
        message:
          "Resolution notes (at least 3 characters) are required when resolving or dismissing a complaint",
      })
    }
  })
export type AdminUpdateComplaintInput = z.infer<
  typeof adminUpdateComplaintSchema
>
