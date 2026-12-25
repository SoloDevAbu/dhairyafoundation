import type { SupabaseClient } from "@supabase/supabase-js";
import { parsePgError } from "./errors.ts";
import { sendFcmToTokens } from "./fcm.ts";
import type { EdgeLogger } from "./logger.ts";

const RETRY_BACKOFF_SECONDS = [30, 120, 300, 900, 1800] as const;
const MAX_NOTIFICATION_RETRIES = 5;

export interface ClaimedNotificationIntent {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  request_id: string | null;
  recipient_id: string | null;
  booking_id: string | null;
  schedule_revision: number;
  reminder_offset_minutes: number;
  retry_count: number;
  is_still_valid: boolean;
  invalid_reason: string | null;
  active_fcm_tokens: string[];
}

export interface DeliverNotificationBatchOptions {
  batchSize?: number;
  requestId?: string | null;
  notificationIds?: string[] | null;
  fetchFn?: typeof fetch;
  nowMs?: number;
}

export interface DeliverNotificationBatchSummary {
  processed: number;
  delivered: number;
  partial: number;
  skipped: number;
  superseded: number;
  retry_scheduled: number;
  failed: number;
  deactivated_tokens_count: number;
}

async function hashTokenFingerprint(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest).slice(0, 6))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Claims due V2 notification intents in a bounded batch, rechecks validity,
 * dispatches FCM push notifications, retires invalid device tokens, and
 * persists per-device outcomes and exponential retry schedules.
 */
export async function deliverBookingNotificationBatch(
  serviceClient: SupabaseClient,
  options?: DeliverNotificationBatchOptions,
  log?: EdgeLogger,
): Promise<DeliverNotificationBatchSummary> {
  const batchSize = options?.batchSize ?? 50;
  const nowMs = options?.nowMs ?? Date.now();

  const { data: claimedData, error: claimErr } = await serviceClient.rpc(
    "claim_due_notification_intents",
    {
      p_batch_size: batchSize,
      p_request_id: options?.requestId ?? null,
      p_notification_ids: options?.notificationIds ?? null,
    },
  );

  if (claimErr) {
    throw parsePgError(claimErr);
  }

  const intents = Array.isArray(claimedData)
    ? (claimedData as ClaimedNotificationIntent[])
    : [];

  const summary: DeliverNotificationBatchSummary = {
    processed: intents.length,
    delivered: 0,
    partial: 0,
    skipped: 0,
    superseded: 0,
    retry_scheduled: 0,
    failed: 0,
    deactivated_tokens_count: 0,
  };

  for (const intent of intents) {
    if (!intent.is_still_valid) {
      const { error: finErr } = await serviceClient.rpc(
        "finalize_notification_intent_delivery",
        {
          p_notification_id: intent.id,
          p_delivery_state: "superseded",
          p_fcm_status: "skipped",
          p_fcm_error: intent.invalid_reason ?? "obsolete_intent",
          p_invalid_tokens: [],
          p_device_results: [],
          p_retry_count: intent.retry_count,
          p_next_retry_at: null,
        },
      );
      if (finErr) {
        throw parsePgError(finErr);
      }
      summary.superseded += 1;
      continue;
    }

    const tokens = Array.from(
      new Set(
        (Array.isArray(intent.active_fcm_tokens)
          ? intent.active_fcm_tokens
          : [])
          .map((t) => t.trim())
          .filter((t) => t.length > 0),
      ),
    );

    if (tokens.length === 0) {
      const { error: finErr } = await serviceClient.rpc(
        "finalize_notification_intent_delivery",
        {
          p_notification_id: intent.id,
          p_delivery_state: "skipped",
          p_fcm_status: "skipped",
          p_fcm_error: null,
          p_invalid_tokens: [],
          p_device_results: [],
          p_retry_count: intent.retry_count,
          p_next_retry_at: null,
        },
      );
      if (finErr) {
        throw parsePgError(finErr);
      }
      summary.skipped += 1;
      continue;
    }

    const fcmResult = await sendFcmToTokens(
      tokens,
      {
        title: intent.title,
        body: intent.body,
        data: intent.data ?? {},
      },
      { fetchFn: options?.fetchFn },
    );

    const invalidSet = new Set(fcmResult.invalidTokens);
    const deviceResults = await Promise.all(
      tokens.map(async (tok) => {
        const tokenHash = await hashTokenFingerprint(tok);
        let outcome: string;
        if (fcmResult.status === "sent") {
          outcome = "sent";
        } else if (invalidSet.has(tok)) {
          outcome = "invalid_retired";
        } else if (fcmResult.status === "partial") {
          outcome = "sent_or_transient";
        } else {
          outcome = "failed";
        }
        return {
          token_fingerprint: tokenHash,
          outcome,
        };
      }),
    );

    let deliveryState:
      | "delivered"
      | "partial"
      | "retry_scheduled"
      | "failed"
      | "skipped";
    let nextRetryCount = intent.retry_count;
    let nextRetryAt: string | null = null;

    if (fcmResult.status === "sent") {
      deliveryState = "delivered";
      summary.delivered += 1;
    } else if (fcmResult.status === "partial") {
      deliveryState = "partial";
      summary.partial += 1;
    } else if (fcmResult.status === "skipped") {
      deliveryState = "skipped";
      summary.skipped += 1;
    } else {
      const allInvalid = fcmResult.invalidTokens.length >= tokens.length;
      const candidateRetryCount = intent.retry_count + 1;
      nextRetryCount = candidateRetryCount;

      if (!allInvalid && candidateRetryCount < MAX_NOTIFICATION_RETRIES) {
        const backoffSec =
          RETRY_BACKOFF_SECONDS[
            Math.min(intent.retry_count, RETRY_BACKOFF_SECONDS.length - 1)
          ] ?? 300;
        deliveryState = "retry_scheduled";
        nextRetryAt = new Date(nowMs + backoffSec * 1000).toISOString();
        summary.retry_scheduled += 1;
      } else {
        deliveryState = "failed";
        nextRetryAt = null;
        summary.failed += 1;
      }
    }

    const { data: finData, error: finErr } = await serviceClient.rpc(
      "finalize_notification_intent_delivery",
      {
        p_notification_id: intent.id,
        p_delivery_state: deliveryState,
        p_fcm_status: fcmResult.status,
        p_fcm_error: fcmResult.error,
        p_invalid_tokens: fcmResult.invalidTokens,
        p_device_results: deviceResults,
        p_retry_count: nextRetryCount,
        p_next_retry_at: nextRetryAt,
      },
    );

    if (finErr) {
      throw parsePgError(finErr);
    }

    const deactivatedCount = Number(
      (finData as { deactivated_tokens_count?: number } | null)
        ?.deactivated_tokens_count ?? 0,
    );
    summary.deactivated_tokens_count += deactivatedCount;

    if (log && (deliveryState === "failed" || deliveryState === "retry_scheduled")) {
      log.warn("v2_notification.delivery_incomplete", {
        notification_id: intent.id,
        request_id: intent.request_id,
        recipient_id: intent.recipient_id,
        delivery_state: deliveryState,
        retry_count: nextRetryCount,
        fcm_error: fcmResult.error,
      });
    }
  }

  return summary;
}

/**
 * Best-effort wrapper around `deliverBookingNotificationBatch` so post-commit
 * push delivery failures never fail a committed ambulance request.
 */
export async function safeDeliverBookingNotificationBatch(
  serviceClient: SupabaseClient,
  options?: DeliverNotificationBatchOptions,
  log?: EdgeLogger,
): Promise<DeliverNotificationBatchSummary | null> {
  try {
    return await deliverBookingNotificationBatch(serviceClient, options, log);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (log) {
      log.warn("v2_notification.batch_failed", {
        request_id: options?.requestId ?? null,
        error: message,
      });
    } else {
      console.warn("v2_notification.batch_failed", {
        request_id: options?.requestId ?? null,
        error: message,
      });
    }
    return null;
  }
}
