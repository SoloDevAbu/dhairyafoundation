import { ERROR_CODES } from "../_shared/error-codes.ts";
import { AppError, parsePgError } from "../_shared/errors.ts";
import { createEdgeHandler } from "../_shared/handler.ts";
import { broadcastEmergencyBloodAlert } from "../_shared/notifications.ts";
import { jsonSuccess } from "../_shared/response.ts";
import {
  createServiceClient,
  requireAuthenticatedUser,
} from "../_shared/supabase.ts";
import {
  adminBroadcastBloodRequestSchema,
  parseJsonBody,
} from "../_shared/validation.ts";

Deno.serve(
  createEdgeHandler({
    methods: ["POST"],
    handler: async ({ req, requestId, log }) => {
      const { user } = await requireAuthenticatedUser(req);
      const serviceClient = createServiceClient();

      const { data: profile, error: profileErr } = await serviceClient
        .from("profiles")
        .select("role, account_status")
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
      if (profile.role !== "admin") {
        throw new AppError(
          ERROR_CODES.FORBIDDEN,
          "Admin access is required.",
          403,
        );
      }

      const input = await parseJsonBody(req, adminBroadcastBloodRequestSchema);

      const { data: reqRow, error: reqErr } = await serviceClient
        .from("blood_requests")
        .select("id, status, broadcast_sent_at, notified_users_count")
        .eq("id", input.request_id)
        .maybeSingle();

      if (reqErr) {
        throw parsePgError(reqErr);
      }
      if (!reqRow) {
        throw new AppError(
          ERROR_CODES.NOT_FOUND,
          "Blood request not found.",
          404,
        );
      }

      if (reqRow.status !== "open" && reqRow.status !== "in_progress") {
        throw new AppError(
          ERROR_CODES.INVALID_STATE_TRANSITION,
          `Cannot broadcast blood request in ${reqRow.status} status.`,
          409,
        );
      }

      if (reqRow.broadcast_sent_at !== null && !input.force_rebroadcast) {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          "Broadcast already sent for this request. Set force_rebroadcast=true with a reason to resend.",
          409,
        );
      }

      const summary = await broadcastEmergencyBloodAlert(
        serviceClient,
        input.request_id,
        {
          forceRebroadcast: input.force_rebroadcast,
          includeGeneralAppUsers: input.include_general_app_users,
          log,
        },
      );

      if (!summary.broadcasted && summary.reason === "already_broadcasted") {
        throw new AppError(
          ERROR_CODES.CONFLICT,
          "Broadcast already sent for this request. Set force_rebroadcast=true with a reason to resend.",
          409,
        );
      }

      const { error: auditErr } = await serviceClient.rpc("write_audit_log", {
        p_actor_id: user.id,
        p_actor_role: "admin",
        p_action: "blood_request.broadcast_triggered",
        p_entity_type: "blood_request",
        p_entity_id: input.request_id,
        p_before_state: {
          broadcast_sent_at: reqRow.broadcast_sent_at,
          notified_users_count: reqRow.notified_users_count,
        },
        p_after_state: summary,
        p_reason: input.reason ?? null,
        p_request_id: requestId,
      });

      if (auditErr) {
        log.warn("blood_request.audit_log_failed", {
          blood_request_id: input.request_id,
          error: auditErr.message,
        });
      }

      log.info("blood_request.admin_broadcast_completed", {
        admin_user_id: user.id,
        blood_request_id: input.request_id,
        force_rebroadcast: input.force_rebroadcast,
        notified_users_count: summary.notified_users_count,
      });

      return jsonSuccess(
        req,
        {
          request_id: input.request_id,
          ...summary,
        },
        { status: 200, requestId },
      );
    },
  }),
);
