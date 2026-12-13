import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { requireAuthenticatedUser } from "../_shared/supabase.ts";
import {
  adminAssignRiderSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, adminAssignRiderSchema);

      const { data, error } = await userClient.rpc(
        "admin_assign_or_reassign_rider",
        {
          p_booking_id: input.booking_id,
          p_rider_id: input.rider_id,
          p_reason: input.reason,
        },
      );

      if (error) {
        throw parsePgError(error);
      }

      const payload = data as { is_reassignment?: boolean };

      log.info(
        payload.is_reassignment
          ? "booking.admin_reassigned_rider"
          : "booking.admin_assigned_rider",
        {
          admin_user_id: user.id,
          booking_id: input.booking_id,
          rider_id: input.rider_id,
        },
      );

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
