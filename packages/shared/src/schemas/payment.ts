import { z } from "zod"
import {
  donationAmountPaiseSchema,
  e164PhoneSchema,
  normalizeIndianPhone,
  panSchema,
  uuidSchema,
} from "./primitives"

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

const optionalPanField = z
  .union([
    z.string().trim().length(0).transform(() => null),
    z.null(),
    panSchema,
  ])
  .optional()
  .transform((v) => (v === undefined ? null : v))

/**
 * Payload for `POST /functions/v1/create-ride-payment-order`.
 */
export const createRidePaymentOrderSchema = z
  .object({
    booking_id: uuidSchema,
  })
  .strict()
export type CreateRidePaymentOrderInput = z.infer<
  typeof createRidePaymentOrderSchema
>

/**
 * Payload for `POST /functions/v1/create-commission-settlement-order`.
 */
export const createCommissionSettlementOrderSchema = z.object({}).strict()
export type CreateCommissionSettlementOrderInput = z.infer<
  typeof createCommissionSettlementOrderSchema
>

/**
 * Payload for `POST /functions/v1/create-donation-order`.
 * Enforces strict Section 80G fields when `requires_80g === true`.
 */
export const createDonationOrderSchema = z
  .object({
    amount_paise: donationAmountPaiseSchema,
    requires_80g: z.boolean().default(false),
    donor_name: optionalTrimmedString(120),
    donor_email: optionalEmailField,
    donor_phone: optionalNormalizedPhoneField,
    donor_pan: optionalPanField,
    donor_address: optionalTrimmedString(500),
    notes: optionalTrimmedString(500),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.requires_80g) {
      if (!data.donor_name || data.donor_name.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_name"],
          message:
            "Donor legal name (at least 2 characters) is required for Section 80G receipt",
        })
      }

      if (!data.donor_pan) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_pan"],
          message: "Valid 10-character Indian PAN is required for Section 80G receipt",
        })
      }

      if (!data.donor_address || data.donor_address.trim().length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_address"],
          message:
            "Postal address (at least 5 characters) is required for Section 80G receipt",
        })
      }

      if (!data.donor_email && !data.donor_phone) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["donor_email"],
          message:
            "At least one contact method (email or phone) is required for Section 80G receipt",
        })
      }
    }
  })
  .transform((data) => ({
    ...data,
    donor_name:
      data.donor_name && data.donor_name.trim().length > 0
        ? data.donor_name.trim()
        : "Anonymous Well-Wisher",
    donor_email: data.donor_email ?? null,
    donor_phone: data.donor_phone ?? null,
    donor_pan: data.donor_pan ?? null,
    donor_address: data.donor_address ?? null,
    notes: data.notes ?? null,
  }))
export type CreateDonationOrderInput = z.infer<typeof createDonationOrderSchema>

/**
 * Payload for `POST /functions/v1/reconcile-razorpay-order`.
 */
export const reconcileRazorpayOrderSchema = z
  .object({
    entity_type: z.enum(["ride_payment", "commission_settlement", "donation"]),
    razorpay_order_id: z
      .string()
      .trim()
      .min(6, "Razorpay order ID is required")
      .max(128, "Razorpay order ID is too long"),
    mock_status: z.enum(["captured", "failed", "created"]).optional(),
  })
  .strict()
export type ReconcileRazorpayOrderInput = z.infer<
  typeof reconcileRazorpayOrderSchema
>

/**
 * Payload for `admin_record_rider_commission_settlement` RPC.
 */
export const adminRecordCommissionSettlementSchema = z
  .object({
    rider_id: uuidSchema,
    amount_paise: z
      .number()
      .int()
      .positive("Settlement amount must be a positive integer in paise")
      .max(100_000_000, "Settlement amount exceeds maximum single limit"),
    notes: z
      .string()
      .trim()
      .min(3, "Settlement notes (at least 3 characters) are required")
      .max(500, "Settlement notes must be 500 characters or fewer"),
  })
  .strict()
export type AdminRecordCommissionSettlementInput = z.infer<
  typeof adminRecordCommissionSettlementSchema
>

/**
 * Payload for `get_donation_receipt` RPC.
 */
export const getDonationReceiptSchema = z
  .object({
    donation_id: uuidSchema,
    razorpay_order_id: z
      .string()
      .trim()
      .min(6, "Razorpay order ID is required")
      .max(128, "Razorpay order ID is too long"),
  })
  .strict()
export type GetDonationReceiptInput = z.infer<typeof getDonationReceiptSchema>

/**
 * Safe public/donor/admin donation receipt response returned by `get_donation_receipt`.
 */
export const donationReceiptSchema = z.object({
  donation_id: uuidSchema,
  receipt_number: z.string().min(1),
  receipt_issued_at: z.string().min(1),
  captured_at: z.string().min(1),
  amount_paise: donationAmountPaiseSchema,
  currency: z.string().min(1),
  requires_80g: z.boolean(),
  donor_name: z.string().min(1),
  donor_pan_masked: z
    .string()
    .regex(/^XXXXX[0-9]{4}X$/)
    .nullable(),
  donor_address: z.string().nullable(),
  ngo_80g_registration_number: z.string().nullable(),
  ngo_pan: z.string().nullable(),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
})
export type DonationReceipt = z.infer<typeof donationReceiptSchema>
