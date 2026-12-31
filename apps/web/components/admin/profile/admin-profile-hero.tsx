"use client"

import * as React from "react"
import {
  IconCalendar,
  IconMail,
  IconShieldCheckFilled,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { Badge } from "@workspace/ui/components/badge"
import { Card } from "@workspace/ui/components/card"

import { AvatarUploader } from "@/components/account/avatar-uploader"
import {
  EditDetailsButton,
  useAccountDetails,
} from "@/components/account/editable-details-card"
import type { AdminIdentity } from "@/lib/auth/admin-identity"
import { saveAvatar } from "@/lib/profile/save-avatar"

export const ADMIN_DETAILS_ID = "admin-details"

export function AdminProfileHero({ admin }: { admin: AdminIdentity }) {
  // Name follows edits made in the Account Details card.
  const { values, setValues } = useAccountDetails()
  const [, startTransition] = React.useTransition()
  const name = values.full_name || admin.name
  const memberSince = new Date(
    `${admin.memberSince}T00:00:00`
  ).toLocaleDateString("en-IN", { month: "short", year: "numeric" })

  return (
    <Card className="@container/hero gap-0 overflow-hidden py-0">
      <div
        aria-hidden
        className="relative h-20 overflow-hidden bg-charcoal sm:h-24"
      >
        <span className="absolute -top-20 -right-10 size-64 rounded-full bg-primary/40 blur-2xl" />
        <span className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgb(255_255_255/0.12)_1px,transparent_0)] bg-size-[18px_18px]" />
      </div>

      <div className="flex flex-col gap-4 px-5 pb-5 @lg/hero:px-7 @lg/hero:pb-6 @2xl/hero:flex-row @2xl/hero:items-end @2xl/hero:justify-between">
        <div className="flex min-w-0 flex-col gap-3 @lg/hero:flex-row @lg/hero:items-end @lg/hero:gap-5">
          <AvatarUploader
            name={name}
            photo={values.photo || null}
            onChange={(photo, blob) => {
              const previous = values.photo ?? ""
              setValues({ ...values, photo: photo ?? "" })
              startTransition(async () => {
                const failure = await saveAvatar(admin.id, blob)
                if (failure) {
                  setValues({ ...values, photo: previous })
                  toast.error("Photo not saved", { description: failure })
                } else {
                  toast.success(blob ? "Photo updated" : "Photo removed")
                }
              })
            }}
            className="-mt-10 size-20 @lg/hero:-mt-12 @lg/hero:size-24"
            fallbackClassName="text-2xl"
          />
          <div className="min-w-0 @lg/hero:pb-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere] @lg/hero:text-3xl">
                {name}
              </h1>
              <Badge className="h-7 gap-1 rounded-full px-3 text-sm font-semibold">
                <IconShieldCheckFilled aria-hidden />
                {admin.roleLabel}
              </Badge>
            </div>
            <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <li className="inline-flex min-w-0 items-center gap-1.5">
                <IconMail className="size-4 shrink-0" aria-hidden />
                <span className="[overflow-wrap:anywhere]">{admin.email}</span>
              </li>
              <li className="inline-flex items-center gap-1.5">
                <IconCalendar className="size-4" aria-hidden />
                Admin since {memberSince}
              </li>
            </ul>
          </div>
        </div>
        <EditDetailsButton
          targetId={ADMIN_DETAILS_ID}
          className="w-full @2xl/hero:w-auto"
        />
      </div>
    </Card>
  )
}
