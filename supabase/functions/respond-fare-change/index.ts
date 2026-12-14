import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { safeSendUserNotification } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  parseJsonBody,
  respondFareChangeSchema,
} from "../_shared/validation.ts";

interface RespondFareChangeResult {
  fare_change_request?: {
    id?: string;
    booking_id?: string;
    status?: string;
    proposed_fare_paise?: number;
  };
  booking?: {
    id?: string;
    agreed_fare_paise?: number | null;
    commission_amount_paise?: number;
  };
  rider_user_id?: string | null;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, respondFareChangeSchema);

      const { data, error } = await userClient.rpc("respond_fare_change", {
        p_request_id: input.request_id,
        p_decision: input.decision,
      });

      if (error) {
        throw parsePgError(error);
      }

      const payload = (data ?? {}) as RespondFareChangeResult;

      log.info("fare.change_responded", {
        user_id: user.id,
        request_id: input.request_id,
        decision: input.decision,
        booking_id: payload.booking?.id ??
          payload.fare_change_request?.booking_id ?? null,
        agreed_fare_paise: payload.booking?.agreed_fare_paise ?? null,
        commission_amount_paise: payload.booking?.commission_amount_paise ??
          null,
        rider_user_id: payload.rider_user_id ?? null,
      });

      if (payload.rider_user_id) {
        const serviceClient = createServiceClient();
        const isApproved = input.decision === "approved";
        await safeSendUserNotification(
          serviceClient,
          {
            userId: payload.rider_user_id,
            type: isApproved
              ? "fare_change_approved"
              : "fare_change_rejected",
            title: isApproved
              ? "Fare Change Approved"
              : "Fare Change Rejected",
            body: isApproved
              ? `Passenger approved the revised fare (₹${Math.round((payload.booking?.agreed_fare_paise ?? 0) / 100)}).`
              : "Passenger rejected your fare change request. Original fare remains active.",
            data: {
              type: isApproved
                ? "fare_change_approved"
                : "fare_change_rejected",
              booking_id: payload.booking?.id ??
                payload.fare_change_request?.booking_id ?? "",
              fare_change_request_id: input.request_id,
            },
          },
          log,
        );
      }

      return jsonSuccess(req, payload, { status: 200, requestId });
    },
  }),
);
