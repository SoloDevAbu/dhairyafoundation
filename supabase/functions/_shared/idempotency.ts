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

const IN_FLIGHT_POLL_ATTEMPTS = 25;
const IN_FLIGHT_POLL_INTERVAL_MS = 100;
const MAX_RESERVATION_ATTEMPTS = 5;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
 * Enforces race-safe idempotent execution backed by `public.idempotency_keys`.
 * Reserves the `(actor_id, scope, idempotency_key)` slot BEFORE executing side
 * effects so concurrent retries cannot execute duplicate mutations.
 */
export async function withIdempotency<T>(
  serviceClient: SupabaseClient,
  options: IdempotencyOptions<T>,
): Promise<IdempotencyResult<T>> {
  const requestHash = await computeRequestHash(options.payload);

  for (let attempt = 0; attempt < MAX_RESERVATION_ATTEMPTS; attempt++) {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const { data: inserted, error: insertErr } = await serviceClient
      .from("idempotency_keys")
      .insert({
        actor_id: options.actorId,
        scope: options.scope,
        idempotency_key: options.key,
        request_hash: requestHash,
        response_status: null,
        response_body: null,
        expires_at: expiresAt,
      })
      .select("id")
      .single();

    if (!insertErr && inserted) {
      const reservationId = (inserted as { id: string }).id;
      let executed: { status: number; data: T };

      try {
        executed = await options.execute();
      } catch (err) {
        await serviceClient
          .from("idempotency_keys")
          .delete()
          .eq("id", reservationId);
        throw err;
      }

      const { error: updateErr } = await serviceClient
        .from("idempotency_keys")
        .update({
          response_status: executed.status,
          response_body: executed.data,
        })
        .eq("id", reservationId);

      if (updateErr) {
        throw parsePgError(updateErr);
      }

      return {
        replayed: false,
        status: executed.status,
        data: executed.data,
      };
    }

    if ((insertErr as { code?: string } | null)?.code !== "23505") {
      throw parsePgError(insertErr);
    }

    const existing = await lookupIdempotencyRow(
      serviceClient,
      options.actorId,
      options.scope,
      options.key,
    );

    if (!existing) {
      continue;
    }

    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      const { error: deleteErr } = await serviceClient
        .from("idempotency_keys")
        .delete()
        .eq("id", existing.id);

      if (deleteErr) {
        throw parsePgError(deleteErr);
      }
      continue;
    }

    if (existing.request_hash !== requestHash) {
      throw new AppError(
        ERROR_CODES.IDEMPOTENCY_CONFLICT,
        "Idempotency-Key was already used with a different request payload.",
        409,
      );
    }

    if (existing.response_status !== null) {
      return {
        replayed: true,
        status: existing.response_status,
        data: existing.response_body as T,
      };
    }

    // Another identical request is currently executing; wait briefly for completion.
    let shouldRetryReservation = false;
    for (let poll = 0; poll < IN_FLIGHT_POLL_ATTEMPTS; poll++) {
      await sleep(IN_FLIGHT_POLL_INTERVAL_MS);

      const current = await lookupIdempotencyRow(
        serviceClient,
        options.actorId,
        options.scope,
        options.key,
      );

      if (!current) {
        shouldRetryReservation = true;
        break;
      }

      if (current.request_hash !== requestHash) {
        throw new AppError(
          ERROR_CODES.IDEMPOTENCY_CONFLICT,
          "Idempotency-Key was already used with a different request payload.",
          409,
        );
      }

      if (current.response_status !== null) {
        return {
          replayed: true,
          status: current.response_status,
          data: current.response_body as T,
        };
      }
    }

    if (!shouldRetryReservation) {
      throw new AppError(
        ERROR_CODES.CONFLICT,
        "A request with this Idempotency-Key is already in progress. Please retry shortly.",
        409,
      );
    }
  }

  throw new AppError(
    ERROR_CODES.CONFLICT,
    "Unable to acquire idempotency reservation due to concurrent retries. Please retry.",
    409,
  );
}
