import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import {
  requireIdempotencyKey,
  withIdempotency,
} from "../_shared/idempotency.ts";
import {
  createRazorpayOrder,
  getRazorpayPublicKeyId,
} from "../_shared/razorpay.ts";
import { enforceAuthMutationRateLimit } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  createRidePaymentOrderSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

const LEGACY_PAYABLE_BOOKING_STATUSES = new Set([
  "accepted",
  "arrived_at_pickup",
  "in_progress",
  "completed",
]);

const V2_PAYABLE_BOOKING_STATUSES = new Set(["completed"]);

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();
      await enforceAuthMutationRateLimit(
        serviceClient,
        "create_ride_payment_order:user",
        user.id,
      );
      const idempotencyKey = requireIdempotencyKey(req);
      const input = await parseJsonBody(req, createRidePaymentOrderSchema);

      const result = await withIdempotency(serviceClient, {
        actorId: user.id,
        scope: "create_ride_payment_order",
        key: idempotencyKey,
        payload: input,
        execute: async () => {
          const { data: profile, error: profileErr } = await serviceClient
            .from("profiles")
            .select("id, account_status")
            .eq("id", user.id)
            .maybeSingle();

          if (profileErr) {
            throw parsePgError(profileErr);
          }

          if (!profile || profile.account_status !== "active") {
            throw new AppError(
              ERROR_CODES.ACCOUNT_SUSPENDED,
              "Your account is suspended or deactivated.",
              403,
            );
          }

          const { data: booking, error: bookingErr } = await serviceClient
            .from("bookings")
            .select(
              "id, user_id, assigned_rider_id, dispatch_mode, status, payment_method, ride_payment_status, agreed_fare_paise, estimated_fare_paise, commission_rate_bps_snapshot",
            )
            .eq("id", input.booking_id)
            .maybeSingle();

          if (bookingErr) {
            throw parsePgError(bookingErr);
          }

          if (!booking) {
            throw new AppError(
              ERROR_CODES.NOT_FOUND,
              "Booking not found.",
              404,
            );
          }

          if (booking.user_id !== user.id) {
            throw new AppError(
              ERROR_CODES.FORBIDDEN,
              "You do not have permission to pay for this booking.",
              403,
            );
          }

          if (booking.payment_method !== "online") {
            throw new AppError(
              ERROR_CODES.VALIDATION_ERROR,
              "Online payment orders can only be created for bookings with payment_method = 'online'.",
              400,
            );
          }

          const isV2Booking = booking.dispatch_mode === "user_selected";
          const allowedStatuses = isV2Booking
            ? V2_PAYABLE_BOOKING_STATUSES
            : LEGACY_PAYABLE_BOOKING_STATUSES;

          if (!allowedStatuses.has(booking.status)) {
            throw new AppError(
              ERROR_CODES.INVALID_STATE_TRANSITION,
              isV2Booking
                ? `Online payment for V2 scheduled bookings can only be initiated after completion (current status: '${booking.status}').`
                : `Cannot initiate ride payment while booking is in '${booking.status}' status.`,
              409,
            );
          }

          if (booking.ride_payment_status === "captured") {
            throw new AppError(
              ERROR_CODES.CONFLICT,
              "Ride payment has already been captured for this booking.",
              409,
            );
          }

          const { data: existingCaptured, error: capturedCheckErr } =
            await serviceClient
              .from("ride_payments")
              .select("id")
              .eq("booking_id", booking.id)
              .eq("status", "captured")
              .limit(1);

          if (capturedCheckErr) {
            throw parsePgError(capturedCheckErr);
          }

          if (existingCaptured && existingCaptured.length > 0) {
            throw new AppError(
              ERROR_CODES.CONFLICT,
              "Ride payment has already been captured for this booking.",
              409,
            );
          }

          const grossAmountPaise = booking.agreed_fare_paise ??
            booking.estimated_fare_paise;
          if (!grossAmountPaise || grossAmountPaise <= 0) {
            throw new AppError(
              ERROR_CODES.VALIDATION_ERROR,
              "Booking fare amount must be greater than zero before creating a payment order.",
              400,
            );
          }

          const commissionRateBps = booking.commission_rate_bps_snapshot ?? 0;
          const commissionAmountPaise = Math.round(
            (grossAmountPaise * commissionRateBps) / 10000,
          );
          const riderNetAmountPaise = grossAmountPaise - commissionAmountPaise;

          const order = await createRazorpayOrder({
            amountPaise: grossAmountPaise,
            currency: "INR",
            receipt: `ride_${booking.id.replace(/-/g, "").slice(0, 24)}`,
            notes: {
              entity_type: "ride_payment",
              booking_id: booking.id,
              user_id: user.id,
            },
          });

          const { data: inserted, error: insertErr } = await serviceClient
            .from("ride_payments")
            .insert({
              booking_id: booking.id,
              user_id: user.id,
              rider_id: booking.assigned_rider_id ?? null,
              razorpay_order_id: order.id,
              gross_amount_paise: grossAmountPaise,
              commission_rate_bps: commissionRateBps,
              commission_amount_paise: commissionAmountPaise,
              rider_net_amount_paise: riderNetAmountPaise,
              currency: "INR",
              status: "created",
            })
            .select("id")
            .single();

          if (insertErr || !inserted) {
            throw parsePgError(
              insertErr ?? new Error("Failed to insert ride payment record."),
            );
          }

          if (
            booking.ride_payment_status === null ||
            booking.ride_payment_status === "failed"
          ) {
            const { error: updateBookingErr } = await serviceClient
              .from("bookings")
              .update({ ride_payment_status: "created" })
              .eq("id", booking.id)
              .or("ride_payment_status.is.null,ride_payment_status.neq.captured");

            if (updateBookingErr) {
              throw parsePgError(updateBookingErr);
            }
          }

          return {
            status: 201,
            data: {
              ride_payment_id: inserted.id,
              booking_id: booking.id,
              razorpay_order_id: order.id,
              razorpay_key_id: getRazorpayPublicKeyId(),
              amount_paise: grossAmountPaise,
              commission_amount_paise: commissionAmountPaise,
              rider_net_amount_paise: riderNetAmountPaise,
              currency: "INR",
            },
          };
        },
      });

      log.info("payment.ride_order_ready", {
        user_id: user.id,
        booking_id: input.booking_id,
        replayed: result.replayed,
      });

      return jsonSuccess(req, result.data, { status: result.status, requestId });
    },
  }),
);
