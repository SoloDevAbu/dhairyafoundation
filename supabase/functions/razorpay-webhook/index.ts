import type { SupabaseClient } from "@supabase/supabase-js";
import { getRequiredEnv } from "../_shared/env.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { verifyRazorpayWebhookSignature } from "../_shared/razorpay.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient } from "../_shared/supabase.ts";

type PaymentEntityType =
  | "ride_payment"
  | "commission_settlement"
  | "donation";

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        error_description?: string | null;
        error_reason?: string | null;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
    };
  };
}

async function resolveEntityTypeByOrderId(
  serviceClient: SupabaseClient,
  orderId: string,
): Promise<PaymentEntityType | null> {
  const [rideRes, commissionRes, donationRes] = await Promise.all([
    serviceClient
      .from("ride_payments")
      .select("id")
      .eq("razorpay_order_id", orderId)
      .limit(1),
    serviceClient
      .from("rider_commission_settlements")
      .select("id")
      .eq("razorpay_order_id", orderId)
      .limit(1),
    serviceClient
      .from("donations")
      .select("id")
      .eq("razorpay_order_id", orderId)
      .limit(1),
  ]);

  if (rideRes.error) throw parsePgError(rideRes.error);
  if (commissionRes.error) throw parsePgError(commissionRes.error);
  if (donationRes.error) throw parsePgError(donationRes.error);

  if (rideRes.data && rideRes.data.length > 0) return "ride_payment";
  if (commissionRes.data && commissionRes.data.length > 0) {
    return "commission_settlement";
  }
  if (donationRes.data && donationRes.data.length > 0) return "donation";
  return null;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const rawBody = await req.text();
      const signature = req.headers.get("X-Razorpay-Signature");
      const webhookSecret = getRequiredEnv("RAZORPAY_WEBHOOK_SECRET");

      const validSig = await verifyRazorpayWebhookSignature(
        rawBody,
        signature,
        webhookSecret,
      );
      if (!validSig) {
        throw new AppError(
          ERROR_CODES.WEBHOOK_SIGNATURE_INVALID,
          "Invalid Razorpay webhook signature.",
          401,
        );
      }

      let parsed: RazorpayWebhookPayload;
      try {
        parsed = JSON.parse(rawBody) as RazorpayWebhookPayload;
      } catch (err) {
        throw new AppError(
          ERROR_CODES.INVALID_JSON,
          "Webhook body contains malformed JSON.",
          400,
          undefined,
          err,
        );
      }

      const eventType = typeof parsed.event === "string" && parsed.event.trim()
        ? parsed.event.trim()
        : "unknown";
      const paymentEntity = parsed.payload?.payment?.entity;
      const orderEntity = parsed.payload?.order?.entity;

      const orderId = paymentEntity?.order_id?.trim() ||
        orderEntity?.id?.trim() ||
        null;
      const paymentId = paymentEntity?.id?.trim() ||
        (eventType === "order.paid" && orderId ? `order_paid_${orderId}` : null);
      const amountPaise = typeof paymentEntity?.amount === "number"
        ? paymentEntity.amount
        : typeof orderEntity?.amount === "number"
        ? orderEntity.amount
        : null;
      const failureReason = paymentEntity?.error_description?.trim() ||
        paymentEntity?.error_reason?.trim() ||
        null;

      const headerEventId = req.headers.get("x-razorpay-event-id")?.trim();
      const eventId = headerEventId && headerEventId.length > 0
        ? headerEventId
        : `${eventType}:${paymentId ?? orderId ?? crypto.randomUUID()}`;

      const serviceClient = createServiceClient();

      const { error: insertEventErr } = await serviceClient
        .from("webhook_events")
        .insert({
          provider: "razorpay",
          event_id: eventId,
          event_type: eventType,
          payload: parsed,
          status: "received",
        });

      if (insertEventErr) {
        if ((insertEventErr as { code?: string }).code === "23505") {
          const { data: existingEvent, error: readErr } = await serviceClient
            .from("webhook_events")
            .select("id, status")
            .eq("provider", "razorpay")
            .eq("event_id", eventId)
            .maybeSingle();

          if (readErr) {
            throw parsePgError(readErr);
          }

          if (existingEvent?.status === "processed") {
            log.info("webhook.razorpay_duplicate", {
              event_id: eventId,
              event_type: eventType,
            });
            return jsonSuccess(
              req,
              {
                received: true,
                duplicate: true,
                event_id: eventId,
              },
              { status: 200, requestId },
            );
          }

          if (existingEvent) {
            const { error: retryResetErr } = await serviceClient
              .from("webhook_events")
              .update({
                status: "received",
                error_message: null,
                payload: parsed,
              })
              .eq("id", existingEvent.id);

            if (retryResetErr) {
              throw parsePgError(retryResetErr);
            }
          }
        } else {
          throw parsePgError(insertEventErr);
        }
      }

      const markWebhookProcessed = async () => {
        const { error: updateErr } = await serviceClient
          .from("webhook_events")
          .update({
            status: "processed",
            processed_at: new Date().toISOString(),
            error_message: null,
          })
          .eq("provider", "razorpay")
          .eq("event_id", eventId);

        if (updateErr) {
          throw parsePgError(updateErr);
        }
      };

      const markWebhookFailed = async (message: string) => {
        await serviceClient
          .from("webhook_events")
          .update({
            status: "failed",
            error_message: message.slice(0, 500),
          })
          .eq("provider", "razorpay")
          .eq("event_id", eventId);
      };

      try {
        const isCaptureEvent = eventType === "payment.captured" ||
          eventType === "order.paid";
        const isFailureEvent = eventType === "payment.failed";

        if (!orderId || (!isCaptureEvent && !isFailureEvent)) {
          await markWebhookProcessed();
          return jsonSuccess(
            req,
            {
              received: true,
              duplicate: false,
              ignored: true,
              event_id: eventId,
              event_type: eventType,
            },
            { status: 200, requestId },
          );
        }

        const entityType = await resolveEntityTypeByOrderId(
          serviceClient,
          orderId,
        );
        if (!entityType) {
          await markWebhookProcessed();
          return jsonSuccess(
            req,
            {
              received: true,
              duplicate: false,
              ignored: true,
              event_id: eventId,
              event_type: eventType,
            },
            { status: 200, requestId },
          );
        }

        const sanitizedPayload = {
          event: eventType,
          event_id: eventId,
          order_id: orderId,
          payment_id: paymentId,
          amount_paise: amountPaise,
          status: paymentEntity?.status ?? orderEntity?.status ?? null,
        };

        let rpcResult: unknown = null;
        if (isCaptureEvent) {
          if (!paymentId || amountPaise === null) {
            throw new AppError(
              ERROR_CODES.VALIDATION_ERROR,
              "Razorpay capture webhook missing payment ID or amount.",
              400,
            );
          }

          const rpcName = entityType === "ride_payment"
            ? "settle_ride_payment_capture"
            : entityType === "commission_settlement"
            ? "settle_commission_payment_capture"
            : "settle_donation_capture";

          const { data, error: rpcErr } = await serviceClient.rpc(rpcName, {
            p_razorpay_order_id: orderId,
            p_razorpay_payment_id: paymentId,
            p_amount_paise: amountPaise,
            p_raw_payload: sanitizedPayload,
          });
          if (rpcErr) {
            throw parsePgError(rpcErr);
          }
          rpcResult = data;
        } else {
          const rpcName = entityType === "ride_payment"
            ? "settle_ride_payment_failure"
            : entityType === "commission_settlement"
            ? "settle_commission_payment_failure"
            : "settle_donation_failure";

          const { data, error: rpcErr } = await serviceClient.rpc(rpcName, {
            p_razorpay_order_id: orderId,
            p_razorpay_payment_id: paymentId,
            p_failure_reason: failureReason,
            p_raw_payload: sanitizedPayload,
          });
          if (rpcErr) {
            throw parsePgError(rpcErr);
          }
          rpcResult = data;
        }

        await markWebhookProcessed();

        log.info("webhook.razorpay_processed", {
          event_id: eventId,
          event_type: eventType,
          entity_type: entityType,
          outcome: isCaptureEvent ? "captured" : "failed",
        });

        return jsonSuccess(
          req,
          {
            received: true,
            duplicate: false,
            event_id: eventId,
            entity_type: entityType,
            outcome: isCaptureEvent ? "captured" : "failed",
            result: rpcResult,
          },
          { status: 200, requestId },
        );
      } catch (err) {
        const appErr = err instanceof AppError ? err : parsePgError(err);
        await markWebhookFailed(appErr.message);
        throw appErr;
      }
    },
  }),
);
