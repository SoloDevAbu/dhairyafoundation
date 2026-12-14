import type { SupabaseClient } from "@supabase/supabase-js";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError, parsePgError } from "./errors.ts";
import { type FcmDispatchResult, sendFcmToTokens } from "./fcm.ts";
import type { EdgeLogger } from "./logger.ts";
import { sendEmergencySms, type SmsDispatchResult } from "./sms.ts";

export interface SendUserNotificationParams {
  userId: string;
  type: string;
  title: string;
  body: string;
  smsBody?: string;
  data?: Record<string, unknown>;
  sendSms?: boolean;
  phoneOverride?: string | null;
  tokensOverride?: string[];
}

export interface SendUserNotificationResult {
  notificationId: string;
  fcmStatus: FcmDispatchResult["status"];
  fcmError: string | null;
  smsStatus: "not_applicable" | SmsDispatchResult["status"];
  smsError: string | null;
  smsProviderMessageId: string | null;
  deactivatedTokensCount: number;
}

export interface NotificationDispatchOptions {
  fetchFn?: typeof fetch;
}

export interface BloodRequestRecipient {
  user_id: string;
  full_name: string;
  phone: string | null;
  is_matching_donor: boolean;
  active_fcm_tokens: string[];
}

export interface BroadcastBloodAlertSummary {
  broadcasted: boolean;
  reason?: string;
  notified_users_count: number;
  fcm_sent_count: number;
  sms_sent_count: number;
  failed_count: number;
}

/**
 * Inserts a `public.notifications` record, dispatches FCM push + optional SMS,
 * deactivates any unregistered FCM tokens, and updates delivery statuses.
 */
export async function sendUserNotification(
  serviceClient: SupabaseClient,
  params: SendUserNotificationParams,
  options?: NotificationDispatchOptions,
): Promise<SendUserNotificationResult> {
  const sendSms = params.sendSms === true;

  const { data: inserted, error: insertErr } = await serviceClient
    .from("notifications")
    .insert({
      user_id: params.userId,
      type: params.type,
      title: params.title,
      body: params.body,
      data: params.data ?? {},
      fcm_status: "pending",
      sms_status: sendSms ? "pending" : "not_applicable",
    })
    .select("id")
    .single();

  if (insertErr || !inserted?.id) {
    throw parsePgError(
      insertErr ?? new Error("Failed to insert notification record."),
    );
  }

  const notificationId = inserted.id as string;

  let tokens = params.tokensOverride;
  if (tokens === undefined) {
    const { data: tokenRows, error: tokenErr } = await serviceClient
      .from("device_tokens")
      .select("fcm_token")
      .eq("user_id", params.userId)
      .eq("is_active", true);

    if (tokenErr) {
      throw parsePgError(tokenErr);
    }

    tokens = (tokenRows ?? [])
      .map((row) => row.fcm_token as string)
      .filter(Boolean);
  }

  let targetPhone = params.phoneOverride;
  if (sendSms && targetPhone === undefined) {
    const { data: profileRow, error: profileErr } = await serviceClient
      .from("profiles")
      .select("phone")
      .eq("id", params.userId)
      .maybeSingle();

    if (profileErr) {
      throw parsePgError(profileErr);
    }
    targetPhone = (profileRow?.phone as string | null | undefined) ?? null;
  }

  const fcmResult = await sendFcmToTokens(
    tokens,
    {
      title: params.title,
      body: params.body,
      data: params.data,
    },
    { fetchFn: options?.fetchFn },
  );

  let deactivatedTokensCount = 0;
  if (fcmResult.invalidTokens.length > 0) {
    const { data: deactivatedRows, error: deactivateErr } = await serviceClient
      .from("device_tokens")
      .update({ is_active: false })
      .in("fcm_token", fcmResult.invalidTokens)
      .eq("is_active", true)
      .select("id");

    if (!deactivateErr && Array.isArray(deactivatedRows)) {
      deactivatedTokensCount = deactivatedRows.length;
    }
  }

  let smsStatus: SendUserNotificationResult["smsStatus"] = "not_applicable";
  let smsError: string | null = null;
  let smsProviderMessageId: string | null = null;

  if (sendSms) {
    const smsResult = await sendEmergencySms(
      targetPhone ?? null,
      params.smsBody ?? params.body,
      { fetchFn: options?.fetchFn },
    );
    smsStatus = smsResult.status;
    smsError = smsResult.error;
    smsProviderMessageId = smsResult.providerMessageId;
  }

  const { error: updateErr } = await serviceClient
    .from("notifications")
    .update({
      fcm_status: fcmResult.status,
      fcm_error: fcmResult.error,
      sms_status: smsStatus,
      sms_error: smsError,
      sms_provider_message_id: smsProviderMessageId,
    })
    .eq("id", notificationId);

  if (updateErr) {
    throw parsePgError(updateErr);
  }

  return {
    notificationId,
    fcmStatus: fcmResult.status,
    fcmError: fcmResult.error,
    smsStatus,
    smsError,
    smsProviderMessageId,
    deactivatedTokensCount,
  };
}

/**
 * Best-effort wrapper around `sendUserNotification`.
 * Never throws so FCM/SMS failures never roll back or fail committed core transactions.
 */
export async function safeSendUserNotification(
  serviceClient: SupabaseClient,
  params: SendUserNotificationParams,
  log?: EdgeLogger,
  options?: NotificationDispatchOptions,
): Promise<SendUserNotificationResult | null> {
  try {
    return await sendUserNotification(serviceClient, params, options);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (log) {
      log.warn("notification.dispatch_failed", {
        user_id: params.userId,
        notification_type: params.type,
        error: message,
      });
    } else {
      console.warn("notification.dispatch_failed", {
        user_id: params.userId,
        notification_type: params.type,
        error: message,
      });
    }
    return null;
  }
}

/**
 * Sanitizes user-supplied strings embedded into outbound emergency SMS and FCM
 * payloads by stripping control characters and redacting URLs/domains.
 */
export function sanitizeBroadcastText(raw: string): string {
  return raw
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(
      /(https?:\/\/\S+|www\.\S+|\b[a-z0-9-]{2,}\.(?:com|in|org|net|io|co|xyz|info|biz|link|ly|me|app)\b\S*)/gi,
      "[redacted-link]",
    )
    .replace(/\s+/g, " ")
    .trim();
}

interface ClaimBroadcastRpcResult {
  claimed: boolean;
  reason?: string | null;
  previous_broadcast_sent_at?: string | null;
  blood_request: {
    id: string;
    blood_group: string;
    units_required: number;
    urgency: string;
    patient_name: string;
    hospital_name: string;
    requester_phone: string;
    broadcast_sent_at: string | null;
    notified_users_count: number;
  };
}

/**
 * Atomically claims `broadcast_sent_at` via `claim_blood_request_broadcast`,
 * resolves eligible blood alert recipients, and dispatches dual-channel
 * FCM push + emergency SMS notifications.
 */
export async function broadcastEmergencyBloodAlert(
  serviceClient: SupabaseClient,
  requestId: string,
  options?: {
    forceRebroadcast?: boolean;
    includeGeneralAppUsers?: boolean;
    log?: EdgeLogger;
    fetchFn?: typeof fetch;
  },
): Promise<BroadcastBloodAlertSummary> {
  const { data: claimData, error: claimErr } = await serviceClient.rpc(
    "claim_blood_request_broadcast",
    {
      p_request_id: requestId,
      p_force_rebroadcast: options?.forceRebroadcast ?? false,
    },
  );

  if (claimErr) {
    throw parsePgError(claimErr);
  }

  const claim = claimData as ClaimBroadcastRpcResult | null;
  if (!claim || !claim.blood_request) {
    throw new AppError(
      ERROR_CODES.NOT_FOUND,
      "Blood request not found.",
      404,
    );
  }

  const reqRow = claim.blood_request;

  if (!claim.claimed) {
    return {
      broadcasted: false,
      reason: claim.reason ?? "already_broadcasted",
      notified_users_count: Number(reqRow.notified_users_count ?? 0),
      fcm_sent_count: 0,
      sms_sent_count: 0,
      failed_count: 0,
    };
  }

  let recipients: BloodRequestRecipient[] = [];
  try {
    const { data: resolved, error: resolveErr } = await serviceClient.rpc(
      "resolve_blood_request_alert_recipients",
      {
        p_request_id: requestId,
        p_include_general_app_users: options?.includeGeneralAppUsers ?? true,
      },
    );

    if (resolveErr) {
      throw parsePgError(resolveErr);
    }

    recipients = Array.isArray(resolved)
      ? (resolved as BloodRequestRecipient[])
      : [];
  } catch (err) {
    await serviceClient
      .from("blood_requests")
      .update({ broadcast_sent_at: claim.previous_broadcast_sent_at ?? null })
      .eq("id", requestId);
    throw err;
  }

  const safeHospitalName = sanitizeBroadcastText(reqRow.hospital_name);
  const safePatientName = sanitizeBroadcastText(reqRow.patient_name);

  const smsBody =
    `EMERGENCY BLOOD NEEDED (${reqRow.blood_group}, ${reqRow.units_required} unit(s)) at ${safeHospitalName}. Contact: ${reqRow.requester_phone}. - Dhairya Foundation`;
  const title = `Emergency Blood Needed: ${reqRow.blood_group}`;
  const body =
    `${reqRow.units_required} unit(s) of ${reqRow.blood_group} needed for ${safePatientName} at ${safeHospitalName}. Contact: ${reqRow.requester_phone}.`;

  let fcmSentCount = 0;
  let smsSentCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    const result = await safeSendUserNotification(
      serviceClient,
      {
        userId: recipient.user_id,
        type: "blood_request_emergency",
        title,
        body,
        smsBody,
        data: {
          type: "blood_request_emergency",
          blood_request_id: reqRow.id,
          blood_group: reqRow.blood_group,
          urgency: reqRow.urgency,
          is_matching_donor: String(recipient.is_matching_donor),
        },
        sendSms: true,
        phoneOverride: recipient.phone ?? null,
        tokensOverride: Array.isArray(recipient.active_fcm_tokens)
          ? recipient.active_fcm_tokens
          : [],
      },
      options?.log,
      { fetchFn: options?.fetchFn },
    );

    if (!result) {
      failedCount += 1;
      continue;
    }

    if (result.fcmStatus === "sent" || result.fcmStatus === "partial") {
      fcmSentCount += 1;
    }
    if (result.smsStatus === "sent") {
      smsSentCount += 1;
    }
    if (result.fcmStatus === "failed" || result.smsStatus === "failed") {
      failedCount += 1;
    }
  }

  const { error: stampErr } = await serviceClient
    .from("blood_requests")
    .update({
      notified_users_count: recipients.length,
    })
    .eq("id", requestId);

  if (stampErr) {
    throw parsePgError(stampErr);
  }

  return {
    broadcasted: true,
    notified_users_count: recipients.length,
    fcm_sent_count: fcmSentCount,
    sms_sent_count: smsSentCount,
    failed_count: failedCount,
  };
}
