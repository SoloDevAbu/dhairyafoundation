import { z } from "zod"

import { indianMobileSchema } from "./blood-request"

export const OTP_LENGTH = 6
/** Seconds before a new OTP can be requested. */
export const OTP_RESEND_SECONDS = 30

export const otpRequestSchema = z.object({
  phone: indianMobileSchema,
})

/**
 * Seconds before another password reset email can be requested. Supabase Auth
 * allows one email per user every 60 seconds.
 */
export const EMAIL_CODE_RESEND_SECONDS = 60

export const otpVerifySchema = z.object({
  phone: indianMobileSchema,
  otp: z
    .string()
    .trim()
    .regex(
      new RegExp(`^\\d{${OTP_LENGTH}}$`),
      `Enter the ${OTP_LENGTH}-digit code sent to your mobile.`
    ),
})

export const emailLoginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
})

/** Forgot password, step 1: where to send the code. */
export const passwordResetRequestSchema = z.object({
  email: z.string().trim().pipe(emailLoginSchema.shape.email),
})

/** Forgot password, step 2: the emailed code and the new password. */
export const passwordResetSchema = z
  .object({
    otp: z
      .string()
      .trim()
      .regex(
        new RegExp(`^\\d{${OTP_LENGTH}}$`),
        `Enter the ${OTP_LENGTH}-digit code sent to your email.`
      ),
    // Supabase Auth rejects passwords longer than 72 characters.
    password: emailLoginSchema.shape.password.max(
      72,
      "Password must be at most 72 characters."
    ),
    confirmPassword: z.string().min(1, "Enter the new password again."),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "The two passwords do not match.",
  })

export type OtpRequest = z.infer<typeof otpRequestSchema>
export type OtpVerify = z.infer<typeof otpVerifySchema>
export type EmailLogin = z.infer<typeof emailLoginSchema>
export type PasswordReset = z.infer<typeof passwordResetSchema>
