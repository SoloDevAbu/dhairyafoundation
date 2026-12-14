import {
  getOptionalEnv,
  getRequiredEnv,
  isSmsMockModeEnabled,
} from "./env.ts";

export interface SmsDispatchResult {
  status: "sent" | "failed" | "skipped";
  providerMessageId: string | null;
  error: string | null;
}

export interface SmsClientOptions {
  fetchFn?: typeof fetch;
}

const E164_REGEX = /^\+[1-9]\d{7,14}$/;

/**
 * Dispatches an emergency SMS message via the configured SMS provider
 * (`twilio` or `msg91`), or deterministic mock mode in `APP_ENV=local`.
 * Never throws; failures are returned cleanly for persistence on `notifications`.
 */
export async function sendEmergencySms(
  phone: string | null,
  message: string,
  options?: SmsClientOptions,
): Promise<SmsDispatchResult> {
  const cleanPhone = phone?.trim() ?? "";
  if (!cleanPhone) {
    return {
      status: "skipped",
      providerMessageId: null,
      error: "missing_phone",
    };
  }

  if (!E164_REGEX.test(cleanPhone)) {
    return {
      status: "failed",
      providerMessageId: null,
      error: "invalid_phone_format",
    };
  }

  const cleanMessage = message.trim();
  if (!cleanMessage) {
    return {
      status: "failed",
      providerMessageId: null,
      error: "empty_sms_message",
    };
  }

  if (isSmsMockModeEnabled()) {
    if (cleanPhone.endsWith("0000")) {
      return {
        status: "failed",
        providerMessageId: null,
        error: "mock_sms_failure",
      };
    }
    return {
      status: "sent",
      providerMessageId: `sms_mock_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      error: null,
    };
  }

  const fetchImpl = options?.fetchFn ?? fetch;

  try {
    const provider = getRequiredEnv("SMS_PROVIDER").toLowerCase();

    if (provider === "twilio") {
      const accountSid = getRequiredEnv("TWILIO_ACCOUNT_SID");
      const authToken = getRequiredEnv("TWILIO_AUTH_TOKEN");
      const messagingServiceSid = getOptionalEnv(
        "TWILIO_MESSAGING_SERVICE_SID",
        "",
      );
      const fromNumber = getOptionalEnv("TWILIO_FROM_NUMBER", "");

      if (!messagingServiceSid && !fromNumber) {
        return {
          status: "failed",
          providerMessageId: null,
          error:
            "Missing TWILIO_MESSAGING_SERVICE_SID or TWILIO_FROM_NUMBER configuration.",
        };
      }

      const params = new URLSearchParams({
        To: cleanPhone,
        Body: cleanMessage,
      });
      if (messagingServiceSid) {
        params.set("MessagingServiceSid", messagingServiceSid);
      } else {
        params.set("From", fromNumber);
      }

      const response = await fetchImpl(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params.toString(),
        },
      );

      const rawText = await response.text();
      if (!response.ok) {
        return {
          status: "failed",
          providerMessageId: null,
          error: `Twilio SMS failed (${response.status}).`,
        };
      }

      let sid: string | null = null;
      try {
        const parsed = JSON.parse(rawText) as { sid?: string };
        sid = parsed.sid ?? null;
      } catch {
        // Ignore parse fallback
      }

      return {
        status: "sent",
        providerMessageId: sid,
        error: null,
      };
    }

    if (provider === "msg91") {
      const authKey = getRequiredEnv("MSG91_AUTH_KEY");
      const templateId = getRequiredEnv("MSG91_TEMPLATE_ID");
      const senderId = getOptionalEnv("MSG91_SENDER_ID", "");

      const response = await fetchImpl("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: {
          authkey: authKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          template_id: templateId,
          ...(senderId ? { sender: senderId } : {}),
          short_url: "0",
          recipients: [
            {
              mobiles: cleanPhone.replace(/^\+/, ""),
              message: cleanMessage,
            },
          ],
        }),
      });

      const rawText = await response.text();
      if (!response.ok) {
        return {
          status: "failed",
          providerMessageId: null,
          error: `MSG91 SMS failed (${response.status}).`,
        };
      }

      let requestId: string | null = null;
      try {
        const parsed = JSON.parse(rawText) as {
          request_id?: string;
          message?: string;
        };
        requestId = parsed.request_id ?? parsed.message ?? null;
      } catch {
        // Ignore parse fallback
      }

      return {
        status: "sent",
        providerMessageId: requestId,
        error: null,
      };
    }

    return {
      status: "failed",
      providerMessageId: null,
      error: `Unsupported SMS_PROVIDER: ${provider}`,
    };
  } catch (err) {
    return {
      status: "failed",
      providerMessageId: null,
      error:
        err instanceof Error
          ? err.message
          : "SMS configuration or gateway error.",
    };
  }
}
