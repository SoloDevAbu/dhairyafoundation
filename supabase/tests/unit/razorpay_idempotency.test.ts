import {
  assertEquals,
  assertMatch,
  assertNotEquals,
  assertRejects,
  assertThrows,
} from "jsr:@std/assert@1";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isRazorpayDemoModeEnabled,
  isRazorpayMockModeEnabled,
} from "../../functions/_shared/env.ts";
import { ERROR_CODES } from "../../functions/_shared/error-codes.ts";
import { AppError } from "../../functions/_shared/errors.ts";
import {
  computeRequestHash,
  requireIdempotencyKey,
  withIdempotency,
} from "../../functions/_shared/idempotency.ts";
import {
  createRazorpayOrder,
  fetchRazorpayOrderWithPayments,
  verifyRazorpayWebhookSignature,
} from "../../functions/_shared/razorpay.ts";

async function withEnvAsync(
  vars: Record<string, string | undefined>,
  fn: () => Promise<void> | void,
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

async function signWebhook(body: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.test("isRazorpayMockModeEnabled returns true ONLY when APP_ENV=local and RAZORPAY_MOCK_MODE=true", async () => {
  await withEnvAsync(
    { APP_ENV: "local", RAZORPAY_MOCK_MODE: "true" },
    () => {
      assertEquals(isRazorpayMockModeEnabled(), true);
    },
  );

  await withEnvAsync(
    { APP_ENV: "local", RAZORPAY_MOCK_MODE: "false" },
    () => {
      assertEquals(isRazorpayMockModeEnabled(), false);
    },
  );

  await withEnvAsync(
    { APP_ENV: "staging", RAZORPAY_MOCK_MODE: "true" },
    () => {
      assertEquals(isRazorpayMockModeEnabled(), false);
    },
  );

  await withEnvAsync(
    { APP_ENV: "production", RAZORPAY_MOCK_MODE: "true" },
    () => {
      assertEquals(isRazorpayMockModeEnabled(), false);
    },
  );
});

Deno.test("isRazorpayDemoModeEnabled returns true ONLY when APP_ENV=staging and RAZORPAY_DEMO_MODE=true", async () => {
  await withEnvAsync(
    { APP_ENV: "staging", RAZORPAY_DEMO_MODE: "true" },
    () => {
      assertEquals(isRazorpayDemoModeEnabled(), true);
    },
  );

  await withEnvAsync(
    { APP_ENV: "staging", RAZORPAY_DEMO_MODE: "false" },
    () => {
      assertEquals(isRazorpayDemoModeEnabled(), false);
    },
  );

  await withEnvAsync(
    { APP_ENV: "production", RAZORPAY_DEMO_MODE: "true" },
    () => {
      assertEquals(isRazorpayDemoModeEnabled(), false);
    },
  );

  await withEnvAsync(
    { APP_ENV: "local", RAZORPAY_DEMO_MODE: "true" },
    () => {
      assertEquals(isRazorpayDemoModeEnabled(), false);
    },
  );
});

Deno.test("verifyRazorpayWebhookSignature validates HMAC-SHA256 constant-time", async () => {
  const secret = "whsec_test_secret_123";
  const body = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_123", order_id: "order_123", amount: 50000 } } },
  });
  const validSig = await signWebhook(body, secret);

  assertEquals(await verifyRazorpayWebhookSignature(body, validSig, secret), true);
  assertEquals(
    await verifyRazorpayWebhookSignature(body, validSig.toUpperCase(), secret),
    true,
  );
  assertEquals(await verifyRazorpayWebhookSignature(`${body} `, validSig, secret), false);
  assertEquals(await verifyRazorpayWebhookSignature(body, validSig, "wrong_secret"), false);
  assertEquals(await verifyRazorpayWebhookSignature(body, null, secret), false);
  assertEquals(await verifyRazorpayWebhookSignature(body, "not-hex", secret), false);
  assertEquals(
    await verifyRazorpayWebhookSignature(
      body,
      "0".repeat(64),
      secret,
    ),
    false,
  );
});

Deno.test("createRazorpayOrder and fetchRazorpayOrderWithPayments handle local mock and remote fetch", async () => {
  await withEnvAsync(
    { APP_ENV: "local", RAZORPAY_MOCK_MODE: "true" },
    async () => {
      const mockOrder = await createRazorpayOrder({
        amountPaise: 75000,
        currency: "INR",
        receipt: "don_mock_1",
        notes: { entity_type: "donation" },
      });
      assertMatch(mockOrder.id, /^order_mock_/);
      assertEquals(mockOrder.amount, 75000);
      assertEquals(mockOrder.status, "created");

      const captured = await fetchRazorpayOrderWithPayments(mockOrder.id, {
        mockStatus: "captured",
        expectedAmountPaise: 75000,
      });
      assertEquals(captured.order.status, "paid");
      assertEquals(captured.payments[0]?.status, "captured");
      assertEquals(captured.payments[0]?.amount, 75000);
    },
  );

  await withEnvAsync(
    {
      APP_ENV: "staging",
      RAZORPAY_MOCK_MODE: "true",
      RAZORPAY_DEMO_MODE: "false",
      RAZORPAY_KEY_ID: "rzp_test_abc",
      RAZORPAY_KEY_SECRET: "secret_xyz",
    },
    async () => {
      let seenAuth = "";
      let seenUrl = "";
      const remoteOrder = await createRazorpayOrder(
        {
          amountPaise: 50000,
          currency: "INR",
          receipt: "don_remote_1",
          notes: { entity_type: "donation" },
        },
        {
          fetchFn: (input, init) => {
            seenUrl = String(input);
            seenAuth = (init?.headers as Record<string, string>)?.Authorization ?? "";
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  id: "order_real_123",
                  amount: 50000,
                  currency: "INR",
                  status: "created",
                  receipt: "don_remote_1",
                }),
                { status: 200 },
              ),
            );
          },
        },
      );

      assertEquals(seenUrl, "https://api.razorpay.com/v1/orders");
      assertEquals(seenAuth, `Basic ${btoa("rzp_test_abc:secret_xyz")}`);
      assertEquals(remoteOrder.id, "order_real_123");

      const upstreamErr = await assertRejects(
        () =>
          createRazorpayOrder(
            {
              amountPaise: 50000,
              currency: "INR",
              receipt: "don_remote_2",
              notes: {},
            },
            {
              fetchFn: () =>
                Promise.resolve(
                  new Response(
                    JSON.stringify({ error: { description: "Auth failed" } }),
                    { status: 401 },
                  ),
                ),
            },
          ),
        AppError,
      );
      assertEquals(upstreamErr.code, ERROR_CODES.EXTERNAL_PROVIDER_ERROR);
      assertEquals(upstreamErr.status, 502);
    },
  );
});

Deno.test("requireIdempotencyKey and computeRequestHash enforce header bounds and canonical hashing", async () => {
  assertThrows(
    () => requireIdempotencyKey(new Request("http://localhost", { method: "POST" })),
    AppError,
  );
  assertThrows(
    () =>
      requireIdempotencyKey(
        new Request("http://localhost", {
          method: "POST",
          headers: { "Idempotency-Key": "short" },
        }),
      ),
    AppError,
  );
  assertEquals(
    requireIdempotencyKey(
      new Request("http://localhost", {
        method: "POST",
        headers: { "Idempotency-Key": "  idem-12345678  " },
      }),
    ),
    "idem-12345678",
  );

  const hashA = await computeRequestHash({ b: 2, a: 1, nested: { y: true, x: "hi" } });
  const hashB = await computeRequestHash({ nested: { x: "hi", y: true }, a: 1, b: 2 });
  const hashC = await computeRequestHash({ nested: { x: "bye", y: true }, a: 1, b: 2 });
  assertEquals(hashA, hashB);
  assertNotEquals(hashA, hashC);
  assertMatch(hashA, /^[0-9a-f]{64}$/);
});

Deno.test("withIdempotency replays identical payloads and rejects mismatched payloads (authenticated & anonymous)", async () => {
  interface MemRow {
    id: string;
    actor_id: string | null;
    scope: string;
    idempotency_key: string;
    request_hash: string;
    response_status: number | null;
    response_body: unknown;
    expires_at: string;
  }
  const rows: MemRow[] = [];

  const mockClient = {
    from: (_table: string) => ({
      select: () => {
        const filters: Record<string, unknown> = {};
        const builder = {
          eq: (col: string, val: unknown) => {
            filters[col] = val;
            return builder;
          },
          is: (col: string, val: unknown) => {
            filters[col] = val;
            return builder;
          },
          maybeSingle: () => {
            const found = rows.find(
              (r) =>
                r.scope === filters.scope &&
                r.idempotency_key === filters.idempotency_key &&
                r.actor_id === filters.actor_id,
            ) ?? null;
            return Promise.resolve({ data: found, error: null });
          },
        };
        return builder;
      },
      insert: (payload: Omit<MemRow, "id">) => ({
        select: () => ({
          single: () => {
            const dup = rows.find(
              (r) =>
                r.scope === payload.scope &&
                r.idempotency_key === payload.idempotency_key &&
                r.actor_id === payload.actor_id,
            );
            if (dup) {
              return Promise.resolve({
                data: null,
                error: { code: "23505", message: "duplicate key" },
              });
            }
            const created = { id: crypto.randomUUID(), ...payload };
            rows.push(created);
            return Promise.resolve({ data: { id: created.id }, error: null });
          },
        }),
      }),
      update: (fields: Partial<MemRow>) => ({
        eq: (_col: string, id: string) => {
          const row = rows.find((r) => r.id === id);
          if (row) {
            Object.assign(row, fields);
          }
          return Promise.resolve({ error: null });
        },
      }),
      delete: () => ({
        eq: (_col: string, id: string) => {
          const idx = rows.findIndex((r) => r.id === id);
          if (idx >= 0) rows.splice(idx, 1);
          return Promise.resolve({ error: null });
        },
      }),
    }),
  } as unknown as SupabaseClient;

  let execCount = 0;
  const first = await withIdempotency(mockClient, {
    actorId: null,
    scope: "create_donation_order",
    key: "anon-key-123456",
    payload: { amount_paise: 50000, requires_80g: false },
    execute: () => {
      execCount++;
      return Promise.resolve({ status: 201, data: { order_id: "order_1" } });
    },
  });
  assertEquals(first.replayed, false);
  assertEquals(first.status, 201);
  assertEquals(execCount, 1);

  const replay = await withIdempotency(mockClient, {
    actorId: null,
    scope: "create_donation_order",
    key: "anon-key-123456",
    payload: { requires_80g: false, amount_paise: 50000 },
    execute: () => {
      execCount++;
      return Promise.resolve({ status: 201, data: { order_id: "order_2" } });
    },
  });
  assertEquals(replay.replayed, true);
  assertEquals(replay.data.order_id, "order_1");
  assertEquals(execCount, 1);

  const conflictErr = await assertRejects(
    () =>
      withIdempotency(mockClient, {
        actorId: null,
        scope: "create_donation_order",
        key: "anon-key-123456",
        payload: { amount_paise: 100000, requires_80g: false },
        execute: () => Promise.resolve({ status: 201, data: { order_id: "order_3" } }),
      }),
    AppError,
  );
  assertEquals(conflictErr.code, ERROR_CODES.IDEMPOTENCY_CONFLICT);
  assertEquals(conflictErr.status, 409);

  // Concurrent identical retries execute strictly once and replay cleanly
  let concurrentExecs = 0;
  const [concA, concB] = await Promise.all([
    withIdempotency(mockClient, {
      actorId: "11111111-1111-4111-8111-111111111111",
      scope: "create_booking",
      key: "conc-key-123456",
      payload: { dest: "hospital" },
      execute: async () => {
        concurrentExecs++;
        await new Promise((r) => setTimeout(r, 150));
        return { status: 201, data: { booking_id: "b-1" } };
      },
    }),
    withIdempotency(mockClient, {
      actorId: "11111111-1111-4111-8111-111111111111",
      scope: "create_booking",
      key: "conc-key-123456",
      payload: { dest: "hospital" },
      execute: async () => {
        concurrentExecs++;
        await new Promise((r) => setTimeout(r, 150));
        return { status: 201, data: { booking_id: "b-2" } };
      },
    }),
  ]);
  assertEquals(concurrentExecs, 1);
  assertEquals(concA.data.booking_id, concB.data.booking_id);
  assertEquals(["b-1", "b-2"].includes(concA.data.booking_id), true);
  assertEquals([concA.replayed, concB.replayed].sort(), [false, true]);

  // Failed execution releases the reservation so a retry can succeed
  await assertRejects(
    () =>
      withIdempotency(mockClient, {
        actorId: "11111111-1111-4111-8111-111111111111",
        scope: "create_booking",
        key: "retry-after-fail-123",
        payload: { dest: "clinic" },
        execute: () => Promise.reject(new AppError(ERROR_CODES.INTERNAL_ERROR, "boom", 500)),
      }),
    AppError,
  );
  const retried = await withIdempotency(mockClient, {
    actorId: "11111111-1111-4111-8111-111111111111",
    scope: "create_booking",
    key: "retry-after-fail-123",
    payload: { dest: "clinic" },
    execute: () => Promise.resolve({ status: 201, data: { booking_id: "b-retried" } }),
  });
  assertEquals(retried.replayed, false);
  assertEquals(retried.data.booking_id, "b-retried");
});

Deno.test("Staging demo reconciles ride and commission attempts without provider credentials", async () => {
  await withEnvAsync({
    APP_ENV: "staging",
    RAZORPAY_DEMO_MODE: "true",
    RAZORPAY_KEY_ID: undefined,
    RAZORPAY_KEY_SECRET: undefined,
  }, async () => {
    for (const entity of ["ride_payment", "commission_settlement"]) {
      const { id } = await createRazorpayOrder({
        amountPaise: 123400,
        currency: "INR",
        receipt: "demo_" + entity,
        notes: { entity_type: entity },
      });
      assertMatch(id, /^order_mock_/);
      for (const mockStatus of ["created", "failed", "captured"] as const) {
        const result = await fetchRazorpayOrderWithPayments(id, {
          mockStatus,
          expectedAmountPaise: 123400,
        });
        assertEquals(result.order.id, id);
        assertEquals(result.order.amount, 123400);
        if (mockStatus === "created") {
          assertEquals(result.payments.length, 0);
        } else {
          assertEquals(result.payments[0]?.status, mockStatus);
          assertEquals(result.payments[0]?.order_id, id);
        }
        assertEquals(result.order.status === "paid", mockStatus === "captured");
      }
    }
  });
});
