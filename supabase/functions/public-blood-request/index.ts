import { getOptionalEnv } from "../_shared/env.ts";
import { parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import {
  type BroadcastBloodAlertSummary,
  broadcastEmergencyBloodAlert,
} from "../_shared/notifications.ts";
import { enforceRateLimit, extractClientIp } from "../_shared/rate-limit.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase.ts";
import { verifyTurnstileToken } from "../_shared/turnstile.ts";
import {
  parseJsonBody,
  publicBloodRequestSchema,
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

/** Only an active (not suspended or deactivated) account may skip Turnstile. */
async function isActiveAccount(
  serviceClient: ReturnType<typeof createServiceClient>,
  userId: string,
): Promise<boolean> {
  const { data, error } = await serviceClient
    .from("profiles")
    .select("account_status")
    .eq("id", userId)
    .maybeSingle();
  return !error && data?.account_status === "active";
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      // Signed-in callers (the mobile app, or a signed-in website visitor)
      // are identified by their JWT and rate-limited per account, so the
      // Turnstile check is only required for anonymous callers (ADR-014).
      const serviceClient = createServiceClient();
      const actorId = await resolveOptionalActorId(req);
      const trustedActor = actorId !== null &&
        await isActiveAccount(serviceClient, actorId);
      if (!trustedActor) {
        await verifyTurnstileToken(req);
      }

      const clientIp = extractClientIp(req);
      const parsedIpLimit = Number(
        getOptionalEnv(
          "PUBLIC_BLOOD_REQUEST_IP_RATE_LIMIT_MAX",
          getOptionalEnv("PUBLIC_FORM_RATE_LIMIT_MAX", "5"),
        ),
      );
      const ipMaxRequests = Number.isFinite(parsedIpLimit) && parsedIpLimit > 0
        ? Math.floor(parsedIpLimit)
        : 5;

      await enforceRateLimit(serviceClient, {
        scope: "public-blood-request:ip",
        identifier: clientIp,
        maxRequests: ipMaxRequests,
        windowSeconds: 900,
      });

      if (trustedActor && actorId) {
        await enforceRateLimit(serviceClient, {
          scope: "public-blood-request:user",
          identifier: actorId,
          maxRequests: 5,
          windowSeconds: 3600,
        });
      }

      const input = await parseJsonBody(req, publicBloodRequestSchema);

      await enforceRateLimit(serviceClient, {
        scope: "public-blood-request:phone",
        identifier: input.requester_phone,
        maxRequests: 3,
        windowSeconds: 3600,
      });

      const { data: inserted, error: insertErr } = await serviceClient
        .from("blood_requests")
        .insert({
          user_id: actorId,
          requester_name: input.requester_name,
          requester_phone: input.requester_phone,
          patient_name: input.patient_name,
          blood_group: input.blood_group,
          units_required: input.units_required,
          urgency: input.urgency,
          hospital_name: input.hospital_name,
          hospital_address: input.hospital_address,
          needed_by: input.needed_by ?? null,
          status: "open",
        })
        .select("id, status, urgency, needed_by")
        .single();

      if (insertErr || !inserted) {
        throw parsePgError(
          insertErr ?? new Error("Failed to submit blood request."),
        );
      }

      const isWithin24Hours =
        inserted.needed_by !== null &&
        new Date(inserted.needed_by as string).getTime() <=
          Date.now() + 24 * 60 * 60 * 1000;
      const isEmergency =
        inserted.urgency === "urgent" ||
        inserted.urgency === "critical" ||
        isWithin24Hours;

      const { data: settingsRow, error: settingsErr } = await serviceClient
        .from("service_settings")
        .select("auto_broadcast_blood_requests")
        .eq("id", 1)
        .maybeSingle();

      if (settingsErr) {
        log.warn("blood_request.settings_lookup_failed", {
          blood_request_id: inserted.id,
          error: settingsErr.message,
        });
      }

      const autoBroadcastEnabled =
        settingsRow?.auto_broadcast_blood_requests === true;

      let emergencyBroadcast: BroadcastBloodAlertSummary;
      if (isEmergency && autoBroadcastEnabled) {
        try {
          emergencyBroadcast = await broadcastEmergencyBloodAlert(
            serviceClient,
            inserted.id as string,
            { log },
          );
        } catch (err) {
          log.warn("blood_request.auto_broadcast_failed", {
            blood_request_id: inserted.id,
            error: err instanceof Error ? err.message : String(err),
          });
          emergencyBroadcast = {
            broadcasted: false,
            reason: "broadcast_error",
            notified_users_count: 0,
            fcm_sent_count: 0,
            sms_sent_count: 0,
            failed_count: 0,
          };
        }
      } else {
        emergencyBroadcast = {
          broadcasted: false,
          reason: !isEmergency
            ? "non_emergency_request"
            : "auto_broadcast_disabled",
          notified_users_count: 0,
          fcm_sent_count: 0,
          sms_sent_count: 0,
          failed_count: 0,
        };
      }

      log.info("blood_request.created", {
        blood_request_id: inserted.id,
        urgency: inserted.urgency,
        is_emergency: isEmergency,
        broadcasted: emergencyBroadcast.broadcasted,
        notified_users_count: emergencyBroadcast.notified_users_count,
      });

      return jsonSuccess(
        req,
        {
          blood_request_id: inserted.id,
          status: inserted.status,
          urgency: inserted.urgency,
          emergency_broadcast: emergencyBroadcast,
        },
        { status: 201, requestId },
      );
    },
  }),
);
