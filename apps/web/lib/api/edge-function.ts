import {
  ERROR_CODES,
  type ApiErrorResponse,
  type ApiResponse,
  type ErrorCode,
} from "@workspace/shared"

import { getPublicEnv } from "@/lib/env"

import { getErrorMessage } from "./error-messages"

export interface CallEdgeFunctionOptions {
  /** Defaults to `POST`. */
  method?: "GET" | "POST"
  /** Request body (POST only): JSON-serialised, or sent as is when `FormData`. */
  body?: unknown
  /** Signed-in user's access token. Falls back to the anon key. */
  accessToken?: string
  /** Sent as `Idempotency-Key` (see `createIdempotencyKey`). */
  idempotencyKey?: string
  /** Sent as `X-Turnstile-Token` for public forms. */
  turnstileToken?: string
  signal?: AbortSignal
  /** Extra `fetch` options, e.g. `{ cache: "no-store" }` on the server. */
  init?: Omit<RequestInit, "method" | "body" | "headers" | "signal">
}

function errorEnvelope(code: ErrorCode): ApiErrorResponse {
  return {
    ok: false,
    error: { code, message: getErrorMessage(code), request_id: "" },
  }
}

function isEnvelope<T>(value: unknown): value is ApiResponse<T> {
  if (typeof value !== "object" || value === null) return false
  const record = value as Record<string, unknown>
  if (record.ok === true) return "data" in record
  if (record.ok === false) {
    const error = record.error as Record<string, unknown> | undefined
    return typeof error?.code === "string"
  }
  return false
}

/**
 * Calls a Supabase Edge Function and returns its standard envelope
 * (`docs/api-contracts.md` §2). It never throws for API errors: check
 * `result.ok`. Network failures become `EXTERNAL_PROVIDER_ERROR`; a response
 * that is not a valid envelope becomes `INTERNAL_ERROR`.
 */
export async function callEdgeFunction<T>(
  name: string,
  options: CallEdgeFunctionOptions = {}
): Promise<ApiResponse<T>> {
  const { supabaseUrl, supabaseAnonKey } = getPublicEnv()
  const method = options.method ?? "POST"

  const headers: Record<string, string> = {
    apikey: supabaseAnonKey,
    Authorization: `Bearer ${options.accessToken ?? supabaseAnonKey}`,
  }
  const isForm = options.body instanceof FormData
  // FormData sets its own multipart Content-Type with the boundary.
  if (method === "POST" && !isForm) headers["Content-Type"] = "application/json"
  if (options.idempotencyKey)
    headers["Idempotency-Key"] = options.idempotencyKey
  if (options.turnstileToken) {
    headers["X-Turnstile-Token"] = options.turnstileToken
  }

  let response: Response
  try {
    response = await fetch(
      `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/${encodeURIComponent(name)}`,
      {
        ...options.init,
        method,
        headers,
        body:
          method !== "POST" || options.body === undefined
            ? undefined
            : isForm
              ? (options.body as FormData)
              : JSON.stringify(options.body),
        signal: options.signal,
      }
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error
    }
    return errorEnvelope(ERROR_CODES.EXTERNAL_PROVIDER_ERROR)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return errorEnvelope(ERROR_CODES.INTERNAL_ERROR)
  }

  return isEnvelope<T>(payload)
    ? payload
    : errorEnvelope(ERROR_CODES.INTERNAL_ERROR)
}
