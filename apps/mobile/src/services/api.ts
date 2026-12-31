import { FunctionsHttpError } from "@supabase/supabase-js"
import type { Database } from "@workspace/shared/types"

import { supabase } from "@/services/supabase"

/** Every backend call in the app returns this, and never throws. */
export type ApiFailure = { ok: false; code: string; message: string }
export type ApiResult<T> = { ok: true; data: T } | ApiFailure

const MESSAGES: Record<string, string> = {
  NETWORK: "We couldn't reach the server. Check your internet and try again.",
  AUTH_REQUIRED: "Please sign in again to continue.",
  ACCOUNT_SUSPENDED: "Your account is not active. Please call the helpline.",
  RATE_LIMIT_EXCEEDED:
    "Too many tries. Please wait a few minutes, or call the helpline.",
  INTAKE_PAUSED:
    "Online ambulance requests are paused right now. Please call the helpline.",
  CLIENT_UPGRADE_REQUIRED:
    "Ambulance requests from this app are not open yet. Please call the helpline.",
  UNSUPPORTED_PICKUP:
    "We do not serve this pickup area yet. Call the helpline and we will help you.",
  AMBIGUOUS_CITY:
    "This pickup is on the border of two cities. Please move the pickup a little.",
  REQUEST_ALREADY_OPEN:
    "You already have an open request. Finish or cancel it first.",
  REQUEST_CLOSED: "This request is closed. Please start a new one.",
  REQUEST_EXPIRED: "Time is up for this request. Please start a new one.",
  RESPONSE_UNAVAILABLE:
    "This driver is no longer available. Please choose another driver.",
  SLOT_UNAVAILABLE: "That time was just taken. Please choose another time.",
  STALE_REVISION: "This was changed somewhere else. Please check and try again.",
  RATE_CHANGED: "Your rate has changed. Check the new quote and accept again.",
  INVALID_RATE: "Please enter a valid rate per km.",
  COMMISSION_DUES_LIMIT_REACHED:
    "Pay your NGO commission dues to get new requests.",
  DRIVER_INELIGIBLE:
    "You can't receive requests yet. See what is pending on the Today tab.",
  RIDER_NOT_APPROVED: "Only approved drivers can do this.",
  RIDER_LOCATION_STALE:
    "We need your current location. Turn on GPS and try again.",
  RIDER_ALREADY_BUSY: "Finish your live journey first.",
  ACTIVE_BOOKING_EXISTS: "Finish your live journey first.",
  SCHEDULE_CONFLICT: "You have a booked journey at that time.",
  FORBIDDEN: "You are not allowed to do this. Please call the helpline.",
}

const FALLBACK = "Something went wrong. Please try again, or call the helpline."

/** Codes whose server text is written for people and says exactly what to fix. */
const SHOW_SERVER_TEXT = new Set([
  "VALIDATION_ERROR",
  "CONFLICT",
  "INVALID_STATE_TRANSITION",
  "INVALID_SCHEDULE",
])

function failure(code: string, serverText?: string): ApiFailure {
  const message =
    MESSAGES[code] ??
    (serverText && SHOW_SERVER_TEXT.has(code) ? serverText : FALLBACK)
  return { ok: false, code, message }
}

/** Failure for a PostgREST / RPC error: `[CODE] text` from the database. */
export function pgFailure(error: { message: string; code?: string }): ApiFailure {
  const match = /^\[([A-Z0-9_]+)\]\s*(.*)$/s.exec(error.message.trim())
  if (match) return failure(match[1]!, match[2])
  // PostgREST always sets a code; without one the request never got there.
  return failure(error.code ? "INTERNAL_ERROR" : "NETWORK")
}

type Functions = Database["public"]["Functions"]

/** Calls a database function as the signed-in user. */
export async function callRpc<T>(
  name: keyof Functions & string,
  args: Record<string, unknown> = {}
): Promise<ApiResult<T>> {
  try {
    const { data, error } = await supabase.rpc(name as never, args as never)
    if (error) return pgFailure(error)
    return { ok: true, data: data as T }
  } catch {
    return failure("NETWORK")
  }
}

/** Calls an Edge Function as the signed-in user and unwraps `{ data }`. */
export async function callFunction<T>(
  name: string,
  body: Record<string, unknown> | ArrayBuffer,
  idempotencyKey?: string,
  headers: Record<string, string> = {}
): Promise<ApiResult<T>> {
  try {
    const { data, error } = await supabase.functions.invoke(name, {
      body,
      headers: {
        ...headers,
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
    })
    if (!error) return { ok: true, data: (data as { data: T }).data }
    if (error instanceof FunctionsHttpError) {
      const payload = (await error.context.json().catch(() => null)) as {
        error?: { code?: string; message?: string }
      } | null
      return failure(
        payload?.error?.code ?? "INTERNAL_ERROR",
        payload?.error?.message
      )
    }
    return failure("NETWORK")
  } catch {
    return failure("NETWORK")
  }
}

/** Random v4 UUID (only a retry key, not a secret). */
function newKey() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16)
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16)
  })
}

const openKeys = new Map<string, string>()

/**
 * One retry key per submission: when the answer is lost (network / server
 * error), trying the same thing again sends the same key, so the server never
 * does it twice. `signature` must describe the whole submission.
 */
export async function submitOnce<T>(
  signature: string,
  run: (key: string) => Promise<ApiResult<T>>
): Promise<ApiResult<T>> {
  const key = openKeys.get(signature) ?? newKey()
  openKeys.set(signature, key)
  const result = await run(key)
  const unsure =
    !result.ok && (result.code === "NETWORK" || result.code === "INTERNAL_ERROR")
  if (!unsure) openKeys.delete(signature)
  return result
}
