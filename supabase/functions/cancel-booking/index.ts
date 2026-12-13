import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";
import { cancelBookingSchema, parseJsonBody } from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, cancelBookingSchema);

      const { data, error } = await userClient.rpc("cancel_booking", {
        p_booking_id: input.booking_id,
        p_reason: input.reason ?? null,
      });

      if (error) {
        throw parsePgError(error);
      }

      const payload = data as { cancelled_by_role?: string };

      log.info("booking.cancelled", {
        user_id: user.id,
        booking_id: input.booking_id,
        cancelled_by_role: payload.cancelled_by_role,
      });

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
