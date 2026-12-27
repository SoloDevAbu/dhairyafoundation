"use client"

import Link from "next/link"
import {
  IconArrowLeft,
  IconBan,
  IconPhone,
  IconRefresh,
} from "@tabler/icons-react"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"

import {
  formatDay,
  RIDER_STATUS_META,
  vehicleTypeLabel,
} from "@/lib/admin/rider-meta"
import type { RiderDetail } from "@/lib/admin/riders"
import { setRiderStatus } from "@/lib/admin/riders-actions"
import { initials } from "@/lib/profile-content"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"

export function RiderDetailHeader({
  rider: r,
  avatarUrl,
}: {
  rider: RiderDetail
  avatarUrl: string | null
}) {
  const status = RIDER_STATUS_META[r.approvalStatus]

  return (
    <header className="grid gap-4 border-b pb-5">
      <div>
        <Button variant="outline" asChild>
          <Link href="/admin/riders">
            <IconArrowLeft data-icon="inline-start" aria-hidden />
            All Riders
          </Link>
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="size-16">
            {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
            <AvatarFallback className="bg-primary-container text-lg font-semibold text-primary">
              {initials(r.name)}
            </AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 gap-1">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {r.name}
            </h1>
            <p className="text-sm text-muted-foreground">
              <span className="font-mono">{r.vehicleNumber ?? "—"}</span> ·{" "}
              {vehicleTypeLabel(r.vehicleType)} · Rider since{" "}
              {formatDay(r.approvedAt ?? r.createdAt)}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <TonePill size="sm" tone={status.tone}>
                {status.label}
              </TonePill>
              <TonePill size="sm" tone={r.isOnline ? "success" : "neutral"}>
                {r.isOnline ? "Online" : "Offline"}
              </TonePill>
              {r.isDuesBlocked ? (
                <TonePill size="sm" tone="primary">
                  Blocked for dues
                </TonePill>
              ) : null}
              {r.accountStatus && r.accountStatus !== "active" ? (
                <TonePill size="sm" tone="primary">
                  Account {r.accountStatus}
                </TonePill>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {r.phone ? (
            <Button variant="outline" size="lg" asChild>
              <a href={`tel:${r.phone}`}>
                <IconPhone data-icon="inline-start" aria-hidden />
                Call Rider
              </a>
            </Button>
          ) : null}

          {r.approvalStatus === "approved" ? (
            <ReasonDialog
              trigger={
                <Button type="button" variant="destructive" size="lg">
                  <IconBan data-icon="inline-start" aria-hidden />
                  Suspend Rider
                </Button>
              }
              title={`Suspend ${r.name}?`}
              description="They are taken offline at once and cannot accept bookings until reactivated. Reassign any ride in progress first."
              confirmLabel="Suspend"
              destructive
              reasonHint="Saved in the audit log and shown to the rider."
              successMessage={`${r.name} suspended`}
              onConfirm={(reason) =>
                setRiderStatus({
                  rider_id: r.id,
                  approval_status: "suspended",
                  reason,
                })
              }
            />
          ) : r.approvalStatus === "suspended" ? (
            <ReasonDialog
              trigger={
                <Button type="button" size="lg">
                  <IconRefresh data-icon="inline-start" aria-hidden />
                  Reactivate Rider
                </Button>
              }
              title={`Reactivate ${r.name}?`}
              description="They can go online and accept bookings again."
              confirmLabel="Reactivate"
              reason="optional"
              reasonHint="Saved in the audit log."
              successMessage={`${r.name} reactivated`}
              onConfirm={(reason) =>
                setRiderStatus({
                  rider_id: r.id,
                  approval_status: "approved",
                  reason: reason || undefined,
                })
              }
            />
          ) : r.applicationId ? (
            <Button asChild size="lg">
              <Link href={`/admin/rider-approvals/${r.applicationId}`}>
                Review application
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {r.approvalStatus === "suspended" && r.suspensionReason ? (
        <p className="rounded-lg bg-primary/5 px-3 py-2.5 text-sm">
          <span className="font-semibold">Suspended: </span>
          {r.suspensionReason}
        </p>
      ) : null}
    </header>
  )
}
