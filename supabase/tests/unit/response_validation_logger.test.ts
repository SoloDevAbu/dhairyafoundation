import { assertEquals, assertExists, assertRejects } from "jsr:@std/assert@1";
import { z } from "zod";
import { ERROR_CODES } from "../../functions/_shared/error-codes.ts";
import { AppError } from "../../functions/_shared/errors.ts";
import { createLogger, redactSensitiveData } from "../../functions/_shared/logger.ts";
import { jsonError, jsonSuccess } from "../../functions/_shared/response.ts";
import { parseJsonBody } from "../../functions/_shared/validation.ts";

Deno.test("parseJsonBody parses valid JSON and rejects malformed JSON or schema violations", async () => {
  const schema = z.object({
    name: z.string().min(2),
    count: z.number().int().min(1),
  });

  const validReq = new Request("http://localhost/test", {
    method: "POST",
    body: JSON.stringify({ name: "Ambulance 1", count: 2 }),
  });
  const parsed = await parseJsonBody(validReq, schema);
  assertEquals(parsed, { name: "Ambulance 1", count: 2 });

  const badJsonReq = new Request("http://localhost/test", {
    method: "POST",
    body: "{invalid json",
  });
  const badJsonErr = await assertRejects(
    () => parseJsonBody(badJsonReq, schema),
    AppError,
  );
  assertEquals(badJsonErr.code, ERROR_CODES.INVALID_JSON);
  assertEquals(badJsonErr.status, 400);

  const invalidSchemaReq = new Request("http://localhost/test", {
    method: "POST",
    body: JSON.stringify({ name: "A", count: -5 }),
  });
  const validationErr = await assertRejects(
    () => parseJsonBody(invalidSchemaReq, schema),
    AppError,
  );
  assertEquals(validationErr.code, ERROR_CODES.VALIDATION_ERROR);
  assertEquals(validationErr.status, 400);
  assertExists(validationErr.details?.field_errors);
});

Deno.test("logger recursively redacts sensitive keys", () => {
  const lines: string[] = [];
  const log = createLogger("req-123", (_level, line) => {
    lines.push(line);
  });

  log.info("auth.attempt", {
    authorization: "Bearer secret-jwt",
    nested: {
      password: "super-secret-password",
      token: "fcm-token-xyz",
      api_key: "rzp_live_123",
      private_key: "-----BEGIN PRIVATE KEY-----",
      signature: "hmac-sig",
      safe_field: "visible",
    },
    items: [{ secret: "nested-array-secret" }],
  });

  assertEquals(lines.length, 1);
  const entry = JSON.parse(lines[0]!) as Record<string, unknown>;
  assertEquals(entry.request_id, "req-123");
  assertEquals(entry.authorization, "[REDACTED]");
  assertEquals((entry.nested as Record<string, unknown>).password, "[REDACTED]");
  assertEquals((entry.nested as Record<string, unknown>).token, "[REDACTED]");
  assertEquals((entry.nested as Record<string, unknown>).api_key, "[REDACTED]");
  assertEquals((entry.nested as Record<string, unknown>).private_key, "[REDACTED]");
  assertEquals((entry.nested as Record<string, unknown>).signature, "[REDACTED]");
  assertEquals((entry.nested as Record<string, unknown>).safe_field, "visible");
  assertEquals(
    ((entry.items as Array<Record<string, unknown>>)[0]!).secret,
    "[REDACTED]",
  );

  const redactedDirect = redactSensitiveData({ apikey: "abc" }) as Record<
    string,
    unknown
  >;
  assertEquals(redactedDirect.apikey, "[REDACTED]");
});

Deno.test("jsonSuccess and jsonError emit canonical envelopes and echo/generate X-Request-Id", async () => {
  const reqWithId = new Request("http://localhost/test", {
    headers: { "X-Request-Id": "trace-abc-123" },
  });
  const successRes = jsonSuccess(reqWithId, { status: "ok" });
  assertEquals(successRes.status, 200);
  assertEquals(successRes.headers.get("X-Request-Id"), "trace-abc-123");

  const successBody = (await successRes.json()) as Record<string, unknown>;
  assertEquals(successBody.ok, true);
  assertEquals(successBody.data, { status: "ok" });
  assertEquals(
    (successBody.meta as Record<string, unknown>).request_id,
    "trace-abc-123",
  );
  assertExists((successBody.meta as Record<string, unknown>).timestamp);

  const reqWithoutId = new Request("http://localhost/test");
  const errorRes = jsonError(
    reqWithoutId,
    new AppError(ERROR_CODES.FORBIDDEN, "Not allowed."),
  );
  assertEquals(errorRes.status, 403);
  const generatedId = errorRes.headers.get("X-Request-Id");
  assertExists(generatedId);

  const errorBody = (await errorRes.json()) as Record<string, unknown>;
  assertEquals(errorBody.ok, false);
  const errObj = errorBody.error as Record<string, unknown>;
  assertEquals(errObj.code, ERROR_CODES.FORBIDDEN);
  assertEquals(errObj.message, "Not allowed.");
  assertEquals(errObj.request_id, generatedId);
});
