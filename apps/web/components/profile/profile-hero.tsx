"use client"

import {
  IconCalendar,
  IconMapPin,
  IconPhone,
  IconRosetteDiscountCheckFilled,
} from "@tabler/icons-react"

import { Badge } from "@workspace/ui/components/badge"
import { Card } from "@workspace/ui/components/card"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui/components/tooltip"
import { cn } from "@workspace/ui/lib/utils"

import { AvatarUploader } from "@/components/account/avatar-uploader"
import {
  EditDetailsButton,
  useAccountDetails,
} from "@/components/account/editable-details-card"
import {
  bloodGroupLabel,
  type DonorAccount,
  formatDate,
  formatPhone,
} from "@/lib/profile-content"

export const PERSONAL_DETAILS_ID = "personal-details"

export function ProfileHero({ donor }: { donor: DonorAccount }) {
  // Name and location follow edits made in the Personal Details card.
  const { values, setValues } = useAccountDetails()
  const fullName = values.fullName ?? donor.fullName
  const location = [values.area ?? donor.area, values.city ?? donor.city]
    .filter(Boolean)
    .join(", ")
  const last = donor.donations[0]
  const units = donor.donations.reduce((sum, d) => sum + d.units, 0)
  const memberSince = new Date(
    `${donor.memberSince}T00:00:00`
  ).toLocaleDateString("en-IN", { month: "short", year: "numeric" })

  const stats = [
    { label: "Donations", value: String(donor.donations.length) },
    { label: "Units Donated", value: String(units) },
    { label: "Last Donation", value: last ? formatDate(last.date) : "—" },
    { label: "Member Since", value: memberSince },
  ]

  return (
    <Card className="gap-0 overflow-hidden py-0">
      {/* Decorative cover */}
      <div
        aria-hidden
        className="relative h-24 overflow-hidden bg-charcoal sm:h-32"
      >
        <span className="absolute -top-20 -right-10 size-64 rounded-full bg-primary/40 blur-2xl" />
        <span className="absolute -bottom-24 left-1/4 size-56 rounded-full bg-primary/20 blur-2xl" />
        <span className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgb(255_255_255/0.12)_1px,transparent_0)] bg-size-[18px_18px]" />
      </div>

      <div className="px-5 pb-5 sm:px-8 sm:pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
            <AvatarUploader
              name={fullName}
              photo={values.photo || null}
              // TODO(auth): upload to the avatars bucket and save profiles.avatar_url.
              onChange={(photo) => setValues({ ...values, photo: photo ?? "" })}
              className="-mt-12 size-24 sm:-mt-14 sm:size-28"
              fallbackClassName="text-3xl"
            />
            <div className="min-w-0 sm:pb-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  {fullName}
                </h1>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="rounded-full text-tertiary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <IconRosetteDiscountCheckFilled className="size-6" />
                      <span className="sr-only">Verified donor</span>
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    Verified donor · mobile confirmed by OTP
                  </TooltipContent>
                </Tooltip>
                <Badge
                  className="h-7 rounded-full px-3 text-sm font-bold"
                  aria-label={`Blood group ${bloodGroupLabel(donor.bloodGroup)}`}
                >
                  {bloodGroupLabel(donor.bloodGroup)}
                </Badge>
              </div>
              <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                <li className="inline-flex items-center gap-1.5 font-mono">
                  <IconPhone className="size-4" aria-hidden />
                  {formatPhone(donor.phone)}
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <IconMapPin className="size-4" aria-hidden />
                  {location}
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <IconCalendar className="size-4" aria-hidden />
                  Joined {memberSince}
                </li>
              </ul>
            </div>
          </div>
          <EditDetailsButton targetId={PERSONAL_DETAILS_ID} />
        </div>
      </div>

      <dl className="grid grid-cols-2 border-t bg-secondary/40 sm:grid-cols-4">
        {stats.map(({ label, value }, index) => (
          <div
            key={label}
            className={cn(
              "px-5 py-4 sm:px-8",
              index % 2 === 1 && "border-l",
              index > 1 && "border-t sm:border-t-0",
              index === 2 && "sm:border-l"
            )}
          >
            <dt className="text-xs font-medium text-muted-foreground">
              {label}
            </dt>
            <dd className="mt-1 text-lg font-bold tracking-tight">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}
