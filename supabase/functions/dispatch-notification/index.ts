import { getRequiredEnv } from "../_shared/env.ts";
import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { sendUserNotification } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import { createServiceClient } from "../_shared/supabase.ts";
import {
  dispatchNotificationSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

function constantTimeEqualStrings(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bytesA = enc.encode(a);
  const bytesB = enc.encode(b);
  let diff = bytesA.length ^ bytesB.length;
  const maxLen = Math.max(bytesA.length, bytesB.length);
  for (let i = 0; i < maxLen; i++) {
    const byteA = i < bytesA.length ? bytesA[i]! : 0;
    const byteB = i < bytesB.length ? bytesB[i]! : 0;
    diff |= byteA ^ byteB;
  }
  return diff === 0;
}

/**
 * Verifies that the Bearer token is a genuine `service_role` credential for this
 * Supabase project: first via constant-time match against `SUPABASE_SERVICE_ROLE_KEY`,
 * and (if hosted runtime injects a different key format such as `sb_secret_*` vs JWT)
 * via executing the `service_role`-only `public.backend_health_check()` RPC.
 */
async function verifyServiceRoleBearer(bearerToken: string): Promise<boolean> {
  const serviceRoleKey = getRequiredEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (constantTimeEqualStrings(bearerToken, serviceRoleKey)) {
    return true;
  }

  const supabaseUrl = getRequiredEnv("SUPABASE_URL");
  const anonKey = getRequiredEnv("SUPABASE_ANON_KEY");
  const apiKeyHeader = bearerToken.startsWith("sb_") ? bearerToken : anonKey;

  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/backend_health_check`, {
      method: "POST",
      headers: {
        apikey: apiKeyHeader,
        Authorization: `Bearer ${bearerToken}`,
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    await res.body?.cancel();
    return res.status === 200;
  } catch {
    return false;
  }
}

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const authHeader = req.headers.get("Authorization")?.trim();
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        throw new AppError(
          ERROR_CODES.AUTH_REQUIRED,
          "Missing or invalid Authorization header.",
          401,
        );
      }

      const bearerToken = authHeader.slice("Bearer ".length).trim();
      if (!bearerToken) {
        throw new AppError(
          ERROR_CODES.AUTH_REQUIRED,
          "Missing authentication token.",
          401,
        );
      }

      const isAuthorized = await verifyServiceRoleBearer(bearerToken);
      if (!isAuthorized) {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          "Internal service_role authorization is required.",
          403,
        );
      }

      const input = await parseJsonBody(req, dispatchNotificationSchema);
      const serviceClient = createServiceClient();

      const result = await sendUserNotification(serviceClient, {
        userId: input.user_id,
        type: input.type,
        title: input.title,
        body: input.body,
        data: input.data,
        sendSms: input.send_sms,
      });

      log.info("notification.dispatched", {
        notification_id: result.notificationId,
        user_id: input.user_id,
        type: input.type,
        fcm_status: result.fcmStatus,
        sms_status: result.smsStatus,
        deactivated_tokens_count: result.deactivatedTokensCount,
      });

      return jsonSuccess(
        req,
        {
          notification_id: result.notificationId,
          fcm_status: result.fcmStatus,
          fcm_error: result.fcmError,
          sms_status: result.smsStatus,
          sms_error: result.smsError,
          deactivated_tokens_count: result.deactivatedTokensCount,
        },
        { status: 200, requestId },
      );
    },
  }),
);
