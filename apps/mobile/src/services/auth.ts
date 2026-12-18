import {
  type SessionContext,
  sessionContextSchema,
} from "@workspace/shared/schemas"

import { supabase } from "@/services/supabase"

/**
 * Phone OTP sign-in is off in the Supabase project until an SMS provider is
 * set up. Flip this to `true` then: the OTP screens already call Supabase.
 */
export const PHONE_OTP_ENABLED = false

export type AuthResult = { ok: true } | { ok: false; error: string }

/** The part of a Supabase `AuthError` the mapper needs. */
type AuthErrorLike = { code?: string; status?: number }

/**
 * Friendly text for a Supabase Auth error (same wording as the website).
 * Never says whether an email or phone is registered.
 */
export function authErrorMessage(
  error: AuthErrorLike,
  kind: "password" | "otp-send" | "otp-verify" | "signup"
): string {
  const code = error.code ?? ""
  if (error.status === 429 || code.startsWith("over_")) {
    return "Too many attempts. Please wait a minute and try again."
  }
  if (code === "email_not_confirmed") {
    return "Please confirm your email first. Check your inbox for the link."
  }
  if (
    code === "phone_provider_disabled" ||
    code === "sms_send_failed" ||
    code === "otp_disabled"
  ) {
    return "Mobile OTP sign-in is not available right now. Please use email and password."
  }
  if (code === "weak_password") {
    return "Choose a stronger password (at least 8 characters, mixing letters and numbers)."
  }
  if (code === "signup_disabled" || code === "email_provider_disabled") {
    return "New sign-ups are paused right now. Please try again later."
  }
  switch (kind) {
    case "password":
      return "Email or password is incorrect."
    case "otp-verify":
      return "That code is wrong or has expired. Request a new one and try again."
    case "otp-send":
      return "We could not send the code. Check the number and try again."
    case "signup":
      return "We could not create your account. Please check your details and try again."
  }
}

const NETWORK_ERROR =
  "We couldn't reach the server. Check your internet connection and try again."

const toE164 = (tenDigits: string) => `+91${tenDigits}`

export type SessionContextResult =
  | { status: "ok"; context: SessionContext }
  | { status: "error" }

/** `get_my_session_context()` for the signed-in user. */
export async function fetchSessionContext(): Promise<SessionContextResult> {
  const { data, error } = await supabase.rpc("get_my_session_context")
  if (error) return { status: "error" }
  const parsed = sessionContextSchema.safeParse(data)
  return parsed.success
    ? { status: "ok", context: parsed.data }
    : { status: "error" }
}

/**
 * Signs out again when the account is suspended or deactivated, and returns
 * the reason to show. `null` means the account may use the app.
 */
async function blockInactiveAccount(): Promise<string | null> {
  const result = await fetchSessionContext()
  if (result.status === "error") {
    await supabase.auth.signOut()
    return "We couldn't load your account. Please try again."
  }
  if (result.context.account_status !== "active") {
    await supabase.auth.signOut()
    const reason = result.context.profile.status_reason
    return `This account is ${result.context.account_status}.${reason ? ` ${reason}` : ""} Please contact the NGO helpline.`
  }
  return null
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) return { ok: false, error: authErrorMessage(error, "password") }
    const blocked = await blockInactiveAccount()
    return blocked ? { ok: false, error: blocked } : { ok: true }
  } catch {
    return { ok: false, error: NETWORK_ERROR }
  }
}

export type SignUpResult =
  | { ok: true; needsEmailConfirmation: boolean }
  | { ok: false; error: string }

/** Email sign-up. `handle_new_user()` creates the profile from `full_name`. */
export async function signUpWithEmail(input: {
  fullName: string
  email: string
  password: string
}): Promise<SignUpResult> {
  try {
    const { data, error } = await supabase.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { full_name: input.fullName } },
    })
    if (error) return { ok: false, error: authErrorMessage(error, "signup") }
    return { ok: true, needsEmailConfirmation: !data.session }
  } catch {
    return { ok: false, error: NETWORK_ERROR }
  }
}

/** Sends a sign-in OTP to a 10-digit Indian mobile. */
export async function requestPhoneOtp(
  phone: string,
  fullName?: string
): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.signInWithOtp({
      phone: toE164(phone),
      options: fullName ? { data: { full_name: fullName } } : undefined,
    })
    return error
      ? { ok: false, error: authErrorMessage(error, "otp-send") }
      : { ok: true }
  } catch {
    return { ok: false, error: NETWORK_ERROR }
  }
}

export async function verifyPhoneOtp(
  phone: string,
  otp: string
): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.verifyOtp({
      phone: toE164(phone),
      token: otp,
      type: "sms",
    })
    if (error)
      return { ok: false, error: authErrorMessage(error, "otp-verify") }
    const blocked = await blockInactiveAccount()
    return blocked ? { ok: false, error: blocked } : { ok: true }
  } catch {
    return { ok: false, error: NETWORK_ERROR }
  }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut()
}
