import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import {
  requireIdempotencyKey,
  withIdempotency,
} from "../_shared/idempotency.ts";
import { assertEdgeLegacyCreateEnabled } from "../_shared/intake.ts";
import { safeSendUserNotification } from "../_shared/notifications.ts";
import { enforceAuthMutationRateLimit } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import { createBookingSchema, parseJsonBody } from "../_shared/validation.ts";

interface BookingDispatchResult {
  booking: {
    id: string;
    booking_code: string;
    status: string;
    estimated_fare_paise: number;
    estimated_distance_meters: number;
  };
  offers: unknown[];
  offered_rider_user_ids: string[];
  emergency_phone: string;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();
      await enforceAuthMutationRateLimit(
        serviceClient,
        "create_booking:user",
        user.id,
      );
      await assertEdgeLegacyCreateEnabled(serviceClient);
      const idempotencyKey = requireIdempotencyKey(req);
      const input = await parseJsonBody(req, createBookingSchema);

      const result = await withIdempotency<BookingDispatchResult>(
        serviceClient,
        {
          actorId: user.id,
          scope: "create_booking",
          key: idempotencyKey,
          payload: input,
          execute: async () => {
            const { data, error } = await userClient.rpc(
              "create_booking_and_dispatch_wave",
              {
                p_pickup_lat: input.pickup.lat,
                p_pickup_lng: input.pickup.lng,
                p_pickup_address: input.pickup_address,
                p_destination_lat: input.destination.lat,
                p_destination_lng: input.destination.lng,
                p_destination_address: input.destination_address,
                p_payment_method: input.payment_method,
                p_pickup_landmark: input.pickup_landmark ?? null,
                p_patient_name: input.patient_name ?? null,
                p_patient_phone: input.patient_phone ?? null,
                p_emergency_notes: input.emergency_notes ?? null,
              },
            );

            if (error) {
              throw parsePgError(error);
            }

            const payload = data as BookingDispatchResult;

            log.info(
              payload.offers.length > 0
                ? "booking.dispatched"
                : "booking.no_rider_available",
              {
                user_id: user.id,
                booking_id: payload.booking.id,
                booking_code: payload.booking.booking_code,
                status: payload.booking.status,
                offer_count: payload.offers.length,
                offered_rider_count: payload.offered_rider_user_ids.length,
              },
            );

            return {
              status: 201,
              data: payload,
            };
          },
        },
      );

      if (result.replayed) {
        log.info("booking.create_replayed", {
          user_id: user.id,
          booking_id: result.data.booking?.id,
        });
      } else {
        const riderUserIds = Array.isArray(result.data.offered_rider_user_ids)
          ? result.data.offered_rider_user_ids
          : [];
        const fareRupees = Math.round(
          (result.data.booking?.estimated_fare_paise ?? 0) / 100,
        );
        for (const riderUserId of riderUserIds) {
          await safeSendUserNotification(
            serviceClient,
            {
              userId: riderUserId,
              type: "booking_offer",
              title: "New Ambulance Ride Offer",
              body: `New ambulance request (${result.data.booking.booking_code}). Est. fare ₹${fareRupees}.`,
              data: {
                type: "booking_offer",
                booking_id: result.data.booking.id,
                booking_code: result.data.booking.booking_code,
              },
            },
            log,
          );
        }
      }

      return jsonSuccess(req, result.data, {
        status: result.status,
        requestId,
      });
    },
  }),
);
