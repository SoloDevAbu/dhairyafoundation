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
  kind: "password" | "otp-send" | "otp-verify" | "signup" | "password-update"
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
  if (code === "same_password") {
    return "Choose a new password that is different from your old one."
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
    case "password-update":
      return "We could not save your new password. Please try again."
    case "signup":
      return "We could not create your account. Please check your details and try again."
  }
}

const NETWORK_ERROR =
  "We couldn't reach the server. Check your internet connection and try again."

const toE164 = (tenDigits: string) => `+91${tenDigits}`

export type SessionContextResult =
  { status: "ok"; context: SessionContext } | { status: "error" }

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
    await supabase.auth.signOut({ scope: "local" })
    return "We couldn't load your account. Please try again."
  }
  if (result.context.account_status !== "active") {
    await supabase.auth.signOut({ scope: "global" })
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
  { ok: true; needsEmailConfirmation: boolean } | { ok: false; error: string }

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

/**
 * Forgot password, step 1: emails a 6-digit code. The answer is the same
 * whether or not the email has an account, so a send failure (which Supabase
 * only reports for real accounts) is not shown.
 */
export async function requestPasswordReset(email: string): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email)
    if (error?.name === "AuthRetryableFetchError" && !error.status) {
      return { ok: false, error: NETWORK_ERROR }
    }
    // The per-IP limit applies to every email, so it reveals nothing.
    if (error?.code === "over_request_rate_limit") {
      return { ok: false, error: authErrorMessage(error, "otp-send") }
    }
    if (error && __DEV__) {
      console.warn("Password reset email failed", error.code, error.status)
    }
    return { ok: true }
  } catch {
    return { ok: false, error: NETWORK_ERROR }
  }
}

export type ResetPasswordResult =
  | { ok: true }
  /** `codeAccepted`: the code is used up, only the password needs a retry. */
  | { ok: false; error: string; codeAccepted?: boolean }

/**
 * Forgot password, step 2: checks the emailed code, which signs the user in,
 * then saves the new password and signs out other devices.
 */
export async function resetPassword(input: {
  email: string
  otp: string
  password: string
  codeAccepted: boolean
}): Promise<ResetPasswordResult> {
  let codeAccepted = input.codeAccepted
  try {
    if (!codeAccepted) {
      const { error } = await supabase.auth.verifyOtp({
        email: input.email,
        token: input.otp,
        type: "recovery",
      })
      if (error)
        return { ok: false, error: authErrorMessage(error, "otp-verify") }
      const blocked = await blockInactiveAccount()
      if (blocked) return { ok: false, error: blocked }
      codeAccepted = true
    }
    const { error } = await supabase.auth.updateUser({
      password: input.password,
    })
    if (error) {
      return {
        ok: false,
        error: authErrorMessage(error, "password-update"),
        codeAccepted,
      }
    }
    // The password is already changed, so a failure here must not block.
    await supabase.auth.signOut({ scope: "others" })
    return { ok: true }
  } catch {
    return { ok: false, error: NETWORK_ERROR, codeAccepted }
  }
}

/** Signs out this phone only. Works offline too. */
export async function signOut(): Promise<void> {
  await supabase.auth.signOut({ scope: "local" })
}

/**
 * Signs out every phone and browser, for a lost phone. This phone is signed
 * out either way; `false` means the others could not be reached.
 */
export async function signOutAllDevices(): Promise<boolean> {
  try {
    const { error } = await supabase.auth.signOut({ scope: "global" })
    if (!error) return true
  } catch {
    // Offline: still sign out this phone below.
  }
  await signOut()
  return false
}
