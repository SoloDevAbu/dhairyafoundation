import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { safeSendUserNotification } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  adminAssignRiderSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

interface AdminAssignResult {
  booking?: {
    id?: string;
    booking_code?: string;
    user_id?: string;
  };
  previous_rider_id?: string | null;
  new_rider_id?: string;
  is_reassignment?: boolean;
}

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

      const payload = (data ?? {}) as AdminAssignResult;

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

      const serviceClient = createServiceClient();
      const booking = payload.booking;

      if (booking?.id && booking.user_id) {
        await safeSendUserNotification(
          serviceClient,
          {
            userId: booking.user_id,
            type: payload.is_reassignment
              ? "booking_reassigned"
              : "booking_assigned",
            title: payload.is_reassignment
              ? "Ambulance Driver Reassigned"
              : "Ambulance Driver Assigned",
            body: `An ambulance driver has been assigned to booking ${booking.booking_code ?? ""}.`,
            data: {
              type: payload.is_reassignment
                ? "booking_reassigned"
                : "booking_assigned",
              booking_id: booking.id,
              booking_code: booking.booking_code ?? "",
            },
          },
          log,
        );
      }

      const riderIdsToLookup = [
        payload.new_rider_id ?? input.rider_id,
        ...(payload.is_reassignment && payload.previous_rider_id
          ? [payload.previous_rider_id]
          : []),
      ];

      try {
        const { data: riderRows } = await serviceClient
          .from("riders")
          .select("id, user_id")
          .in("id", riderIdsToLookup);

        const riderUserMap = new Map<string, string>(
          (riderRows ?? []).map((r) => [r.id as string, r.user_id as string]),
        );

        const newRiderUserId = riderUserMap.get(
          payload.new_rider_id ?? input.rider_id,
        );
        if (newRiderUserId && booking?.id) {
          await safeSendUserNotification(
            serviceClient,
            {
              userId: newRiderUserId,
              type: "rider_assigned_booking",
              title: "New Ride Assigned",
              body: `Admin assigned you to booking ${booking.booking_code ?? ""}.`,
              data: {
                type: "rider_assigned_booking",
                booking_id: booking.id,
                booking_code: booking.booking_code ?? "",
              },
            },
            log,
          );
        }

        if (payload.is_reassignment && payload.previous_rider_id && booking?.id) {
          const prevRiderUserId = riderUserMap.get(payload.previous_rider_id);
          if (prevRiderUserId) {
            await safeSendUserNotification(
              serviceClient,
              {
                userId: prevRiderUserId,
                type: "rider_unassigned_booking",
                title: "Ride Reassigned",
                body: `Booking ${booking.booking_code ?? ""} has been reassigned to another driver by admin.`,
                data: {
                  type: "rider_unassigned_booking",
                  booking_id: booking.id,
                  booking_code: booking.booking_code ?? "",
                },
              },
              log,
            );
          }
        }
      } catch (lookupErr) {
        log.warn("booking.admin_assign_rider_lookup_failed", {
          booking_id: input.booking_id,
          error: lookupErr instanceof Error ? lookupErr.message : String(lookupErr),
        });
      }

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
