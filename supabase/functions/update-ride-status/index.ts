import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";
import {
  parseJsonBody,
  updateRideStatusSchema,
} from "../_shared/validation.ts";

interface TransitionRideStatusResult {
  booking?: {
    id?: string;
    status?: string;
    payment_method?: string;
    fare_mismatch?: boolean;
  };
  commission_posted?: {
    payment_method?: string;
    commission_amount_paise?: number;
    unpaid_cash_rides_count?: number;
    max_unpaid_cash_rides?: number;
    commission_due_paise?: number;
    is_dues_blocked?: boolean;
  } | null;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, updateRideStatusSchema);

      const { data, error } = await userClient.rpc("transition_ride_status", {
        p_booking_id: input.booking_id,
        p_next_status: input.next_status,
        p_rider_reported_fare_paise: input.rider_reported_fare_paise ?? null,
      });

      if (error) {
        throw parsePgError(error);
      }

      const result = (data ?? {}) as TransitionRideStatusResult;

      log.info("ride.status_updated", {
        user_id: user.id,
        booking_id: input.booking_id,
        next_status: input.next_status,
        payment_method: result.booking?.payment_method ?? null,
        fare_mismatch: result.booking?.fare_mismatch ?? false,
      });

      if (result.commission_posted?.is_dues_blocked === true) {
        log.warn("rider.dues_blocked_after_cash_ride", {
          user_id: user.id,
          booking_id: input.booking_id,
          unpaid_cash_rides_count:
            result.commission_posted.unpaid_cash_rides_count ?? null,
          max_unpaid_cash_rides:
            result.commission_posted.max_unpaid_cash_rides ?? null,
          commission_due_paise:
            result.commission_posted.commission_due_paise ?? null,
        });
      }

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
