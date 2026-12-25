import { assertEquals, assertExists } from "jsr:@std/assert@1";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverBookingNotificationBatch } from "../../functions/_shared/v2-notifications.ts";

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

interface FinalizeCall {
  p_notification_id: string;
  p_delivery_state: string;
  p_fcm_status: string;
  p_fcm_error: string | null;
  p_invalid_tokens: string[];
  p_device_results: Array<{ token_fingerprint: string; outcome: string }>;
  p_retry_count: number | null;
  p_next_retry_at: string | null;
}

function createStubServiceClient(claimedIntents: unknown[]): {
  client: SupabaseClient;
  finalizations: FinalizeCall[];
} {
  const finalizations: FinalizeCall[] = [];
  const client = {
    rpc: (fnName: string, params: Record<string, unknown>) => {
      if (fnName === "claim_due_notification_intents") {
        return Promise.resolve({ data: claimedIntents, error: null });
      }
      if (fnName === "finalize_notification_intent_delivery") {
        const call = params as unknown as FinalizeCall;
        finalizations.push(call);
        return Promise.resolve({
          data: {
            notification_id: call.p_notification_id,
            delivery_state: call.p_delivery_state,
            fcm_status: call.p_fcm_status,
            retry_count: call.p_retry_count,
            next_retry_at: call.p_next_retry_at,
            deactivated_tokens_count: call.p_invalid_tokens.length,
          },
          error: null,
        });
      }
      return Promise.reject(new Error(`Unexpected RPC: ${fnName}`));
    },
  } as unknown as SupabaseClient;

  return { client, finalizations };
}

Deno.test("deliverBookingNotificationBatch supersedes obsolete, skips empty tokens, retires invalid tokens, and schedules retry backoff", async () => {
  const testPem = await generateTestPkcs8Pem();

  await withEnvAsync(
    {
      APP_ENV: "staging",
      FCM_PROJECT_ID: "dhairya-p15-test",
      FCM_CLIENT_EMAIL: "fcm@dhairya-p15-test.iam.gserviceaccount.com",
      FCM_PRIVATE_KEY: testPem,
    },
    async () => {
      const nowMs = Date.parse("2026-12-23T18:00:00.000Z");
      const intents = [
        {
          id: "11111111-1111-4111-8111-111111111111",
          user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          type: "v2_ambulance_request",
          title: "New Request",
          body: "Pune -> Mumbai",
          data: { request_id: "req-1" },
          request_id: "req-1",
          recipient_id: "rec-1",
          booking_id: null,
          schedule_revision: 0,
          reminder_offset_minutes: -1,
          retry_count: 0,
          is_still_valid: false,
          invalid_reason: "request_expired",
          active_fcm_tokens: ["should_not_send"],
        },
        {
          id: "22222222-2222-4222-8222-222222222222",
          user_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          type: "v2_ambulance_request",
          title: "New Request",
          body: "Pune -> Mumbai",
          data: { request_id: "req-1" },
          request_id: "req-1",
          recipient_id: "rec-2",
          booking_id: null,
          schedule_revision: 0,
          reminder_offset_minutes: -1,
          retry_count: 0,
          is_still_valid: true,
          invalid_reason: null,
          active_fcm_tokens: [],
        },
        {
          id: "33333333-3333-4333-8333-333333333333",
          user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
          type: "v2_ambulance_request",
          title: "New Request",
          body: "Pune -> Mumbai",
          data: { request_id: "req-1" },
          request_id: "req-1",
          recipient_id: "rec-3",
          booking_id: null,
          schedule_revision: 0,
          reminder_offset_minutes: -1,
          retry_count: 0,
          is_still_valid: true,
          invalid_reason: null,
          active_fcm_tokens: ["tok_valid_1", "tok_unregistered_1"],
        },
        {
          id: "44444444-4444-4444-8444-444444444444",
          user_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          type: "v2_ambulance_request",
          title: "New Request",
          body: "Pune -> Mumbai",
          data: { request_id: "req-1" },
          request_id: "req-1",
          recipient_id: "rec-4",
          booking_id: null,
          schedule_revision: 0,
          reminder_offset_minutes: -1,
          retry_count: 1,
          is_still_valid: true,
          invalid_reason: null,
          active_fcm_tokens: ["tok_transient_fail"],
        },
        {
          id: "55555555-5555-4555-8555-555555555555",
          user_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          type: "v2_ambulance_request",
          title: "New Request",
          body: "Pune -> Mumbai",
          data: { request_id: "req-1" },
          request_id: "req-1",
          recipient_id: "rec-5",
          booking_id: null,
          schedule_revision: 0,
          reminder_offset_minutes: -1,
          retry_count: 4,
          is_still_valid: true,
          invalid_reason: null,
          active_fcm_tokens: ["tok_transient_fail"],
        },
      ];

      const { client, finalizations } = createStubServiceClient(intents);
      let fcmCalls = 0;

      const mockFetch: typeof fetch = (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url === "https://oauth2.googleapis.com/token") {
          return Promise.resolve(
            new Response(
              JSON.stringify({ access_token: "oauth_p15", expires_in: 3600 }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            ),
          );
        }

        fcmCalls += 1;
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          message?: { token?: string };
        };
        const token = parsed.message?.token;

        if (token === "tok_valid_1") {
          return Promise.resolve(
            new Response(JSON.stringify({ name: "projects/p/messages/1" }), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          );
        }
        if (token === "tok_unregistered_1") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: {
                  code: 404,
                  status: "NOT_FOUND",
                  details: [{ errorCode: "UNREGISTERED" }],
                },
              }),
              { status: 404, headers: { "Content-Type": "application/json" } },
            ),
          );
        }

        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: 503, status: "UNAVAILABLE", message: "Try again" },
            }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          ),
        );
      };

      const summary = await deliverBookingNotificationBatch(
        client,
        { batchSize: 50, fetchFn: mockFetch, nowMs },
      );

      assertEquals(summary, {
        processed: 5,
        delivered: 0,
        partial: 1,
        skipped: 1,
        superseded: 1,
        retry_scheduled: 1,
        failed: 1,
        deactivated_tokens_count: 1,
      });

      // Only tokenized & valid intents called FCM (2 + 1 + 1 = 4 calls)
      assertEquals(fcmCalls, 4);
      assertEquals(finalizations.length, 5);

      const superseded = finalizations[0]!;
      assertEquals(superseded.p_delivery_state, "superseded");
      assertEquals(superseded.p_fcm_error, "request_expired");

      const skipped = finalizations[1]!;
      assertEquals(skipped.p_delivery_state, "skipped");

      const partial = finalizations[2]!;
      assertEquals(partial.p_delivery_state, "partial");
      assertEquals(partial.p_invalid_tokens, ["tok_unregistered_1"]);
      assertEquals(partial.p_device_results.length, 2);

      const retried = finalizations[3]!;
      assertEquals(retried.p_delivery_state, "retry_scheduled");
      assertEquals(retried.p_retry_count, 2);
      // retry_count 1 -> 120s backoff
      assertEquals(
        retried.p_next_retry_at,
        new Date(nowMs + 120 * 1000).toISOString(),
      );

      const exhausted = finalizations[4]!;
      assertEquals(exhausted.p_delivery_state, "failed");
      assertEquals(exhausted.p_retry_count, 5);
      assertExists(exhausted.p_fcm_error);
      assertEquals(exhausted.p_next_retry_at, null);
    },
  );
});
