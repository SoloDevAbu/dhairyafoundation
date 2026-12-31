import {
  donorPersonalSchema,
  emailLoginSchema,
} from "@workspace/shared/schemas"

import type { Role } from "@/features/auth/role-picker"

/** Single-city operation: city is pre-filled but editable. */
export const DEFAULT_CITY = "Yavatmal"

/**
 * Create Account (email + password, same account as the website).
 * Phone OTP sign-up returns once SMS is set up (`PHONE_OTP_ENABLED`).
 * Blood donor details are collected on the website (W-ADR-004); driver
 * vehicle and licence details are collected in the driver application.
 */
export type RegisterValues = {
  role: Role
  fullName: string
  email: string
  password: string
  terms: boolean
}

export type RegisterErrors = Partial<Record<keyof RegisterValues, string>>

const first = (r: {
  success: boolean
  error?: { issues: { message: string }[] }
}) => (r.success ? undefined : r.error?.issues[0]?.message)

export function validateRegister(v: RegisterValues): RegisterErrors {
  const e: RegisterErrors = {
    fullName: first(donorPersonalSchema.shape.fullName.safeParse(v.fullName)),
    email: first(emailLoginSchema.shape.email.safeParse(v.email.trim())),
    password: first(emailLoginSchema.shape.password.safeParse(v.password)),
    terms: v.terms ? undefined : "Please accept the terms to continue.",
  }
  for (const k of Object.keys(e) as (keyof RegisterErrors)[]) {
    if (!e[k]) delete e[k]
  }
  return e
}
