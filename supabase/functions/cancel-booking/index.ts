import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { safeSendUserNotification } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  cancelBookingSchema,
  parseJsonBody,
  uuidSchema,
} from "../_shared/validation.ts";
import { safeDeliverBookingNotificationBatch } from "../_shared/v2-notifications.ts";

interface CancelBookingResult {
  booking?: {
    id?: string;
    booking_code?: string;
    user_id?: string;
    assigned_rider_id?: string | null;
    dispatch_mode?: string;
    status?: string;
  };
  cancelled_by_role?: string;
  notification_intent_ids?: string[];
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, cancelBookingSchema);

      const rawIdemHeader = req.headers.get("Idempotency-Key")?.trim() ?? null;
      let resolvedIdempotencyKey: string | null = input.idempotency_key ?? null;
      if (rawIdemHeader) {
        const parsedHeader = uuidSchema.safeParse(rawIdemHeader);
        if (!parsedHeader.success) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Idempotency-Key header must be a valid UUID.",
            400,
          );
        }
        if (
          resolvedIdempotencyKey &&
          resolvedIdempotencyKey.toLowerCase() !== parsedHeader.data.toLowerCase()
        ) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Body idempotency_key must match Idempotency-Key header.",
            400,
          );
        }
        resolvedIdempotencyKey = parsedHeader.data;
      }

      const { data, error } = await userClient.rpc("cancel_booking", {
        p_booking_id: input.booking_id,
        p_reason: input.reason ?? null,
        p_idempotency_key: resolvedIdempotencyKey,
      });

      if (error) {
        throw parsePgError(error);
      }

      const payload = (data ?? {}) as CancelBookingResult;

      log.info("booking.cancelled", {
        user_id: user.id,
        booking_id: input.booking_id,
        dispatch_mode: payload.booking?.dispatch_mode,
        cancelled_by_role: payload.cancelled_by_role,
      });

      const serviceClient = createServiceClient();
      const booking = payload.booking;
      const role = payload.cancelled_by_role;

      if (booking?.dispatch_mode === "user_selected") {
        const intentIds = Array.isArray(payload.notification_intent_ids)
          ? payload.notification_intent_ids
          : [];
        if (intentIds.length > 0) {
          await safeDeliverBookingNotificationBatch(
            serviceClient,
            {
              notificationIds: intentIds,
              batchSize: Math.min(100, Math.max(20, intentIds.length)),
            },
            log,
          );
        }
      } else if (booking?.id) {
        if ((role === "rider" || role === "admin") && booking.user_id) {
          await safeSendUserNotification(
            serviceClient,
            {
              userId: booking.user_id,
              type: "booking_cancelled",
              title: "Ambulance Booking Cancelled",
              body: `Booking ${booking.booking_code ?? ""} was cancelled by ${role}.`,
              data: {
                type: "booking_cancelled",
                booking_id: booking.id,
                booking_code: booking.booking_code ?? "",
                cancelled_by_role: role,
              },
            },
            log,
          );
        }

        if (
          (role === "user" || role === "admin") &&
          booking.assigned_rider_id
        ) {
          try {
            const { data: riderRow } = await serviceClient
              .from("riders")
              .select("user_id")
              .eq("id", booking.assigned_rider_id)
              .maybeSingle();

            if (riderRow?.user_id) {
              await safeSendUserNotification(
                serviceClient,
                {
                  userId: riderRow.user_id as string,
                  type: "booking_cancelled",
                  title: "Assigned Ride Cancelled",
                  body: `Booking ${booking.booking_code ?? ""} was cancelled by ${role}.`,
                  data: {
                    type: "booking_cancelled",
                    booking_id: booking.id,
                    booking_code: booking.booking_code ?? "",
                    cancelled_by_role: role,
                  },
                },
                log,
              );
            }
          } catch (lookupErr) {
            log.warn("booking.cancel_rider_lookup_failed", {
              booking_id: booking.id,
              error: lookupErr instanceof Error ? lookupErr.message : String(lookupErr),
            });
          }
        }
      }

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
