import { z } from "zod"
import { BOOKING_STATUSES, DEFAULT_OPERATIONAL_CONFIG } from "../constants/domain"
import { paiseSchema, uuidSchema } from "./primitives"

/**
 * Sequential ride execution statuses controllable by the assigned rider.
 */
export const RIDE_TRANSITION_STATUSES = [
  "arrived_at_pickup",
  "in_progress",
  "completed",
] as const
export type RideTransitionStatus = (typeof RIDE_TRANSITION_STATUSES)[number]

/**
 * Allowed viewer perspectives for paginated ride history queries.
 */
export const RIDE_HISTORY_MODES = ["user", "rider"] as const
export type RideHistoryMode = (typeof RIDE_HISTORY_MODES)[number]

/**
 * Payload for `upsert_rider_location` RPC.
 */
export const upsertRiderLocationSchema = z
  .object({
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
    heading: z.number().finite().min(0).max(360).nullable().optional(),
    speed_mps: z.number().finite().min(0).nullable().optional(),
    accuracy_meters: z.number().finite().min(0).nullable().optional(),
  })
  .strict()
export type UpsertRiderLocationInput = z.infer<
  typeof upsertRiderLocationSchema
>

/**
 * Payload for `POST /functions/v1/update-ride-status` and `transition_ride_status` RPC.
 */
export const updateRideStatusSchema = z
  .object({
    booking_id: uuidSchema,
    next_status: z.enum(RIDE_TRANSITION_STATUSES),
    rider_reported_fare_paise: paiseSchema
      .max(2_147_483_647, "Reported fare exceeds maximum supported integer")
      .nullable()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.next_status !== "completed" &&
      data.rider_reported_fare_paise !== undefined &&
      data.rider_reported_fare_paise !== null
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rider_reported_fare_paise"],
        message:
          "rider_reported_fare_paise can only be provided when next_status is 'completed'",
      })
    }
  })
export type UpdateRideStatusInput = z.infer<typeof updateRideStatusSchema>

/**
 * Payload for `get_active_ride_tracking` RPC.
 */
export const getActiveRideTrackingSchema = z
  .object({
    booking_id: uuidSchema,
  })
  .strict()
export type GetActiveRideTrackingInput = z.infer<
  typeof getActiveRideTrackingSchema
>

/**
 * Payload for `get_my_ride_history` RPC.
 */
export const getMyRideHistorySchema = z
  .object({
    mode: z.enum(RIDE_HISTORY_MODES).default("user"),
    status: z.enum(BOOKING_STATUSES).nullable().optional(),
    page: z.coerce.number().int().min(1).default(1),
    page_size: z.coerce
      .number()
      .int()
      .min(1)
      .max(DEFAULT_OPERATIONAL_CONFIG.MAX_PAGE_SIZE)
      .default(DEFAULT_OPERATIONAL_CONFIG.DEFAULT_PAGE_SIZE),
  })
  .strict()
export type GetMyRideHistoryInput = z.infer<typeof getMyRideHistorySchema>
