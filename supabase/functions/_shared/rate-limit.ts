import type { SupabaseClient } from "@supabase/supabase-js";
import { getOptionalEnv } from "./env.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError, parsePgError } from "./errors.ts";

export interface RateLimitCheckInput {
  scope: string;
  identifier: string;
  maxRequests: number;
  windowSeconds: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  current_count: number;
  limit: number;
  retry_after_seconds: number;
}

/**
 * Extracts a client IP address from standard proxy/CDN headers.
 */
export function extractClientIp(req: Request): string {
  const cfIp = req.headers.get("CF-Connecting-IP")?.trim();
  if (cfIp) {
    return cfIp;
  }

  const xForwardedFor = req.headers.get("X-Forwarded-For")?.trim();
  if (xForwardedFor) {
    const firstIp = xForwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const xRealIp = req.headers.get("X-Real-IP")?.trim();
  if (xRealIp) {
    return xRealIp;
  }

  return "unknown";
}

/**
 * Computes a deterministic SHA-256 hex digest of a rate-limit identifier
 * (e.g., IP address or phone number) so raw PII is never persisted in `rate_limits`.
 */
export async function hashRateLimitIdentifier(value: string): Promise<string> {
  const normalized = value.trim().toLowerCase();
  const data = new TextEncoder().encode(normalized);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Enforces a fixed-window PostgreSQL rate limit via `public.check_and_increment_rate_limit`.
 * Throws `429 RATE_LIMIT_EXCEEDED` with `details.retry_after_seconds` when exhausted.
 */
export async function enforceRateLimit(
  serviceClient: SupabaseClient,
  input: RateLimitCheckInput,
): Promise<RateLimitCheckResult> {
  const hashed = await hashRateLimitIdentifier(input.identifier);
  const bucketKey = `${input.scope}:${hashed}`;

  const { data, error } = await serviceClient.rpc(
    "check_and_increment_rate_limit",
    {
      p_bucket_key: bucketKey,
      p_window_seconds: input.windowSeconds,
      p_max_requests: input.maxRequests,
    },
  );

  if (error) {
    throw parsePgError(error);
  }

  const result = data as RateLimitCheckResult | null;
  if (!result || typeof result.allowed !== "boolean") {
    throw new AppError(
      ERROR_CODES.INTERNAL_ERROR,
      "Invalid rate limiter response.",
      500,
    );
  }

  if (!result.allowed) {
    throw new AppError(
      ERROR_CODES.RATE_LIMIT_EXCEEDED,
      "Rate limit exceeded. Please try again later.",
      429,
      { retry_after_seconds: result.retry_after_seconds },
    );
  }

  return result;
}

/**
 * Enforces a per-user PostgreSQL rate limit on authenticated mutation Edge
 * Functions (600s window, default max 30, overridable via `AUTH_MUTATION_RATE_LIMIT_MAX`).
 */
export async function enforceAuthMutationRateLimit(
  serviceClient: SupabaseClient,
  scope: string,
  userId: string,
): Promise<RateLimitCheckResult> {
  const parsedMax = Number(getOptionalEnv("AUTH_MUTATION_RATE_LIMIT_MAX", "30"));
  const maxRequests = Number.isFinite(parsedMax) && parsedMax > 0
    ? Math.floor(parsedMax)
    : 30;

  return await enforceRateLimit(serviceClient, {
    scope,
    identifier: userId,
    maxRequests,
    windowSeconds: 600,
  });
}
