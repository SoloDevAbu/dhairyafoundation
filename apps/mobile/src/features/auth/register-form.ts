import { BLOOD_GROUPS, type BloodGroup } from "@workspace/shared/constants"
import {
  donorBloodSchema,
  donorPersonalSchema,
  emailLoginSchema,
  otpRequestSchema,
} from "@workspace/shared/schemas"

import type { Role } from "@/features/auth/role-picker"

/** Single-city operation: city is pre-filled but editable. */
export const DEFAULT_CITY = "Yavatmal"

export {
  AMBULANCE_TYPE_LABELS,
  AMBULANCE_TYPES,
  type AmbulanceType,
} from "@/features/ambulance/ambulance-types"
import type { AmbulanceType } from "@/features/ambulance/ambulance-types"

export { BLOOD_GROUPS, type BloodGroup }

export type RegisterValues = {
  role: Role
  fullName: string
  phone: string
  email: string
  password: string
  city: string
  area: string
  bloodGroup?: BloodGroup
  vehicleNumber: string
  vehicleType?: AmbulanceType
  licenceNumber: string
  terms: boolean
}

export type RegisterErrors = Partial<Record<keyof RegisterValues, string>>

// Indian formats, spaces/dashes ignored: MH29AB1234 and MH2920110012345.
const VEHICLE_RE = /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/
const LICENCE_RE = /^[A-Z]{2}\d{13}$/
export const compact = (s: string) => s.replace(/[\s-]/g, "").toUpperCase()

const first = (r: {
  success: boolean
  error?: { issues: { message: string }[] }
}) => (r.success ? undefined : r.error?.issues[0]?.message)

/** Mock-phase validation using the shared schemas where they exist. */
export function validateRegister(v: RegisterValues): RegisterErrors {
  const e: RegisterErrors = {
    fullName: first(donorPersonalSchema.shape.fullName.safeParse(v.fullName)),
    phone: first(otpRequestSchema.shape.phone.safeParse(v.phone)),
    email: first(emailLoginSchema.shape.email.safeParse(v.email.trim())),
    password: first(emailLoginSchema.shape.password.safeParse(v.password)),
    city: first(donorBloodSchema.shape.city.safeParse(v.city)),
    area: first(donorBloodSchema.shape.area.safeParse(v.area)),
    terms: v.terms ? undefined : "Please accept the terms to continue.",
  }
  if (v.role === "user") {
    if (!v.bloodGroup) e.bloodGroup = "Please choose your blood group."
  } else {
    if (!VEHICLE_RE.test(compact(v.vehicleNumber)))
      e.vehicleNumber = "Enter a valid vehicle number, e.g. MH29AB1234."
    if (!v.vehicleType) e.vehicleType = "Please choose your ambulance type."
    if (!LICENCE_RE.test(compact(v.licenceNumber)))
      e.licenceNumber = "Enter your 15-character driving licence number."
  }
  for (const k of Object.keys(e) as (keyof RegisterErrors)[]) {
    if (!e[k]) delete e[k]
  }
  return e
}
