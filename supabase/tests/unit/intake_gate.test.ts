import { assertEquals } from "jsr:@std/assert@1";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ERROR_CODES } from "../../functions/_shared/error-codes.ts";
import { AppError, parsePgError } from "../../functions/_shared/errors.ts";
import {
  assertEdgeLegacyCreateEnabled,
  assertEdgeLegacyOfferResponseEnabled,
} from "../../functions/_shared/intake.ts";

function makeMockServiceClient(
  intakeMode: string | null,
  error: unknown = null,
): SupabaseClient {
  return {
    from: (_table: string) => ({
      select: (_cols: string) => ({
        eq: (_col: string, _val: unknown) => ({
          single: async () => ({
            data: intakeMode === null ? null : { intake_mode: intakeMode },
            error,
          }),
        }),
      }),
    }),
  } as unknown as SupabaseClient;
}

Deno.test("assertEdgeLegacyCreateEnabled allows legacy and rejects paused/v2 with 409", async () => {
  await assertEdgeLegacyCreateEnabled(makeMockServiceClient("legacy"));

  let pausedErr: AppError | null = null;
  try {
    await assertEdgeLegacyCreateEnabled(makeMockServiceClient("paused"));
  } catch (err) {
    pausedErr = err as AppError;
  }
  assertEquals(pausedErr?.code, ERROR_CODES.INTAKE_PAUSED);
  assertEquals(pausedErr?.status, 409);

  let v2Err: AppError | null = null;
  try {
    await assertEdgeLegacyCreateEnabled(makeMockServiceClient("v2"));
  } catch (err) {
    v2Err = err as AppError;
  }
  assertEquals(v2Err?.code, ERROR_CODES.CLIENT_UPGRADE_REQUIRED);
  assertEquals(v2Err?.status, 409);
});

Deno.test("assertEdgeLegacyOfferResponseEnabled allows legacy/paused drain and rejects v2 with 409", async () => {
  await assertEdgeLegacyOfferResponseEnabled(makeMockServiceClient("legacy"));
  await assertEdgeLegacyOfferResponseEnabled(makeMockServiceClient("paused"));

  let v2Err: AppError | null = null;
  try {
    await assertEdgeLegacyOfferResponseEnabled(makeMockServiceClient("v2"));
  } catch (err) {
    v2Err = err as AppError;
  }
  assertEquals(v2Err?.code, ERROR_CODES.CLIENT_UPGRADE_REQUIRED);
  assertEquals(v2Err?.status, 409);
});

Deno.test("parsePgError maps Phase 11 & V2 error codes to expected HTTP statuses", () => {
  const paused = parsePgError({
    code: "P0001",
    message: "[INTAKE_PAUSED] Intake paused",
  });
  assertEquals(paused.code, ERROR_CODES.INTAKE_PAUSED);
  assertEquals(paused.status, 409);

  const upgrade = parsePgError({
    code: "P0001",
    message: "[CLIENT_UPGRADE_REQUIRED] Upgrade required",
  });
  assertEquals(upgrade.code, ERROR_CODES.CLIENT_UPGRADE_REQUIRED);
  assertEquals(upgrade.status, 409);

  const expired = parsePgError({
    code: "P0001",
    message: "[REQUEST_EXPIRED] Request expired",
  });
  assertEquals(expired.code, ERROR_CODES.REQUEST_EXPIRED);
  assertEquals(expired.status, 410);

  const slotUnavailable = parsePgError({
    code: "P0001",
    message: "[SLOT_UNAVAILABLE] Slot conflict",
  });
  assertEquals(slotUnavailable.code, ERROR_CODES.SLOT_UNAVAILABLE);
  assertEquals(slotUnavailable.status, 409);
});
