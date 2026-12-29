import { getErrorMessage } from "@/lib/api/error-messages"

/** The part of a Supabase `AuthError` this mapper needs. */
export interface AuthErrorLike {
  code?: string
  status?: number
  message?: string
}

/**
 * Friendly text for a Supabase Auth error. Never says whether an email or
 * phone is registered, and never repeats the raw provider message.
 */
export function authErrorMessage(
  error: AuthErrorLike,
  kind: "password" | "otp-send" | "otp-verify" | "signup" | "password-update"
): string {
  const code = error.code ?? ""

  if (error.status === 429 || code.startsWith("over_")) {
    return getErrorMessage("RATE_LIMIT_EXCEEDED")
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
