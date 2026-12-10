"use client"

import {
  IconBuildingHospital,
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
    display: (phone) => `${phone.slice(0, 5)} ${phone.slice(5)}`,
    help: askSuperAdmin,
  },
  {
    name: "role",
    label: "Role",
    icon: IconShieldCheck,
    locked: true,
    help: "Roles are assigned on the server and can't be changed here.",
  },
  {
    name: "desk",
    label: "Coordination Desk",
    icon: IconBuildingHospital,
    locked: true,
    help: askSuperAdmin,
    wide: true,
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
      // TODO(auth): PATCH the admin's profiles row with { full_name }.
      savedMessage={{
        title: "Account details updated",
        description:
          "Shown here only: sign-in isn't connected yet, so this isn't saved online.",
      }}
    />
  )
}
