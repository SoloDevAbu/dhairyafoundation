import { getOptionalEnv } from "../_shared/env.ts";
import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { enforceRateLimit, extractClientIp } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import {
  parseJsonBody,
  publicContactEnquirySchema,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await verifyTurnstileToken(req);

      const serviceClient = createServiceClient();
      const clientIp = extractClientIp(req);
      const parsedIpLimit = Number(
        getOptionalEnv(
          "PUBLIC_CONTACT_ENQUIRY_IP_RATE_LIMIT_MAX",
          getOptionalEnv("PUBLIC_FORM_RATE_LIMIT_MAX", "5"),
        ),
      );
      const ipMaxRequests = Number.isFinite(parsedIpLimit) && parsedIpLimit > 0
        ? Math.floor(parsedIpLimit)
        : 5;

      await enforceRateLimit(serviceClient, {
        scope: "public-contact-enquiry:ip",
        identifier: clientIp,
        maxRequests: ipMaxRequests,
        windowSeconds: 900,
      });

      const input = await parseJsonBody(req, publicContactEnquirySchema);

      const { data: inserted, error: insertErr } = await serviceClient
        .from("contact_enquiries")
        .insert({
          full_name: input.full_name,
          phone: input.phone ?? null,
          email: input.email ?? null,
          subject: input.subject,
          message: input.message,
          status: "open",
        })
        .select("id, status, created_at")
        .single();

      if (insertErr || !inserted) {
        throw parsePgError(
          insertErr ?? new Error("Failed to submit contact enquiry."),
        );
      }

      log.info("contact_enquiry.submitted", {
        enquiry_id: inserted.id,
      });

      return jsonSuccess(
        req,
        {
          enquiry_id: inserted.id,
          status: inserted.status,
          created_at: inserted.created_at,
        },
        { status: 201, requestId },
      );
    },
  }),
);
