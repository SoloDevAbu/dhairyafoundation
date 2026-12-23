import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { assertEdgeLegacyOfferResponseEnabled } from "../_shared/intake.ts";
import { safeSendUserNotification } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  parseJsonBody,
  respondBookingOfferSchema,
} from "../_shared/validation.ts";

interface RespondOfferResult {
  booking?: {
    id?: string;
    booking_code?: string;
    user_id?: string;
    estimated_fare_paise?: number;
  };
  escalation?: {
    escalated?: boolean;
    status?: string;
    offered_rider_user_ids?: string[];
  } | null;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, respondBookingOfferSchema);
      const serviceClient = createServiceClient();
      await assertEdgeLegacyOfferResponseEnabled(serviceClient);

      const rpcPromise = input.action === "accept"
        ? userClient.rpc("accept_booking_offer", {
          p_offer_id: input.offer_id,
        })
        : userClient.rpc("reject_booking_offer", {
          p_offer_id: input.offer_id,
          p_reason: input.reason ?? null,
        });

      const { data, error } = await rpcPromise;
      if (error) {
        throw parsePgError(error);
      }

      log.info(
        input.action === "accept"
          ? "booking.offer_accepted"
          : "booking.offer_rejected",
        {
          user_id: user.id,
          offer_id: input.offer_id,
          action: input.action,
        },
      );

      const payload = (data ?? {}) as RespondOfferResult;

      if (input.action === "accept" && payload.booking?.user_id) {
        await safeSendUserNotification(
          serviceClient,
          {
            userId: payload.booking.user_id,
            type: "booking_accepted",
            title: "Ambulance Driver Assigned",
            body: `An ambulance driver has accepted your booking (${payload.booking.booking_code ?? ""}).`,
            data: {
              type: "booking_accepted",
              booking_id: payload.booking.id ?? "",
              booking_code: payload.booking.booking_code ?? "",
            },
          },
          log,
        );
      } else if (
        input.action === "reject" &&
        payload.escalation?.escalated === true &&
        Array.isArray(payload.escalation.offered_rider_user_ids)
      ) {
        for (const riderUserId of payload.escalation.offered_rider_user_ids) {
          await safeSendUserNotification(
            serviceClient,
            {
              userId: riderUserId,
              type: "booking_offer",
              title: "New Ambulance Ride Offer",
              body: "A nearby ambulance request is waiting for acceptance.",
              data: {
                type: "booking_offer",
              },
            },
            log,
          );
        }
      }

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
