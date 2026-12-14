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
import { jsonSuccess, zodErrorToAppError } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import { createCommissionSettlementOrderSchema } from "../_shared/validation.ts";

async function parseOptionalEmptyJsonBody(req: Request): Promise<Record<string, never>> {
  const rawText = await req.text();
  if (!rawText || rawText.trim().length === 0) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    throw new AppError(
      ERROR_CODES.INVALID_JSON,
      "Request body contains malformed JSON.",
      400,
      undefined,
      err,
    );
  }

  const result = createCommissionSettlementOrderSchema.safeParse(parsed);
  if (!result.success) {
    throw zodErrorToAppError(result.error);
  }

  return result.data;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();
      await enforceAuthMutationRateLimit(
        serviceClient,
        "create_commission_settlement_order:user",
        user.id,
      );
      const idempotencyKey = requireIdempotencyKey(req);
      const payload = await parseOptionalEmptyJsonBody(req);

      const result = await withIdempotency(serviceClient, {
        actorId: user.id,
        scope: "create_commission_settlement_order",
        key: idempotencyKey,
        payload,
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

          const { data: rider, error: riderErr } = await serviceClient
            .from("riders")
            .select(
              "id, approval_status, commission_due_paise, unpaid_cash_rides_count",
            )
            .eq("user_id", user.id)
            .maybeSingle();

          if (riderErr) {
            throw parsePgError(riderErr);
          }

          if (!rider) {
            throw new AppError(
              ERROR_CODES.NOT_FOUND,
              "Rider profile not found.",
              404,
            );
          }

          if (rider.approval_status !== "approved") {
            throw new AppError(
              ERROR_CODES.RIDER_NOT_APPROVED,
              "Only approved riders can create commission settlement orders.",
              403,
            );
          }

          const duePaise = Number(rider.commission_due_paise);
          if (!Number.isFinite(duePaise) || duePaise <= 0) {
            throw new AppError(
              ERROR_CODES.CONFLICT,
              "No pending commission dues to settle.",
              409,
            );
          }

          const { data: existingOpen, error: openErr } = await serviceClient
            .from("rider_commission_settlements")
            .select(
              "id, razorpay_order_id, amount_paise, rides_covered_count, currency, status",
            )
            .eq("rider_id", rider.id)
            .eq("settlement_method", "razorpay_online")
            .in("status", ["created", "authorized"])
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (openErr) {
            throw parsePgError(openErr);
          }

          if (existingOpen) {
            if (
              Number(existingOpen.amount_paise) === duePaise &&
              existingOpen.razorpay_order_id
            ) {
              return {
                status: 200,
                data: {
                  settlement_id: existingOpen.id,
                  rider_id: rider.id,
                  razorpay_order_id: existingOpen.razorpay_order_id,
                  razorpay_key_id: getRazorpayPublicKeyId(),
                  amount_paise: Number(existingOpen.amount_paise),
                  rides_covered_count: existingOpen.rides_covered_count,
                  currency: existingOpen.currency,
                },
              };
            }

            if (existingOpen.status === "authorized") {
              throw new AppError(
                ERROR_CODES.CONFLICT,
                "An authorized commission settlement order is already pending capture.",
                409,
              );
            }

            const { error: supersedeErr } = await serviceClient
              .from("rider_commission_settlements")
              .update({
                status: "failed",
                failure_reason: "superseded_by_updated_dues",
              })
              .eq("id", existingOpen.id);

            if (supersedeErr) {
              throw parsePgError(supersedeErr);
            }
          }

          const order = await createRazorpayOrder({
            amountPaise: duePaise,
            currency: "INR",
            receipt: `comm_${rider.id.replace(/-/g, "").slice(0, 24)}`,
            notes: {
              entity_type: "commission_settlement",
              rider_id: rider.id,
            },
          });

          const { data: inserted, error: insertErr } = await serviceClient
            .from("rider_commission_settlements")
            .insert({
              rider_id: rider.id,
              settlement_method: "razorpay_online",
              razorpay_order_id: order.id,
              amount_paise: duePaise,
              rides_covered_count: rider.unpaid_cash_rides_count,
              currency: "INR",
              status: "created",
            })
            .select("id")
            .single();

          if (insertErr || !inserted) {
            throw parsePgError(
              insertErr ??
                new Error("Failed to insert commission settlement record."),
            );
          }

          return {
            status: 201,
            data: {
              settlement_id: inserted.id,
              rider_id: rider.id,
              razorpay_order_id: order.id,
              razorpay_key_id: getRazorpayPublicKeyId(),
              amount_paise: duePaise,
              rides_covered_count: rider.unpaid_cash_rides_count,
              currency: "INR",
            },
          };
        },
      });

      log.info("payment.commission_settlement_order_ready", {
        user_id: user.id,
        replayed: result.replayed,
      });

      return jsonSuccess(req, result.data, { status: result.status, requestId });
    },
  }),
);
