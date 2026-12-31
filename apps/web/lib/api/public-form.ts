import type { ApiErrorResponse } from "@workspace/shared"

import { createClient } from "@/lib/supabase/client"

import { getErrorMessage } from "./error-messages"

interface Issue {
  readonly path: readonly PropertyKey[]
  readonly message: string
}

/** Plain-language messages for fields whose schema messages are technical. */
export const FRIENDLY_FIELD_ERRORS: Record<string, string> = {
  blood_group: "Please choose the blood group.",
  phone: "Enter a valid 10-digit mobile number.",
  requester_phone: "Enter a valid 10-digit mobile number.",
  email: "Enter a valid email address.",
}

/** Zod / schema wording that is not meant for the public. */
const TECHNICAL_MESSAGE =
  /E\.164|invalid option|expected|must be a valid email/i

/**
 * First message per top-level field from Zod issues, e.g. for
 * `schema.safeParse(...).error.issues`. Technical messages are replaced by
 * `FRIENDLY_FIELD_ERRORS`.
 */
export function issuesToFieldErrors<K extends string>(
  issues: readonly Issue[]
): Partial<Record<K, string>> {
  const errors: Partial<Record<K, string>> = {}
  for (const issue of issues) {
    const field = String(issue.path[0] ?? "_root")
    const friendly = TECHNICAL_MESSAGE.test(issue.message)
      ? FRIENDLY_FIELD_ERRORS[field]
      : undefined
    errors[field as K] ??= friendly ?? issue.message
  }
  return errors
}

/**
 * Field errors from a backend `VALIDATION_ERROR` envelope
 * (`details.field_errors: Record<field, string[]>`).
 */
export function serverFieldErrors<K extends string>(
  response: ApiErrorResponse
): Partial<Record<K, string>> {
  const raw = response.error.details?.field_errors
  if (typeof raw !== "object" || raw === null) return {}
  const errors: Partial<Record<K, string>> = {}
  for (const [path, messages] of Object.entries(raw)) {
    const key = path.split(".")[0] as K
    const first = Array.isArray(messages) ? messages[0] : undefined
    if (typeof first === "string") errors[key] ??= first
  }
  return errors
}

/** Friendly message for a failed public form submission. */
export function publicFormError(response: ApiErrorResponse): string {
  return getErrorMessage(response.error.code)
}

/**
 * Access token of the signed-in visitor, if any. Public forms send it so the
 * backend links the row to the account; anonymous visitors get `undefined`.
 */
export async function getBrowserAccessToken(): Promise<string | undefined> {
  try {
    const { data } = await createClient().auth.getSession()
    return data.session?.access_token ?? undefined
  } catch {
    return undefined
  }
}
