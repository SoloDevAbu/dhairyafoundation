import { z } from "zod"
import { RIDE_PAYMENT_METHODS } from "../constants/domain"
import {
  commissionRateBpsSchema,
  coordinateSchema,
  e164PhoneSchema,
  normalizeIndianPhone,
  paiseSchema,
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

const optionalNormalizedPhoneField = z
  .union([
    z
      .string()
      .trim()
      .length(0)
      .transform(() => null),
    z.null(),
    normalizedPhoneField,
  ])
  .optional()

/**
 * Payload for `estimate_ambulance_fare` RPC.
 */
export const estimateAmbulanceFareSchema = z
  .object({
    pickup: coordinateSchema,
    destination: coordinateSchema,
  })
  .strict()
export type EstimateAmbulanceFareInput = z.infer<
  typeof estimateAmbulanceFareSchema
>

/**
 * Response returned by `estimate_ambulance_fare` RPC.
 */
export const fareEstimateResponseSchema = z.object({
  estimated_distance_meters: z.number().int().min(0),
  estimated_fare_paise: paiseSchema,
  per_km_rate_paise: paiseSchema,
  base_fare_paise: paiseSchema,
  minimum_fare_paise: paiseSchema,
  road_distance_multiplier: z.number().min(1).max(3),
  commission_rate_bps: commissionRateBpsSchema,
  emergency_phone: z.string().trim().min(1),
})
export type FareEstimateResponse = z.infer<typeof fareEstimateResponseSchema>

/**
 * Payload for `POST /functions/v1/create-booking`.
 */
export const createBookingSchema = z
  .object({
    pickup: coordinateSchema,
    pickup_address: z
      .string()
      .trim()
      .min(3, "Pickup address must be at least 3 characters")
      .max(500, "Pickup address must be 500 characters or fewer"),
    pickup_landmark: optionalTrimmedString(200),
    destination: coordinateSchema,
    destination_address: z
      .string()
      .trim()
      .min(3, "Destination address must be at least 3 characters")
      .max(500, "Destination address must be 500 characters or fewer"),
    payment_method: z.enum(RIDE_PAYMENT_METHODS).default("cash"),
    patient_name: optionalTrimmedString(120),
    patient_phone: optionalNormalizedPhoneField,
    emergency_notes: optionalTrimmedString(500),
  })
  .strict()
export type CreateBookingInput = z.infer<typeof createBookingSchema>

/**
 * Payload for `POST /functions/v1/respond-booking-offer`.
 */
export const respondBookingOfferSchema = z
  .object({
    offer_id: uuidSchema,
    action: z.enum(["accept", "reject"]),
    reason: optionalTrimmedString(500),
  })
  .strict()
export type RespondBookingOfferInput = z.infer<
  typeof respondBookingOfferSchema
>

/**
 * Payload for `POST /functions/v1/cancel-booking`.
 */
export const cancelBookingSchema = z
  .object({
    booking_id: uuidSchema,
    reason: optionalTrimmedString(500),
    idempotency_key: uuidSchema.optional(),
  })
  .strict()
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>

/**
 * Payload for `POST /functions/v1/admin-assign-rider`.
 */
export const adminAssignRiderSchema = z
  .object({
    booking_id: uuidSchema,
    rider_id: uuidSchema,
    reason: z
      .string()
      .trim()
      .min(3, "Assignment reason must be at least 3 characters")
      .max(500, "Assignment reason must be 500 characters or fewer"),
  })
  .strict()
export type AdminAssignRiderInput = z.infer<typeof adminAssignRiderSchema>
