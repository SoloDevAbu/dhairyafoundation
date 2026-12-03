import { z } from "zod"

import { indianMobileSchema } from "./blood-request"

export const OTP_LENGTH = 6
/** Seconds before a new OTP can be requested. */
export const OTP_RESEND_SECONDS = 30

export const otpRequestSchema = z.object({
  phone: indianMobileSchema,
})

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

export type OtpRequest = z.infer<typeof otpRequestSchema>
export type OtpVerify = z.infer<typeof otpVerifySchema>
export type EmailLogin = z.infer<typeof emailLoginSchema>
