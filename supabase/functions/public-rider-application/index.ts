import { getOptionalEnv } from "../_shared/env.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { enforceRateLimit, extractClientIp } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import {
  parseJsonBody,
  publicRiderApplicationSchema,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      await verifyTurnstileToken(req);

      const serviceClient = createServiceClient();
      const clientIp = extractClientIp(req);
      const parsedIpLimit = Number(
        getOptionalEnv("PUBLIC_FORM_RATE_LIMIT_MAX", "5"),
      );
      const ipMaxRequests = Number.isFinite(parsedIpLimit) && parsedIpLimit > 0
        ? Math.floor(parsedIpLimit)
        : 5;

      await enforceRateLimit(serviceClient, {
        scope: "public-rider-application:ip",
        identifier: clientIp,
        maxRequests: ipMaxRequests,
        windowSeconds: 900,
      });

      const input = await parseJsonBody(req, publicRiderApplicationSchema);

      await enforceRateLimit(serviceClient, {
        scope: "public-rider-application:phone",
        identifier: input.phone,
        maxRequests: 3,
        windowSeconds: 3600,
      });

      const { data: existingPending, error: checkErr } = await serviceClient
        .from("rider_applications")
        .select("id")
        .eq("phone", input.phone)
        .eq("status", "pending")
        .limit(1);

      if (checkErr) {
        throw parsePgError(checkErr);
      }

      if (existingPending && existingPending.length > 0) {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          "A pending rider application already exists for this phone number.",
          409,
        );
      }

      const { data: inserted, error: insertErr } = await serviceClient
        .from("rider_applications")
        .insert({
          user_id: null,
          full_name: input.full_name,
          phone: input.phone,
          email: input.email ?? null,
          city_area: input.city_area,
          vehicle_number: input.vehicle_number,
          vehicle_type: input.vehicle_type,
          driving_license_number: input.driving_license_number,
          experience_years: input.experience_years ?? null,
          notes: input.notes ?? null,
          status: "pending",
          source: "public_web",
        })
        .select("id, status, created_at")
        .single();

      if (insertErr || !inserted) {
        throw parsePgError(insertErr ?? new Error("Failed to insert application."));
      }

      log.info("rider.public_application_submitted", {
        application_id: inserted.id,
      });

      return jsonSuccess(
        req,
        {
          application_id: inserted.id,
          status: inserted.status,
          created_at: inserted.created_at,
        },
        { status: 201, requestId },
      );
    },
  }),
);
