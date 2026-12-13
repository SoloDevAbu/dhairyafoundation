import { getOptionalEnv } from "../_shared/env.ts";
import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import {
  requireIdempotencyKey,
  withIdempotency,
} from "../_shared/idempotency.ts";
import { enforceRateLimit, extractClientIp } from "../_shared/rate-limit.ts";
import {
  createRazorpayOrder,
  getRazorpayPublicKeyId,
} from "../_shared/razorpay.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  createUserClient,
} from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import {
  createDonationOrderSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

async function resolveOptionalActorId(req: Request): Promise<string | null> {
  const authHeader = req.headers.get("Authorization")?.trim();
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const anonKey = getOptionalEnv("SUPABASE_ANON_KEY", "");
  if (!token || (anonKey && token === anonKey)) {
    return null;
  }

  const userClient = createUserClient(req);
  const { data, error } = await userClient.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  return data.user.id;
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await verifyTurnstileToken(req);

      const serviceClient = createServiceClient();
      const clientIp = extractClientIp(req);
      const parsedIpLimit = Number(
        getOptionalEnv("PUBLIC_FORM_RATE_LIMIT_MAX", "10"),
      );
      const ipMaxRequests = Number.isFinite(parsedIpLimit) && parsedIpLimit > 0
        ? Math.floor(parsedIpLimit)
        : 10;

      await enforceRateLimit(serviceClient, {
        scope: "create-donation-order:ip",
        identifier: clientIp,
        maxRequests: ipMaxRequests,
        windowSeconds: 900,
      });

      const idempotencyKey = requireIdempotencyKey(req);
      const input = await parseJsonBody(req, createDonationOrderSchema);
      const actorId = await resolveOptionalActorId(req);

      const result = await withIdempotency(serviceClient, {
        actorId,
        scope: "create_donation_order",
        key: idempotencyKey,
        payload: input,
        execute: async () => {
          const order = await createRazorpayOrder({
            amountPaise: input.amount_paise,
            currency: "INR",
            receipt: `don_${crypto.randomUUID().replace(/-/g, "").slice(0, 24)}`,
            notes: {
              entity_type: "donation",
              requires_80g: String(input.requires_80g),
            },
          });

          const { data: inserted, error: insertErr } = await serviceClient
            .from("donations")
            .insert({
              user_id: actorId,
              razorpay_order_id: order.id,
              amount_paise: input.amount_paise,
              currency: "INR",
              status: "created",
              requires_80g: input.requires_80g,
              donor_name: input.donor_name,
              donor_email: input.donor_email,
              donor_phone: input.donor_phone,
              donor_pan: input.donor_pan,
              donor_address: input.donor_address,
              notes: input.notes,
            })
            .select("id")
            .single();

          if (insertErr || !inserted) {
            throw parsePgError(
              insertErr ?? new Error("Failed to insert donation record."),
            );
          }

          return {
            status: 201,
            data: {
              donation_id: inserted.id,
              razorpay_order_id: order.id,
              razorpay_key_id: getRazorpayPublicKeyId(),
              amount_paise: input.amount_paise,
              currency: "INR",
              requires_80g: input.requires_80g,
            },
          };
        },
      });

      log.info("donation.order_ready", {
        donation_id: result.data.donation_id,
        requires_80g: input.requires_80g,
        replayed: result.replayed,
      });

      return jsonSuccess(req, result.data, { status: result.status, requestId });
    },
  }),
);
