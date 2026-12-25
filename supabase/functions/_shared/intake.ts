import type { SupabaseClient } from "@supabase/supabase-js";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError, parsePgError } from "./errors.ts";

export type IntakeMode = "legacy" | "paused" | "v2";

/**
 * Reads the authoritative singleton `service_settings.intake_mode`.
 */
export async function getServiceIntakeMode(
  serviceClient: SupabaseClient,
): Promise<IntakeMode> {
  const { data, error } = await serviceClient
    .from("service_settings")
    .select("intake_mode")
    .eq("id", 1)
    .single();

  if (error) {
    throw parsePgError(error);
  }

  const mode = (data as { intake_mode?: unknown } | null)?.intake_mode;
  if (mode === "legacy" || mode === "paused" || mode === "v2") {
    return mode;
  }

  throw new AppError(
    ERROR_CODES.INTERNAL_ERROR,
    "Invalid service intake mode configuration.",
    500,
  );
}

/**
 * Enforces the Edge-layer gate for legacy ambulance booking creation.
 * Only `legacy` permits new bookings via `create-booking`.
 */
export async function assertEdgeLegacyCreateEnabled(
  serviceClient: SupabaseClient,
): Promise<void> {
  const mode = await getServiceIntakeMode(serviceClient);
  if (mode === "paused") {
    throw new AppError(
      ERROR_CODES.INTAKE_PAUSED,
      "Ambulance booking intake is temporarily paused. Please call the emergency helpline for assistance.",
      409,
    );
  }
  if (mode === "v2") {
    throw new AppError(
      ERROR_CODES.CLIENT_UPGRADE_REQUIRED,
      "Legacy ambulance booking creation is disabled. Please update your app to use V2 requests.",
      409,
    );
  }
}

/**
 * Enforces the Edge-layer gate for legacy booking offer responses.
 * Permits `legacy` and `paused` (drain), and rejects `v2` with 409.
 */
export async function assertEdgeLegacyOfferResponseEnabled(
  serviceClient: SupabaseClient,
): Promise<void> {
  const mode = await getServiceIntakeMode(serviceClient);
  if (mode === "v2") {
    throw new AppError(
      ERROR_CODES.CLIENT_UPGRADE_REQUIRED,
      "Legacy booking offer responses are disabled in V2 mode. Please update your app.",
      409,
    );
  }
}

/**
 * Enforces the Edge-layer gate for V2 ambulance request creation.
 * Only `v2` permits new requests via `create-ambulance-request`.
 */
export async function assertEdgeV2IntakeEnabled(
  serviceClient: SupabaseClient,
): Promise<void> {
  const mode = await getServiceIntakeMode(serviceClient);
  if (mode === "paused") {
    throw new AppError(
      ERROR_CODES.INTAKE_PAUSED,
      "Ambulance request intake is temporarily paused. Please call the emergency helpline for assistance.",
      409,
    );
  }
  if (mode === "legacy") {
    throw new AppError(
      ERROR_CODES.CLIENT_UPGRADE_REQUIRED,
      "V2 ambulance request intake is not enabled yet.",
      409,
    );
  }
}
