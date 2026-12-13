import type { SupabaseClient } from "@supabase/supabase-js";
import { ERROR_CODES } from "./error-codes.ts";
import { AppError, parsePgError } from "./errors.ts";

export interface IdempotencyOptions<T> {
  actorId: string | null;
  scope: string;
  key: string;
  payload: unknown;
  execute: () => Promise<{ status: number; data: T }>;
}

export interface IdempotencyResult<T> {
  replayed: boolean;
  status: number;
  data: T;
}

interface StoredIdempotencyRow {
  id: string;
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  expires_at: string;
}

/**
 * Extracts and validates the required `Idempotency-Key` request header (8..128 chars).
 */
export function requireIdempotencyKey(req: Request): string {
  const raw = req.headers.get("Idempotency-Key")?.trim();
  if (!raw) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Idempotency-Key header is required.",
      400,
    );
  }

  if (raw.length < 8 || raw.length > 128) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Idempotency-Key header must be between 8 and 128 characters.",
      400,
    );
  }

  return raw;
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      item === undefined ? null : canonicalizeValue(item)
    );
  }

  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const normalized: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    const entry = record[key];
    if (entry !== undefined) {
      normalized[key] = canonicalizeValue(entry);
    }
  }
  return normalized;
}

/**
 * Computes a deterministic SHA-256 hex digest over canonicalized JSON.
 */
export async function computeRequestHash(payload: unknown): Promise<string> {
  const canonicalJson = JSON.stringify(canonicalizeValue(payload ?? null));
  const encoded = new TextEncoder().encode(canonicalJson);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function lookupIdempotencyRow(
  serviceClient: SupabaseClient,
  actorId: string | null,
  scope: string,
  key: string,
): Promise<StoredIdempotencyRow | null> {
  let query = serviceClient
    .from("idempotency_keys")
    .select("id, request_hash, response_status, response_body, expires_at")
    .eq("scope", scope)
    .eq("idempotency_key", key);

  query = actorId === null
    ? query.is("actor_id", null)
    : query.eq("actor_id", actorId);

  const { data, error } = await query.maybeSingle();
  if (error) {
    throw parsePgError(error);
  }

  return (data as StoredIdempotencyRow | null) ?? null;
}

/**
 * Enforces idempotent execution backed by `public.idempotency_keys`.
 * Supports both authenticated users (`actorId = uuid`) and anonymous callers (`actorId = null`).
 */
export async function withIdempotency<T>(
  serviceClient: SupabaseClient,
  options: IdempotencyOptions<T>,
): Promise<IdempotencyResult<T>> {
  const requestHash = await computeRequestHash(options.payload);
  const existing = await lookupIdempotencyRow(
    serviceClient,
    options.actorId,
    options.scope,
    options.key,
  );

  if (existing) {
    const isExpired = new Date(existing.expires_at).getTime() <= Date.now();
    if (!isExpired) {
      if (existing.request_hash !== requestHash) {
        throw new AppError(
          ERROR_CODES.IDEMPOTENCY_CONFLICT,
          "Idempotency-Key was already used with a different request payload.",
          409,
        );
      }

      return {
        replayed: true,
        status: existing.response_status ?? 200,
        data: existing.response_body as T,
      };
    }

    const { error: deleteErr } = await serviceClient
      .from("idempotency_keys")
      .delete()
      .eq("id", existing.id);

    if (deleteErr) {
      throw parsePgError(deleteErr);
    }
  }

  const executed = await options.execute();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const { error: insertErr } = await serviceClient
    .from("idempotency_keys")
    .insert({
      actor_id: options.actorId,
      scope: options.scope,
      idempotency_key: options.key,
      request_hash: requestHash,
      response_status: executed.status,
      response_body: executed.data,
      expires_at: expiresAt,
    });

  if (insertErr) {
    if ((insertErr as { code?: string }).code === "23505") {
      const raced = await lookupIdempotencyRow(
        serviceClient,
        options.actorId,
        options.scope,
        options.key,
      );
      if (raced) {
        if (raced.request_hash !== requestHash) {
          throw new AppError(
            ERROR_CODES.IDEMPOTENCY_CONFLICT,
            "Idempotency-Key was already used with a different request payload.",
            409,
          );
        }

        return {
          replayed: true,
          status: raced.response_status ?? executed.status,
          data: raced.response_body as T,
        };
      }
    }

    throw parsePgError(insertErr);
  }

  return {
    replayed: false,
    status: executed.status,
    data: executed.data,
  };
}
