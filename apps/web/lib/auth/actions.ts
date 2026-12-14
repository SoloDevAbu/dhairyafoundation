"use server"

import { redirect } from "next/navigation"
import {
  emailLoginSchema,
  otpRequestSchema,
  otpVerifySchema,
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
    await supabase.auth.signOut()
    const code = parseRpcError(error)?.code
    return code === "NOT_FOUND"
      ? "We could not find your profile. Please call our helpline."
      : getErrorMessage(code ?? "INTERNAL_ERROR")
  }

  const parsed = sessionContextSchema.safeParse(data)
  if (!parsed.success) {
    await supabase.auth.signOut()
    return getErrorMessage("INTERNAL_ERROR")
  }

  const { profile } = parsed.data
  if (profile.account_status !== "active") {
    await supabase.auth.signOut()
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
    await supabase.auth.signOut()
    return { error: "This account cannot open the admin portal." }
  }

  redirect("/admin")
}

/** Signs out on the server (clears the session cookie) and goes home. */
export async function signOut(redirectTo: "/" | "/admin/login" = "/") {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect(redirectTo)
}
