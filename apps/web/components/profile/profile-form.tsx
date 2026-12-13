"use client"

import {
  IconBuildingCommunity,
  IconDroplet,
  IconMail,
  IconMapPin,
  IconPhone,
  IconUser,
} from "@tabler/icons-react"

import { donorProfileSchema } from "@workspace/shared/schemas"

import {
  type DetailField,
  EditableDetailsCard,
} from "@/components/account/editable-details-card"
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
    verified: true,
    prefix: "+91",
    mono: true,
    display: (phone) => `${phone.slice(0, 5)} ${phone.slice(5)}`,
    help: <>Your sign-in number. To change it, call {helpline}.</>,
  },
  {
    name: "email",
    label: "Email Address",
    icon: IconMail,
    type: "email",
    autoComplete: "email",
  },
  {
    name: "city",
    label: "City",
    icon: IconBuildingCommunity,
    autoComplete: "address-level2",
    required: true,
  },
  {
    name: "area",
    label: "Area / Locality",
    icon: IconMapPin,
    required: true,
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

export function ProfileForm() {
  return (
    <EditableDetailsCard
      id={PERSONAL_DETAILS_ID}
      title="Personal Details"
      description="Keep these current so coordinators can reach you quickly."
      fields={FIELDS}
      schema={donorProfileSchema}
      // TODO(auth): update the donor row in Supabase with the saved values.
      savedMessage={{
        title: "Profile updated",
        description:
          "Shown here only: accounts aren't connected yet, so this isn't saved online.",
      }}
    />
  )
}
