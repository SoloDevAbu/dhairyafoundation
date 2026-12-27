import Link from "next/link"
import {
  IconAmbulance,
  IconArrowLeft,
  IconBell,
  IconCalendar,
  IconClock,
  IconId,
  IconMail,
  IconPhone,
  IconShieldCheck,
  type Icon,
} from "@tabler/icons-react"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"

import type { AdminUserDetail } from "@/lib/admin/users"
import type { Tone } from "@/lib/admin-dashboard-content"
import { initials } from "@/lib/profile-content"

import { TonePill } from "../tone-pill"
import { formatE164, formatJoined, USER_STATUS_META } from "./user-meta"
import { UserStatusDialog } from "./user-status-dialog"

const RIDER_APPROVAL_META: Record<
  NonNullable<AdminUserDetail["rider"]>["approvalStatus"],
  { label: string; tone: Tone }
> = {
  pending: { label: "Pending approval", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Rejected", tone: "neutral" },
  suspended: { label: "Suspended", tone: "primary" },
}

/** The admin "User Details" page: profile, account access and rider info. */
export function UserDetailView({
  user,
  isSelf,
}: {
  user: AdminUserDetail
  /** The signed-in admin: they cannot change their own status. */
  isSelf: boolean
}) {
  const status = USER_STATUS_META[user.status]
  const name = user.name || "Unnamed user"

  return (
    <>
      <header className="grid gap-5 border-b pb-6">
        <div>
          <Button variant="outline" asChild>
            <Link href="/admin/users">
              <IconArrowLeft data-icon="inline-start" aria-hidden />
              All Users
            </Link>
          </Button>
        </div>

        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="size-16">
            {user.avatarUrl ? (
              <AvatarImage src={user.avatarUrl} alt="" />
            ) : null}
            <AvatarFallback className="bg-primary-container text-lg font-semibold text-primary">
              {initials(name)}
            </AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 gap-1.5">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {name}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5">
              <TonePill size="sm" tone={status.tone}>
                {status.label}
              </TonePill>
              <TonePill
                size="sm"
                tone={user.role === "admin" ? "tertiary" : "neutral"}
              >
                {user.role === "admin" ? "Admin" : "User"}
              </TonePill>
              {user.isRider ? (
                <TonePill size="sm" tone="warning">
                  Rider
                </TonePill>
              ) : null}
              {isSelf ? (
                <TonePill size="sm" tone="tertiary">
                  You
                </TonePill>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          <DetailCard title="Contact & account">
            <DetailList
              rows={[
                { icon: IconMail, label: "Email", value: user.email ?? "—" },
                {
                  icon: IconPhone,
                  label: "Mobile",
                  value: formatE164(user.phone),
                },
                {
                  icon: IconShieldCheck,
                  label: "Role",
                  value: user.role === "admin" ? "Admin" : "User",
                },
                {
                  icon: IconBell,
                  label: "Blood alerts",
                  value: user.bloodAlerts ? "On" : "Off",
                },
                {
                  icon: IconCalendar,
                  label: "Joined",
                  value: formatJoined(user.createdAt),
                },
                {
                  icon: IconClock,
                  label: "Last updated",
                  value: formatJoined(user.updatedAt),
                },
                {
                  icon: IconId,
                  label: "User ID",
                  value: <span className="font-mono text-xs">{user.id}</span>,
                },
              ]}
            />
          </DetailCard>

          <DetailCard title="Ambulance rider">
            {user.rider ? (
              <DetailList
                rows={[
                  {
                    icon: IconAmbulance,
                    label: "Approval",
                    value: (
                      <TonePill
                        size="sm"
                        tone={
                          RIDER_APPROVAL_META[user.rider.approvalStatus].tone
                        }
                      >
                        {RIDER_APPROVAL_META[user.rider.approvalStatus].label}
                      </TonePill>
                    ),
                  },
                  {
                    icon: IconId,
                    label: "Vehicle",
                    value:
                      [
                        user.rider.vehicleNumber,
                        user.rider.vehicleType,
                        user.rider.vehicleModel,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—",
                  },
                  {
                    icon: IconClock,
                    label: "Right now",
                    value: user.rider.isOnline ? "Online" : "Offline",
                  },
                  {
                    icon: IconCalendar,
                    label: "Rider since",
                    value: formatJoined(user.rider.since),
                  },
                ]}
              />
            ) : (
              <p className="text-sm text-muted-foreground">
                This user is not registered as an ambulance rider.
              </p>
            )}
          </DetailCard>
        </div>

        <DetailCard title="Account access">
          <div className="grid gap-4">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">Current status</span>
              <TonePill size="sm" tone={status.tone}>
                {status.label}
              </TonePill>
            </div>

            {user.status !== "active" && user.statusReason ? (
              <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-sm">
                <span className="font-semibold">Reason: </span>
                {user.statusReason}
              </p>
            ) : null}

            {isSelf ? (
              <p className="text-sm text-muted-foreground">
                This is your own account. Another admin must change its status.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {user.status === "active" ? (
                  <>
                    <UserStatusDialog
                      userId={user.id}
                      name={user.name}
                      target="suspended"
                    />
                    <UserStatusDialog
                      userId={user.id}
                      name={user.name}
                      target="deactivated"
                    />
                  </>
                ) : (
                  <UserStatusDialog
                    userId={user.id}
                    name={user.name}
                    target="active"
                  />
                )}
              </div>
            )}

            <p className="border-t pt-4 text-xs text-muted-foreground">
              Bookings, payments and complaints for this user arrive with their
              admin pages.
            </p>
          </div>
        </DetailCard>
      </div>
    </>
  )
}

function DetailCard({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function DetailList({
  rows,
}: {
  rows: { icon: Icon; label: string; value: React.ReactNode }[]
}) {
  return (
    <dl className="grid gap-3.5 text-sm">
      {rows.map(({ icon: RowIcon, label, value }) => (
        <div
          key={label}
          className="grid gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3"
        >
          <dt className="flex items-center gap-2.5 text-muted-foreground">
            <RowIcon className="size-4 shrink-0" aria-hidden />
            {label}
          </dt>
          <dd className="min-w-0 pl-6.5 font-medium break-all sm:pl-0">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
