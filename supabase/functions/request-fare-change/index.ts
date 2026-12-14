import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import {
  requireIdempotencyKey,
  withIdempotency,
} from "../_shared/idempotency.ts";
import { safeSendUserNotification } from "../_shared/notifications.ts";
import { enforceAuthMutationRateLimit } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  parseJsonBody,
  requestFareChangeSchema,
} from "../_shared/validation.ts";

interface RequestFareChangeResult {
  fare_change_request?: {
    id?: string;
    booking_id?: string;
    previous_fare_paise?: number | null;
    proposed_fare_paise?: number;
    status?: string;
  };
  booking_user_id?: string | null;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();
      await enforceAuthMutationRateLimit(
        serviceClient,
        "request_fare_change:user",
        user.id,
      );
      const idempotencyKey = requireIdempotencyKey(req);
      const input = await parseJsonBody(req, requestFareChangeSchema);

      const result = await withIdempotency<RequestFareChangeResult>(
        serviceClient,
        {
          actorId: user.id,
          scope: "request_fare_change",
          key: idempotencyKey,
          payload: input,
          execute: async () => {
            const { data, error } = await userClient.rpc(
              "request_fare_change",
              {
                p_booking_id: input.booking_id,
                p_proposed_fare_paise: input.proposed_fare_paise,
                p_reason: input.reason,
              },
            );

            if (error) {
              throw parsePgError(error);
            }

            const payload = (data ?? {}) as RequestFareChangeResult;

            log.info("fare.change_requested", {
              rider_user_id: user.id,
              booking_id: input.booking_id,
              request_id: payload.fare_change_request?.id ?? null,
              booking_user_id: payload.booking_user_id ?? null,
              previous_fare_paise:
                payload.fare_change_request?.previous_fare_paise ?? null,
              proposed_fare_paise:
                payload.fare_change_request?.proposed_fare_paise ??
                input.proposed_fare_paise,
            });

            return {
              status: 201,
              data: payload,
            };
          },
        },
      );

      if (result.replayed) {
        log.info("fare.change_request_replayed", {
          rider_user_id: user.id,
          booking_id: input.booking_id,
          request_id: result.data.fare_change_request?.id ?? null,
        });
      } else if (result.data.booking_user_id) {
        const proposedRupees = Math.round(
          (result.data.fare_change_request?.proposed_fare_paise ??
            input.proposed_fare_paise) / 100,
        );
        await safeSendUserNotification(
          serviceClient,
          {
            userId: result.data.booking_user_id,
            type: "fare_change_requested",
            title: "Fare Adjustment Requested",
            body: `Your driver proposed a revised fare of ₹${proposedRupees}. Please approve or reject.`,
            data: {
              type: "fare_change_requested",
              booking_id: input.booking_id,
              fare_change_request_id: result.data.fare_change_request?.id ?? "",
            },
          },
          log,
        );
      }

      return jsonSuccess(req, result.data, {
        status: result.status,
        requestId,
      });
    },
  }),
);
