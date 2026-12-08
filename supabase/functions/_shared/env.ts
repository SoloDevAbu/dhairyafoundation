import { ERROR_CODES } from "./error-codes.ts";
import { AppError } from "./errors.ts";

export type AppEnv = "local" | "staging" | "production";

const VALID_APP_ENVS: ReadonlySet<string> = new Set([
  "local",
  "staging",
  "production",
]);

/**
 * Reads a required environment variable or throws `INTERNAL_ERROR`.
 */
export function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) {
    throw new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      `Missing required server configuration: ${name}`,
      500,
    );
  }
  return value;
}

/**
 * Reads an optional environment variable with a default fallback.
 */
export function getOptionalEnv(name: string, fallback: string): string {
  const value = Deno.env.get(name)?.trim();
  return value && value.length > 0 ? value : fallback;
}

/**
 * Resolves the active deployment environment (`local` | `staging` | `production`).
 */
export function getAppEnv(): AppEnv {
  const raw = getOptionalEnv("APP_ENV", "local").toLowerCase();
  if (!VALID_APP_ENVS.has(raw)) {
    throw new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      "Invalid APP_ENV server configuration.",
      500,
    );
  }
  return raw as AppEnv;
}

/**
 * Turnstile verification bypass is permitted ONLY when `APP_ENV=local` AND
 * `TURNSTILE_BYPASS=true`. Staging and production ALWAYS enforce verification.
 */
export function isTurnstileBypassEnabled(): boolean {
  const appEnv = getAppEnv();
  if (appEnv !== "local") {
    return false;
  }
  return getOptionalEnv("TURNSTILE_BYPASS", "false").toLowerCase() === "true";
}
