"use server"

import { redirect } from "next/navigation"
import {
  emailLoginSchema,
  otpRequestSchema,
  otpVerifySchema,
  passwordResetRequestSchema,
  passwordResetSchema,
  sessionContextSchema,
  signupIdentitySchema,
} from "@workspace/shared"

import { getErrorMessage } from "@/lib/api/error-messages"
import { parseRpcError } from "@/lib/api/rpc-error"
import { createClient } from "@/lib/supabase/server"

import { authErrorMessage } from "./auth-errors"
import { safeNextPath } from "./safe-redirect"

export type AuthActionResult = { error: string } | { ok: true }

const toE164 = (tenDigits: string) => `+91${tenDigits}`

type ServerClient = Awaited<ReturnType<typeof createClient>>

/**
 * After a successful sign-in: block inactive accounts (signed out again, with
 * the reason) and return the error text, or `null` when the user may continue.
 */
async function checkSignedInAccount(
  supabase: ServerClient
): Promise<string | null> {
  const { data, error } = await supabase.rpc("get_my_session_context")
  if (error) {
    await supabase.auth.signOut({ scope: "local" })
    const code = parseRpcError(error)?.code
    return code === "NOT_FOUND"
      ? "We could not find your profile. Please call our helpline."
      : getErrorMessage(code ?? "INTERNAL_ERROR")
  }

  const parsed = sessionContextSchema.safeParse(data)
  if (!parsed.success) {
    await supabase.auth.signOut({ scope: "local" })
    return getErrorMessage("INTERNAL_ERROR")
  }

  const { profile } = parsed.data
  if (profile.account_status !== "active") {
    await supabase.auth.signOut({ scope: "global" })
    const reason = profile.status_reason?.trim()
    return reason
      ? `${getErrorMessage("ACCOUNT_SUSPENDED")} Reason: ${reason}`
      : getErrorMessage("ACCOUNT_SUSPENDED")
  }
  return null
}

/** Public sign-in with email + password. Redirects on success. */
export async function signInWithEmail(
  input: { email: string; password: string },
  next?: string
): Promise<AuthActionResult> {
  const parsed = emailLoginSchema.safeParse(input)
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { error: authErrorMessage(error, "password") }

  const blocked = await checkSignedInAccount(supabase)
  if (blocked) return { error: blocked }

  redirect(safeNextPath(next))
}

/** Sends a sign-in OTP to an Indian mobile (`+91…`). */
export async function requestPhoneOtp(input: {
  phone: string
  fullName?: string
}): Promise<AuthActionResult> {
  const parsed = otpRequestSchema.safeParse({ phone: input.phone })
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const fullName = input.fullName?.trim()
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    phone: toE164(parsed.data.phone),
    // New numbers get an account; the name feeds `handle_new_user()`.
    options: fullName ? { data: { full_name: fullName } } : undefined,
  })
  if (error) return { error: authErrorMessage(error, "otp-send") }
  return { ok: true }
}

/** Verifies the SMS OTP and signs in. Redirects on success. */
export async function verifyPhoneOtp(
  input: { phone: string; otp: string },
  next?: string
): Promise<AuthActionResult> {
  const parsed = otpVerifySchema.safeParse(input)
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({
    phone: toE164(parsed.data.phone),
    token: parsed.data.otp,
    type: "sms",
  })
  if (error) return { error: authErrorMessage(error, "otp-verify") }

  const blocked = await checkSignedInAccount(supabase)
  if (blocked) return { error: blocked }

  redirect(safeNextPath(next))
}

export type SignUpResult =
  | { error: string }
  /** Supabase requires email confirmation: no session yet. */
  | { status: "confirm-email" }

const signUpSchema = signupIdentitySchema.omit({ phone: true })

/**
 * Public email sign-up. `handle_new_user()` creates the profile from
 * `full_name`; `blood_alert_opt_in` keeps its backend default (`true`), which
 * the consent step asks for. Redirects to the home page when Supabase signs
 * the user in straight away.
 */
export async function signUpWithEmail(input: {
  fullName: string
  email: string
  password: string
}): Promise<SignUpResult> {
  const parsed = signUpSchema.safeParse(input)
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const { fullName, email, password } = parsed.data
  const supabase = await createClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  })
  if (error) return { error: authErrorMessage(error, "signup") }

  if (!data.session) return { status: "confirm-email" }

  const blocked = await checkSignedInAccount(supabase)
  if (blocked) return { error: blocked }
  redirect("/")
}

/**
 * Forgot password, step 1: emails a 6-digit code. The answer is the same
 * whether or not the email has an account, so a send failure (which Supabase
 * only reports for real accounts) is logged here and not shown.
 */
export async function requestPasswordReset(input: {
  email: string
}): Promise<AuthActionResult> {
  const parsed = passwordResetRequestSchema.safeParse(input)
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email)
  // The per-IP limit applies to every email, so it reveals nothing.
  if (error?.code === "over_request_rate_limit") {
    return { error: authErrorMessage(error, "otp-send") }
  }
  if (error) {
    console.error("Password reset email failed", {
      code: error.code,
      status: error.status,
    })
  }
  return { ok: true }
}

export type ResetPasswordResult = {
  error: string
  /** The code was accepted (and used up): only the password needs a retry. */
  codeAccepted?: boolean
}

/**
 * Forgot password, step 2: checks the emailed code, which signs the user in,
 * then saves the new password and signs out other devices. Redirects on
 * success.
 */
export async function resetPassword(
  input: {
    email: string
    otp: string
    password: string
    confirmPassword: string
    codeAccepted?: boolean
  },
  next?: string
): Promise<ResetPasswordResult> {
  const request = passwordResetRequestSchema.safeParse(input)
  const parsed = passwordResetSchema.safeParse(input)
  if (!request.success || !parsed.success) {
    return { error: getErrorMessage("VALIDATION_ERROR") }
  }
  const { email } = request.data

  const supabase = await createClient()
  if (input.codeAccepted) {
    // Retry after the code was used: the session must be for the same email.
    const { data } = await supabase.auth.getUser()
    if (data.user?.email?.toLowerCase() !== email.toLowerCase()) {
      return { error: authErrorMessage({}, "otp-verify") }
    }
  } else {
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: parsed.data.otp,
      type: "recovery",
    })
    if (error) return { error: authErrorMessage(error, "otp-verify") }
  }

  const blocked = await checkSignedInAccount(supabase)
  if (blocked) return { error: blocked }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  })
  if (error) {
    return {
      error: authErrorMessage(error, "password-update"),
      codeAccepted: true,
    }
  }

  // The password is already changed, so a failure here must not block.
  await supabase.auth.signOut({ scope: "others" })
  redirect(safeNextPath(next))
}

/**
 * Admin portal sign-in. Only an active account with `profiles.role = 'admin'`
 * stays signed in; anyone else is signed out again with one generic message.
 */
export async function signInAdmin(input: {
  email: string
  password: string
}): Promise<AuthActionResult> {
  const parsed = emailLoginSchema.safeParse(input)
  if (!parsed.success) return { error: getErrorMessage("VALIDATION_ERROR") }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) return { error: authErrorMessage(error, "password") }

  const { data } = await supabase.rpc("get_my_session_context")
  const context = sessionContextSchema.safeParse(data)
  if (
    !context.success ||
    context.data.role !== "admin" ||
    context.data.account_status !== "active"
  ) {
    await supabase.auth.signOut({ scope: "local" })
    return { error: "This account cannot open the admin portal." }
  }

  redirect("/admin")
}

/**
 * Signs out on the server (clears the session cookie). `this-device` leaves
 * the person's other devices signed in; `all-devices` is for a lost phone.
 */
export async function signOut(
  redirectTo: "/" | "/admin/login",
  where: "this-device" | "all-devices"
) {
  const supabase = await createClient()
  if (where === "all-devices") {
    const { error } = await supabase.auth.signOut({ scope: "global" })
    if (error) {
      await supabase.auth.signOut({ scope: "local" })
      redirect("/login?error=signout")
    }
  } else {
    await supabase.auth.signOut({ scope: "local" })
  }
  redirect(redirectTo === "/admin/login" ? "/admin/login" : "/")
}
