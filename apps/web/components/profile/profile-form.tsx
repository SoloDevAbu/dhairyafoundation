"use client"

import { IconDroplet, IconMail, IconPhone, IconUser } from "@tabler/icons-react"

import { profileUpdateSchema } from "@workspace/shared/schemas"

import {
  type DetailField,
  EditableDetailsCard,
} from "@/components/account/editable-details-card"
import { updateMyProfile } from "@/lib/profile/actions"
import { bloodGroupLabel } from "@/lib/profile-content"
import { SITE } from "@/lib/site-content"

import { PERSONAL_DETAILS_ID } from "./profile-hero"

const helpline = (
  <span className="font-medium whitespace-nowrap">{SITE.helpline}</span>
)

const FIELDS: DetailField[] = [
  {
    name: "fullName",
    label: "Full Name",
    icon: IconUser,
    autoComplete: "name",
    required: true,
    wide: true,
  },
  {
    name: "phone",
    label: "Mobile Number",
    icon: IconPhone,
    locked: true,
    prefix: "+91",
    mono: true,
    display: (phone) =>
      phone ? `${phone.slice(0, 5)} ${phone.slice(5)}` : "Not added",
    help: <>Your sign-in number. To change it, call {helpline}.</>,
  },
  {
    name: "email",
    label: "Email Address",
    icon: IconMail,
    type: "email",
    locked: true,
    display: (email) => email || "Not added",
    help: <>Your sign-in email. To change it, call {helpline}.</>,
  },
  {
    name: "bloodGroup",
    label: "Blood Group",
    icon: IconDroplet,
    locked: true,
    wide: true,
    display: bloodGroupLabel,
    help: (
      <>
        Updated by the blood bank after your donation is tested. If it looks
        wrong, call {helpline}.
      </>
    ),
  },
]

/**
 * `EditableDetailsCard` uses form field names (`fullName`); the backend
 * schema uses column names (`full_name`). Validate with the shared schema and
 * report issues under the form field name.
 */
const nameSchema = {
  safeParse(data: unknown) {
    const fullName = (data as Record<string, string>).fullName ?? ""
    const result = profileUpdateSchema.safeParse({ full_name: fullName })
    if (result.success) return { success: true as const }
    return {
      success: false as const,
      error: {
        issues: result.error.issues.map((issue) => ({
          path: ["fullName"],
          message: issue.message,
        })),
      },
    }
  },
}

export function ProfileForm() {
  return (
    <EditableDetailsCard
      id={PERSONAL_DETAILS_ID}
      title="Personal Details"
      description="Keep these current so coordinators can reach you quickly."
      fields={FIELDS}
      schema={nameSchema}
      onSave={async (values) => {
        const result = await updateMyProfile({
          full_name: values.fullName ?? "",
        })
        return "error" in result ? result.error : null
      }}
      savedMessage={{ title: "Profile updated" }}
    />
  )
}
