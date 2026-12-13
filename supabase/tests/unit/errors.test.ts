import { assertEquals, assertFalse } from "jsr:@std/assert@1";
import { ERROR_CODES } from "../../functions/_shared/error-codes.ts";
import { AppError, parsePgError } from "../../functions/_shared/errors.ts";

Deno.test("parsePgError maps P0001 [ERROR_CODE] prefix to matching AppError", () => {
  const err = parsePgError({
    code: "P0001",
    message: "[BOOKING_ALREADY_ASSIGNED] Already taken",
  });

  assertEquals(err instanceof AppError, true);
  assertEquals(err.code, ERROR_CODES.BOOKING_ALREADY_ASSIGNED);
  assertEquals(err.status, 409);
  assertEquals(err.message, "Already taken");
});

Deno.test("parsePgError hides unprefixed or unknown P0001 messages as INTERNAL_ERROR", () => {
  const unprefixed = parsePgError({
    code: "P0001",
    message: "SELECT * FROM sensitive_internal_table failed",
  });
  assertEquals(unprefixed.code, ERROR_CODES.INTERNAL_ERROR);
  assertEquals(unprefixed.status, 500);
  assertFalse(unprefixed.message.includes("sensitive_internal_table"));

  const unknownCode = parsePgError({
    code: "P0001",
    message: "[NOT_A_REAL_CODE] raw detail",
  });
  assertEquals(unknownCode.code, ERROR_CODES.INTERNAL_ERROR);
  assertEquals(unknownCode.status, 500);
  assertFalse(unknownCode.message.includes("raw detail"));
});

Deno.test("parsePgError maps standard PostgreSQL SQLSTATE codes", () => {
  assertEquals(parsePgError({ code: "23505" }).code, ERROR_CODES.CONFLICT);
  assertEquals(parsePgError({ code: "23505" }).status, 409);

  assertEquals(parsePgError({ code: "23503" }).code, ERROR_CODES.VALIDATION_ERROR);
  assertEquals(parsePgError({ code: "23503" }).status, 400);

  assertEquals(parsePgError({ code: "23514" }).code, ERROR_CODES.VALIDATION_ERROR);
  assertEquals(parsePgError({ code: "23514" }).status, 400);

  assertEquals(parsePgError({ code: "22003" }).code, ERROR_CODES.VALIDATION_ERROR);
  assertEquals(parsePgError({ code: "22003" }).status, 400);

  assertEquals(parsePgError({ code: "42501" }).code, ERROR_CODES.FORBIDDEN);
  assertEquals(parsePgError({ code: "42501" }).status, 403);

  assertEquals(parsePgError({ code: "40P01" }).code, ERROR_CODES.CONFLICT);
  assertEquals(parsePgError({ code: "40P01" }).status, 409);
});

Deno.test("parsePgError maps generic Error safely to INTERNAL_ERROR", () => {
  const err = parsePgError(new Error("postgres connection string leaked"));
  assertEquals(err.code, ERROR_CODES.INTERNAL_ERROR);
  assertEquals(err.status, 500);
  assertFalse(err.message.includes("connection string"));
});
