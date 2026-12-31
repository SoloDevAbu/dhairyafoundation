"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconCalendarCheck,
  IconCalendarTime,
  IconHeartHandshake,
  IconMessage2,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { localIsoDate } from "@workspace/shared/schemas"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@workspace/ui/components/item"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@workspace/ui/lib/utils"

import { nextDonationDate } from "@/lib/blood-meta"
import { setMyDonorAvailability, updateMyProfile } from "@/lib/profile/actions"
import { type DonorAccount, formatDate } from "@/lib/profile-content"

const DAY_MS = 24 * 60 * 60 * 1000

const daysBetween = (from: string, to: string) =>
  Math.round(
    (new Date(`${to}T00:00:00`).getTime() -
      new Date(`${from}T00:00:00`).getTime()) /
      DAY_MS
  )

export function DonorStatusCard({ donor }: { donor: DonorAccount }) {
  const [smsAlerts, setSmsAlerts] = React.useState(donor.smsAlerts)
  const [available, setAvailable] = React.useState(donor.availableToDonate)
  const [saving, startTransition] = React.useTransition()
  const registered = donor.donorRecord !== null

  /** Saves `blood_donors.is_available`; rolls back if it fails. */
  function changeAvailable(next: boolean) {
    setAvailable(next)
    startTransition(async () => {
      const result = await setMyDonorAvailability(next)
      if ("error" in result) {
        setAvailable(!next)
        toast.error("Availability not changed", { description: result.error })
        return
      }
      toast.success(
        next ? "You are available to donate" : "Donation paused for now"
      )
    })
  }

  /** Saves `profiles.blood_alert_opt_in`; rolls back if it fails. */
  function changeSmsAlerts(next: boolean) {
    setSmsAlerts(next)
    startTransition(async () => {
      const result = await updateMyProfile({ blood_alert_opt_in: next })
      if ("error" in result) {
        setSmsAlerts(!next)
        toast.error("SMS alerts not changed", { description: result.error })
        return
      }
      toast.success(`SMS alerts turned ${next ? "on" : "off"}`)
    })
  }

  const toggles = [
    {
      id: "available",
      icon: IconHeartHandshake,
      label: "Available to donate",
      description: !registered
        ? "Register as a donor to turn this on"
        : donor.donorRecord?.isVerified
          ? "Verified donor: you get emergency alerts"
          : "Awaiting verification by our team",
      checked: registered && available,
      disabled: !registered || saving,
      onChange: changeAvailable,
    },
    {
      id: "sms-alerts",
      icon: IconMessage2,
      label: "SMS alerts",
      description: "Receive urgent blood request SMS links",
      checked: smsAlerts,
      disabled: saving,
      onChange: changeSmsAlerts,
    },
  ]

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]">
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">Donor Status & SMS Alerts</h2>
        </CardTitle>
        <CardDescription>
          Pause anytime, for travel, illness or a recent donation.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <ItemGroup className="gap-3">
          {toggles.map(
            ({
              id,
              icon: Icon,
              label,
              description,
              checked,
              disabled,
              onChange,
            }) => (
              <Item
                key={id}
                variant="outline"
                asChild
                className={cn(
                  "cursor-pointer rounded-xl p-3.5 transition-colors",
                  checked ? "border-primary/25 bg-secondary" : "bg-card"
                )}
              >
                <label htmlFor={id}>
                  <ItemMedia
                    variant="icon"
                    className={cn(
                      "size-10 rounded-lg",
                      checked
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle className="font-semibold">{label}</ItemTitle>
                    <ItemDescription>{description}</ItemDescription>
                  </ItemContent>
                  <ItemActions>
                    <Switch
                      id={id}
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={onChange}
                    />
                  </ItemActions>
                </label>
              </Item>
            )
          )}
        </ItemGroup>

        {registered ? (
          <EligibilityItem lastDonatedOn={donor.donorRecord?.lastDonatedOn} />
        ) : (
          <Link
            href="/become-donor"
            className="rounded-xl border border-dashed border-primary/40 p-4 text-sm font-semibold text-primary hover:bg-secondary"
          >
            Register as a blood donor →
          </Link>
        )}
      </CardContent>
    </Card>
  )
}

/** Worked out after mount, so a cached page never shows a stale date. */
function EligibilityItem({
  lastDonatedOn,
}: {
  lastDonatedOn: string | null | undefined
}) {
  const [today, setToday] = React.useState<string | null>(null)
  React.useEffect(() => setToday(localIsoDate()), [])

  if (!today) return <Skeleton className="h-20 rounded-xl" />

  // Same 90-day gap the backend uses before alerting a donor again.
  const eligibleFrom = lastDonatedOn ? nextDonationDate(lastDonatedOn) : today
  const isEligible = eligibleFrom <= today
  const Icon = isEligible ? IconCalendarCheck : IconCalendarTime

  let detail = "Ready for your first donation"
  if (lastDonatedOn && isEligible) {
    detail = `${daysBetween(lastDonatedOn, today)} days since last`
  }
  if (!isEligible) detail = `${daysBetween(today, eligibleFrom)} days to go`

  return (
    <Item
      className={cn(
        "rounded-xl p-4",
        isEligible ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
      )}
    >
      <ItemContent>
        <ItemDescription className="text-xs font-semibold text-current">
          Next Eligible Donation Date
        </ItemDescription>
        <ItemTitle className="text-lg leading-snug font-bold text-current">
          {isEligible ? "Eligible Now" : formatDate(eligibleFrom)}
        </ItemTitle>
        <ItemDescription className="text-current/80">{detail}</ItemDescription>
      </ItemContent>
      <ItemMedia className="self-center">
        <Icon className="size-8" aria-hidden />
      </ItemMedia>
    </Item>
  )
}
