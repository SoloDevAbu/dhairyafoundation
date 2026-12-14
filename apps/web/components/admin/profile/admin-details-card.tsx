"use client"

import {
  IconMail,
  IconPhone,
  IconShieldCheck,
  IconUser,
} from "@tabler/icons-react"

import { profileUpdateSchema } from "@workspace/shared/schemas"

import {
  type DetailField,
  EditableDetailsCard,
} from "@/components/account/editable-details-card"

import { updateMyProfile } from "@/lib/profile/actions"

import { ADMIN_DETAILS_ID } from "./admin-profile-hero"

const askSuperAdmin = "Managed by a Super Admin. Ask them to change it."

/**
 * Only the name is self-editable: the backend blocks profile updates to
 * email, phone and role (see profileUpdateSchema).
 */
const FIELDS: DetailField[] = [
  {
    name: "full_name",
    label: "Full Name",
    icon: IconUser,
    autoComplete: "name",
    required: true,
    wide: true,
  },
  {
    name: "email",
    label: "Sign-in Email",
    icon: IconMail,
    type: "email",
    locked: true,
    verified: true,
    help: askSuperAdmin,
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
    help: askSuperAdmin,
  },
  {
    name: "role",
    label: "Role",
    icon: IconShieldCheck,
    locked: true,
    help: "Roles are assigned on the server and can't be changed here.",
  },
]

export function AdminDetailsCard() {
  return (
    <EditableDetailsCard
      id={ADMIN_DETAILS_ID}
      title="Account Details"
      description="How you appear to other coordinators in the console."
      fields={FIELDS}
      schema={profileUpdateSchema}
      onSave={async (values) => {
        const result = await updateMyProfile({
          full_name: values.full_name ?? "",
        })
        return "error" in result ? result.error : null
      }}
      savedMessage={{ title: "Account details updated" }}
    />
  )
}
