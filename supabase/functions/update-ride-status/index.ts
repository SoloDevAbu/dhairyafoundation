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
  parseJsonBody,
  updateRideStatusSchema,
  uuidSchema,
} from "../_shared/validation.ts";
import { safeDeliverBookingNotificationBatch } from "../_shared/v2-notifications.ts";

interface TransitionRideStatusResult {
  booking?: {
    id?: string;
    booking_code?: string;
    user_id?: string;
    dispatch_mode?: string;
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
  notification_intent_ids?: string[];
  overrun_overlap_booking_ids?: string[];
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user, client: userClient } = await requireAuthenticatedUser(req);
      const input = await parseJsonBody(req, updateRideStatusSchema);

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
          resolvedIdempotencyKey.toLowerCase() !==
            parsedHeader.data.toLowerCase()
        ) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Body idempotency_key must match Idempotency-Key header.",
            400,
          );
        }
        resolvedIdempotencyKey = parsedHeader.data;
      }

      const { data, error } = input.next_status === "driver_en_route"
        ? await userClient.rpc("start_pickup", {
          p_booking_id: input.booking_id,
          p_idempotency_key: resolvedIdempotencyKey,
        })
        : await userClient.rpc("transition_ride_status", {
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
        dispatch_mode: result.booking?.dispatch_mode ?? null,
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

      const serviceClient = createServiceClient();

      if (result.booking?.dispatch_mode === "user_selected") {
        const intentIds = Array.isArray(result.notification_intent_ids)
          ? result.notification_intent_ids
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
      } else if (result.booking?.user_id && result.booking?.id) {
        const statusMessages: Record<string, { title: string; body: string }> = {
          arrived_at_pickup: {
            title: "Ambulance Arrived",
            body: `Your ambulance for booking ${result.booking.booking_code ?? ""} has arrived at pickup.`,
          },
          in_progress: {
            title: "Ride Started",
            body: `Your ambulance ride (${result.booking.booking_code ?? ""}) is now in progress.`,
          },
          completed: {
            title: "Ride Completed",
            body: `Your ambulance ride (${result.booking.booking_code ?? ""}) has been completed.`,
          },
        };
        const msg = statusMessages[input.next_status];
        if (msg) {
          await safeSendUserNotification(
            serviceClient,
            {
              userId: result.booking.user_id,
              type: `ride_${input.next_status}`,
              title: msg.title,
              body: msg.body,
              data: {
                type: `ride_${input.next_status}`,
                booking_id: result.booking.id,
                booking_code: result.booking.booking_code ?? "",
                status: input.next_status,
              },
            },
            log,
          );
        }
      }

      if (result.commission_posted?.is_dues_blocked === true) {
        await safeSendUserNotification(
          serviceClient,
          {
            userId: user.id,
            type: "rider_dues_blocked",
            title: "Commission Dues Limit Reached",
            body: "You have reached the maximum unpaid cash rides limit. Please settle your pending commission dues to receive new rides.",
            data: {
              type: "rider_dues_blocked",
              booking_id: input.booking_id,
              commission_due_paise: String(
                result.commission_posted.commission_due_paise ?? 0,
              ),
            },
          },
          log,
        );
      }

      return jsonSuccess(req, data, { status: 200, requestId });
    },
  }),
);
