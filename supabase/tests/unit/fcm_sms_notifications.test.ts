import { assertEquals, assertExists, assertStringIncludes } from "jsr:@std/assert@1";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isFcmMockModeEnabled,
  isSmsMockModeEnabled,
} from "../../functions/_shared/env.ts";
import { sendFcmToTokens } from "../../functions/_shared/fcm.ts";
import {
  broadcastEmergencyBloodAlert,
  safeSendUserNotification,
  sanitizeBroadcastText,
  sendUserNotification,
} from "../../functions/_shared/notifications.ts";
import { sendEmergencySms } from "../../functions/_shared/sms.ts";

async function withEnvAsync(
  vars: Record<string, string | undefined>,
  fn: () => Promise<void>,
): Promise<void> {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(vars)) {
    previous[key] = Deno.env.get(key);
    if (value === undefined) {
      Deno.env.delete(key);
    } else {
      Deno.env.set(key, value);
    }
  }
  try {
    await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) {
        Deno.env.delete(key);
      } else {
        Deno.env.set(key, value);
      }
    }
  }
}

async function generateTestPkcs8Pem(): Promise<string> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const pkcs8 = new Uint8Array(
    await crypto.subtle.exportKey("pkcs8", keyPair.privateKey),
  );
  let binary = "";
  for (let i = 0; i < pkcs8.length; i++) {
    binary += String.fromCharCode(pkcs8[i]!);
  }
  const b64 = btoa(binary);
  const lines = b64.match(/.{1,64}/g)?.join("\n") ?? b64;
  return `-----BEGIN PRIVATE KEY-----\n${lines}\n-----END PRIVATE KEY-----`;
}

Deno.test("isFcmMockModeEnabled and isSmsMockModeEnabled return true ONLY in APP_ENV=local", async () => {
  await withEnvAsync(
    { APP_ENV: "local", FCM_MOCK_MODE: "true", SMS_MOCK_MODE: "true" },
    async () => {
      assertEquals(isFcmMockModeEnabled(), true);
      assertEquals(isSmsMockModeEnabled(), true);
    },
  );

  await withEnvAsync(
    { APP_ENV: "local", FCM_MOCK_MODE: "false", SMS_MOCK_MODE: "false" },
    async () => {
      assertEquals(isFcmMockModeEnabled(), false);
      assertEquals(isSmsMockModeEnabled(), false);
    },
  );

  await withEnvAsync(
    { APP_ENV: "staging", FCM_MOCK_MODE: "true", SMS_MOCK_MODE: "true" },
    async () => {
      assertEquals(isFcmMockModeEnabled(), false);
      assertEquals(isSmsMockModeEnabled(), false);
    },
  );

  await withEnvAsync(
    { APP_ENV: "production", FCM_MOCK_MODE: "true", SMS_MOCK_MODE: "true" },
    async () => {
      assertEquals(isFcmMockModeEnabled(), false);
      assertEquals(isSmsMockModeEnabled(), false);
    },
  );
});

Deno.test("sendFcmToTokens mock mode handles empty, valid, invalid_mock_*, and fail_mock_* deterministically", async () => {
  await withEnvAsync(
    { APP_ENV: "local", FCM_MOCK_MODE: "true" },
    async () => {
      const skipped = await sendFcmToTokens([], {
        title: "Test",
        body: "Empty",
      });
      assertEquals(skipped.status, "skipped");
      assertEquals(skipped.sentCount, 0);

      const ok = await sendFcmToTokens(["valid_token_1", "valid_token_1"], {
        title: "Test",
        body: "Valid",
      });
      assertEquals(ok.status, "sent");
      assertEquals(ok.sentCount, 1);
      assertEquals(ok.invalidTokens, []);

      const partial = await sendFcmToTokens(
        ["valid_token_1", "invalid_mock_dead_1", "fail_mock_transient_1"],
        { title: "Test", body: "Mixed" },
      );
      assertEquals(partial.status, "partial");
      assertEquals(partial.sentCount, 1);
      assertEquals(partial.failedCount, 2);
      assertEquals(partial.invalidTokens, ["invalid_mock_dead_1"]);
      assertExists(partial.error);

      const failed = await sendFcmToTokens(["fail_mock_only"], {
        title: "Test",
        body: "Fail",
      });
      assertEquals(failed.status, "failed");
      assertEquals(failed.invalidTokens, []);
    },
  );
});

Deno.test("sendFcmToTokens non-mock HTTP v1 signs RS256 OAuth2 JWT and classifies 404/UNREGISTERED/INVALID_ARGUMENT", async () => {
  const testPem = await generateTestPkcs8Pem();

  await withEnvAsync(
    {
      APP_ENV: "staging",
      FCM_MOCK_MODE: "true",
      FCM_PROJECT_ID: "dhairya-test-proj",
      FCM_CLIENT_EMAIL: "fcm@dhairya-test-proj.iam.gserviceaccount.com",
      FCM_PRIVATE_KEY: testPem,
    },
    async () => {
      const calls: Array<{ url: string; body?: string }> = [];
      const mockFetch: typeof fetch = (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const body = typeof init?.body === "string" ? init.body : undefined;
        calls.push({ url, body });

        if (url === "https://oauth2.googleapis.com/token") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ access_token: "oauth_tok_123", expires_in: 3600 }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }

        const parsed = body ? JSON.parse(body) : {};
        const token = parsed?.message?.token;
        if (token === "dead_404_token") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: {
                  code: 404,
                  status: "NOT_FOUND",
                  details: [{ errorCode: "UNREGISTERED" }],
                },
              }),
              { status: 404 },
            ),
          );
        }
        if (token === "bad_arg_token") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: {
                  code: 400,
                  status: "INVALID_ARGUMENT",
                  message: "The registration token is not a valid FCM registration token",
                },
              }),
              { status: 400 },
            ),
          );
        }
        if (token === "transient_500_token") {
          return Promise.resolve(new Response("Internal error", { status: 500 }));
        }
        return Promise.resolve(
          new Response(JSON.stringify({ name: "projects/dhairya/messages/1" }), {
            status: 200,
          }),
        );
      };

      const res = await sendFcmToTokens(
        ["good_tok", "dead_404_token", "bad_arg_token", "transient_500_token"],
        {
          title: "Ride Alert",
          body: "Driver assigned",
          data: { booking_id: "b-1", fare: 150 },
        },
        { fetchFn: mockFetch },
      );

      assertEquals(res.status, "partial");
      assertEquals(res.sentCount, 1);
      assertEquals(res.failedCount, 3);
      assertEquals(res.invalidTokens, ["dead_404_token", "bad_arg_token"]);
      assertEquals(calls[0]?.url, "https://oauth2.googleapis.com/token");
      assertStringIncludes(calls[0]?.body ?? "", "assertion=");
      const firstFcmBody = JSON.parse(calls[1]?.body ?? "{}");
      assertEquals(firstFcmBody.message.data, { booking_id: "b-1", fare: "150" });
    },
  );

  // Missing FCM credentials outside local returns failed without throwing
  await withEnvAsync(
    {
      APP_ENV: "production",
      FCM_PROJECT_ID: undefined,
      FCM_CLIENT_EMAIL: undefined,
      FCM_PRIVATE_KEY: undefined,
    },
    async () => {
      const res = await sendFcmToTokens(["tok_1"], {
        title: "Test",
        body: "Missing config",
      });
      assertEquals(res.status, "failed");
      assertEquals(res.failedCount, 1);
      assertStringIncludes(res.error ?? "", "FCM_PROJECT_ID");
    },
  );
});

Deno.test("sendEmergencySms validates phones, mock failures, Twilio & MSG91 adapters", async () => {
  await withEnvAsync(
    { APP_ENV: "local", SMS_MOCK_MODE: "true" },
    async () => {
      assertEquals((await sendEmergencySms(null, "Alert")).status, "skipped");
      assertEquals(
        (await sendEmergencySms("9876543210", "Alert")).error,
        "invalid_phone_format",
      );

      const fail0000 = await sendEmergencySms("+919876540000", "Alert");
      assertEquals(fail0000.status, "failed");
      assertEquals(fail0000.error, "mock_sms_failure");

      const ok = await sendEmergencySms("+919876543210", "Emergency Blood");
      assertEquals(ok.status, "sent");
      assertStringIncludes(ok.providerMessageId ?? "", "sms_mock_");
    },
  );

  // Twilio adapter test in staging
  await withEnvAsync(
    {
      APP_ENV: "staging",
      SMS_MOCK_MODE: "true",
      SMS_PROVIDER: "twilio",
      TWILIO_ACCOUNT_SID: "AC123",
      TWILIO_AUTH_TOKEN: "auth_tok",
      TWILIO_MESSAGING_SERVICE_SID: "MG123",
    },
    async () => {
      let capturedUrl = "";
      let capturedBody = "";
      const res = await sendEmergencySms("+919876543210", "Blood Needed O+", {
        fetchFn: (input, init) => {
          capturedUrl = typeof input === "string" ? input : input.toString();
          capturedBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(
            new Response(JSON.stringify({ sid: "SM_TWILIO_123" }), {
              status: 201,
            }),
          );
        },
      });

      assertEquals(res.status, "sent");
      assertEquals(res.providerMessageId, "SM_TWILIO_123");
      assertStringIncludes(capturedUrl, "AC123/Messages.json");
      assertStringIncludes(capturedBody, "MessagingServiceSid=MG123");
    },
  );

  // MSG91 adapter test in production
  await withEnvAsync(
    {
      APP_ENV: "production",
      SMS_PROVIDER: "msg91",
      MSG91_AUTH_KEY: "msg91_secret",
      MSG91_TEMPLATE_ID: "tmpl_001",
    },
    async () => {
      let capturedBody = "";
      const res = await sendEmergencySms("+919876543210", "Blood Needed A+", {
        fetchFn: (_input, init) => {
          capturedBody = typeof init?.body === "string" ? init.body : "";
          return Promise.resolve(
            new Response(JSON.stringify({ request_id: "req_msg91_1" }), {
              status: 200,
            }),
          );
        },
      });
      assertEquals(res.status, "sent");
      assertEquals(res.providerMessageId, "req_msg91_1");
      assertStringIncludes(capturedBody, "919876543210");
    },
  );
});

Deno.test("sendUserNotification, safeSendUserNotification & broadcastEmergencyBloodAlert handle token deactivation, deduplication, and isolation", async () => {
  await withEnvAsync(
    { APP_ENV: "local", FCM_MOCK_MODE: "true", SMS_MOCK_MODE: "true" },
    async () => {
      const insertedNotifications: Array<Record<string, unknown>> = [];
      const updatedNotifications: Array<Record<string, unknown>> = [];
      const deactivatedTokens: string[] = [];
      const bloodRequestUpdates: Array<Record<string, unknown>> = [];
      let broadcastSentAt: string | null = null;

      const fakeClient = {
        from(table: string) {
          if (table === "notifications") {
            return {
              insert(row: Record<string, unknown>) {
                const id = `notif_${insertedNotifications.length + 1}`;
                insertedNotifications.push({ id, ...row });
                return {
                  select() {
                    return {
                      single: () => Promise.resolve({ data: { id }, error: null }),
                    };
                  },
                };
              },
              update(patch: Record<string, unknown>) {
                return {
                  eq(_col: string, id: string) {
                    updatedNotifications.push({ id, ...patch });
                    return Promise.resolve({ error: null });
                  },
                };
              },
            };
          }

          if (table === "device_tokens") {
            return {
              select() {
                return {
                  eq() {
                    return {
                      eq: () =>
                        Promise.resolve({
                          data: [
                            { fcm_token: "valid_tok_1" },
                            { fcm_token: "invalid_mock_dead" },
                          ],
                          error: null,
                        }),
                    };
                  },
                };
              },
              update() {
                return {
                  in(_col: string, tokens: string[]) {
                    deactivatedTokens.push(...tokens);
                    return {
                      eq() {
                        return {
                          select: () =>
                            Promise.resolve({
                              data: tokens.map((t) => ({ id: t })),
                              error: null,
                            }),
                        };
                      },
                    };
                  },
                };
              },
            };
          }

          if (table === "profiles") {
            return {
              select() {
                return {
                  eq() {
                    return {
                      maybeSingle: () =>
                        Promise.resolve({
                          data: { phone: "+919876543210" },
                          error: null,
                        }),
                    };
                  },
                };
              },
            };
          }

          if (table === "blood_requests") {
            return {
              update(patch: Record<string, unknown>) {
                return {
                  eq() {
                    if (patch.broadcast_sent_at !== undefined) {
                      broadcastSentAt = patch.broadcast_sent_at
                        ? String(patch.broadcast_sent_at)
                        : null;
                    }
                    bloodRequestUpdates.push(patch);
                    return Promise.resolve({ error: null });
                  },
                };
              },
            };
          }

          throw new Error(`Unexpected table: ${table}`);
        },
        rpc(fn: string, params?: Record<string, unknown>) {
          if (fn === "claim_blood_request_broadcast") {
            const force = Boolean(params?.p_force_rebroadcast);
            if (broadcastSentAt !== null && !force) {
              return Promise.resolve({
                data: {
                  claimed: false,
                  reason: "already_broadcasted",
                  previous_broadcast_sent_at: broadcastSentAt,
                  blood_request: {
                    id: "req_1",
                    blood_group: "O+",
                    units_required: 2,
                    urgency: "critical",
                    patient_name: "Raju",
                    hospital_name: "SMCH",
                    requester_phone: "+919876543210",
                    broadcast_sent_at: broadcastSentAt,
                    notified_users_count: 1,
                  },
                },
                error: null,
              });
            }
            const prev = broadcastSentAt;
            broadcastSentAt = new Date().toISOString();
            return Promise.resolve({
              data: {
                claimed: true,
                reason: null,
                previous_broadcast_sent_at: prev,
                blood_request: {
                  id: "req_1",
                  blood_group: "O+",
                  units_required: 2,
                  urgency: "critical",
                  patient_name: "Raju",
                  hospital_name: "SMCH",
                  requester_phone: "+919876543210",
                  broadcast_sent_at: broadcastSentAt,
                  notified_users_count: 0,
                },
              },
              error: null,
            });
          }
          if (fn === "resolve_blood_request_alert_recipients") {
            return Promise.resolve({
              data: [
                {
                  user_id: "user_1",
                  full_name: "Donor One",
                  phone: "+919876543211",
                  is_matching_donor: true,
                  active_fcm_tokens: ["valid_tok_2"],
                },
              ],
              error: null,
            });
          }
          throw new Error(`Unexpected rpc: ${fn}`);
        },
      } as unknown as SupabaseClient;

      // sanitizeBroadcastText strips control chars and redacts links
      assertEquals(
        sanitizeBroadcastText("SMCH\r\nVisit https://evil.com/login now"),
        "SMCH Visit [redacted-link] now",
      );

      const notifRes = await sendUserNotification(fakeClient, {
        userId: "user_1",
        type: "ride_started",
        title: "Ride Started",
        body: "Your ambulance is on the way",
        sendSms: true,
      });

      assertEquals(notifRes.fcmStatus, "partial");
      assertEquals(notifRes.smsStatus, "sent");
      assertEquals(notifRes.deactivatedTokensCount, 1);
      assertEquals(deactivatedTokens, ["invalid_mock_dead"]);
      assertEquals(updatedNotifications[0]?.fcm_status, "partial");
      assertEquals(updatedNotifications[0]?.sms_status, "sent");

      // safeSendUserNotification swallows unexpected DB errors cleanly
      const brokenClient = {
        from() {
          throw new Error("Simulated DB crash");
        },
      } as unknown as SupabaseClient;
      const safeRes = await safeSendUserNotification(brokenClient, {
        userId: "user_1",
        type: "test",
        title: "Test",
        body: "Test",
      });
      assertEquals(safeRes, null);

      // Broadcast sends once, deduplicates on second call
      const b1 = await broadcastEmergencyBloodAlert(fakeClient, "req_1");
      assertEquals(b1.broadcasted, true);
      assertEquals(b1.notified_users_count, 1);
      assertEquals(b1.fcm_sent_count, 1);
      assertEquals(b1.sms_sent_count, 1);
      assertEquals(bloodRequestUpdates.length, 1);

      const b2 = await broadcastEmergencyBloodAlert(fakeClient, "req_1");
      assertEquals(b2.broadcasted, false);
      assertEquals(b2.reason, "already_broadcasted");
    },
  );
});
