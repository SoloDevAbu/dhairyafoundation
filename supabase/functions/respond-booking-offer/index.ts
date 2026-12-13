import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";
import {
  parseJsonBody,
  respondBookingOfferSchema,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, respondBookingOfferSchema);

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

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
