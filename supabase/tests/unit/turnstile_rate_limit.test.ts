import {
  assertEquals,
  assertMatch,
  assertRejects,
} from "jsr:@std/assert@1";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ERROR_CODES } from "../../functions/_shared/error-codes.ts";
import { AppError } from "../../functions/_shared/errors.ts";
import {
  enforceRateLimit,
  extractClientIp,
  hashRateLimitIdentifier,
} from "../../functions/_shared/rate-limit.ts";
import { verifyTurnstileToken } from "../../functions/_shared/turnstile.ts";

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

Deno.test("verifyTurnstileToken bypasses ONLY in APP_ENV=local with TURNSTILE_BYPASS=true", async () => {
  await withEnvAsync(
    { APP_ENV: "local", TURNSTILE_BYPASS: "true" },
    async () => {
      const req = new Request("http://localhost/functions/v1/public-rider-application", {
        method: "POST",
      });
      await verifyTurnstileToken(req);
    },
  );

  await withEnvAsync(
    {
      APP_ENV: "staging",
      TURNSTILE_BYPASS: "true",
      TURNSTILE_SECRET_KEY: "test-secret",
    },
    async () => {
      const req = new Request("http://localhost/functions/v1/public-rider-application", {
        method: "POST",
      });
      const err = await assertRejects(
        () => verifyTurnstileToken(req),
        AppError,
      );
      assertEquals(err.code, ERROR_CODES.TURNSTILE_FAILED);
      assertEquals(err.status, 403);
    },
  );
});

Deno.test("verifyTurnstileToken validates Cloudflare response and error codes", async () => {
  await withEnvAsync(
    {
      APP_ENV: "production",
      TURNSTILE_BYPASS: "false",
      TURNSTILE_SECRET_KEY: "secret-key-prod",
    },
    async () => {
      const req = new Request("http://localhost/functions/v1/public-rider-application", {
        method: "POST",
        headers: { "X-Turnstile-Token": "valid-token-123" },
      });

      let capturedBody = "";
      await verifyTurnstileToken(req, {
        fetchFn: (_input, init) => {
          capturedBody = String(init?.body ?? "");
          return Promise.resolve(
            new Response(JSON.stringify({ success: true }), { status: 200 }),
          );
        },
      });
      assertMatch(capturedBody, /secret=secret-key-prod/);
      assertMatch(capturedBody, /response=valid-token-123/);

      const failedErr = await assertRejects(
        () =>
          verifyTurnstileToken(req, {
            fetchFn: () =>
              Promise.resolve(
                new Response(
                  JSON.stringify({
                    success: false,
                    "error-codes": ["invalid-input-response"],
                  }),
                  { status: 200 },
                ),
              ),
          }),
        AppError,
      );
      assertEquals(failedErr.code, ERROR_CODES.TURNSTILE_FAILED);
      assertEquals(failedErr.status, 403);

      const upstreamErr = await assertRejects(
        () =>
          verifyTurnstileToken(req, {
            fetchFn: () =>
              Promise.resolve(new Response("upstream error", { status: 503 })),
          }),
        AppError,
      );
      assertEquals(upstreamErr.code, ERROR_CODES.EXTERNAL_PROVIDER_ERROR);
      assertEquals(upstreamErr.status, 502);
    },
  );
});

Deno.test("extractClientIp and hashRateLimitIdentifier handle headers and hashing deterministically", async () => {
  const cfReq = new Request("http://localhost", {
    headers: {
      "CF-Connecting-IP": "203.0.113.10",
      "X-Forwarded-For": "198.51.100.1, 10.0.0.1",
    },
  });
  assertEquals(extractClientIp(cfReq), "203.0.113.10");

  const xffReq = new Request("http://localhost", {
    headers: { "X-Forwarded-For": "198.51.100.2, 10.0.0.1" },
  });
  assertEquals(extractClientIp(xffReq), "198.51.100.2");

  const xRealReq = new Request("http://localhost", {
    headers: { "X-Real-IP": "198.51.100.3" },
  });
  assertEquals(extractClientIp(xRealReq), "198.51.100.3");

  assertEquals(extractClientIp(new Request("http://localhost")), "unknown");

  const hashA = await hashRateLimitIdentifier(" +919876543210 ");
  const hashB = await hashRateLimitIdentifier("+919876543210");
  assertEquals(hashA, hashB);
  assertMatch(hashA, /^[0-9a-f]{64}$/);
});

Deno.test("enforceRateLimit allows within quota and throws 429 RATE_LIMIT_EXCEEDED when exceeded", async () => {
  let capturedBucketKey = "";
  const mockClient = {
    rpc: (_fn: string, params: Record<string, unknown>) => {
      capturedBucketKey = String(params.p_bucket_key ?? "");
      return Promise.resolve({
        data: {
          allowed: true,
          current_count: 1,
          limit: 5,
          retry_after_seconds: 900,
        },
        error: null,
      });
    },
  } as unknown as SupabaseClient;

  const allowedResult = await enforceRateLimit(mockClient, {
    scope: "public-rider-application:ip",
    identifier: "203.0.113.99",
    maxRequests: 5,
    windowSeconds: 900,
  });
  assertEquals(allowedResult.allowed, true);
  assertMatch(
    capturedBucketKey,
    /^public-rider-application:ip:[0-9a-f]{64}$/,
  );

  const blockedClient = {
    rpc: () =>
      Promise.resolve({
        data: {
          allowed: false,
          current_count: 6,
          limit: 5,
          retry_after_seconds: 420,
        },
        error: null,
      }),
  } as unknown as SupabaseClient;

  const rateErr = await assertRejects(
    () =>
      enforceRateLimit(blockedClient, {
        scope: "public-rider-application:ip",
        identifier: "203.0.113.99",
        maxRequests: 5,
        windowSeconds: 900,
      }),
    AppError,
  );
  assertEquals(rateErr.code, ERROR_CODES.RATE_LIMIT_EXCEEDED);
  assertEquals(rateErr.status, 429);
  assertEquals(rateErr.details?.retry_after_seconds, 420);
});
