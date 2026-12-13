"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconArrowLeft,
  IconBan,
  IconPhone,
  IconRefresh,
} from "@tabler/icons-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"

import {
  APPROVAL_META,
  formatJoined,
  riderStatus,
  type Rider,
} from "@/lib/admin-riders-content"

import { TonePill } from "../tone-pill"
import { RiderAvatar } from "./rider-avatar"

export function RiderDetailHeader({ rider: r }: { rider: Rider }) {
  // TODO(data): persist suspension in Supabase and force the rider offline.
  const [suspended, setSuspended] = React.useState(false)
  const status = suspended
    ? { label: "Suspended", tone: "primary" as const }
    : riderStatus(r)
  const approval = APPROVAL_META[r.approval]

  const toggleSuspend = () => {
    setSuspended((s) => !s)
    toast.success(suspended ? `${r.name} reinstated` : `${r.name} suspended`, {
      description: suspended
        ? "They can go online and take bookings again."
        : "They are taken offline and cannot accept bookings.",
    })
  }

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
          <RiderAvatar name={r.name} className="size-14 text-base" />
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">{r.name}</h1>
              <span className="font-mono text-sm text-muted-foreground">
                {r.id}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {r.vehicleClass} · {r.zone} · Joined {formatJoined(r.joined)}
            </p>
            <div className="flex flex-wrap gap-2">
              <TonePill size="sm" tone={status.tone}>
                {status.label}
              </TonePill>
              <TonePill size="sm" tone={approval.tone}>
                {approval.label}
              </TonePill>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="lg" asChild>
            <a href={`tel:${r.phone.replace(/\s/g, "")}`}>
              <IconPhone data-icon="inline-start" aria-hidden />
              Call Driver
            </a>
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant={suspended ? "outline" : "destructive"} size="lg">
                {suspended ? (
                  <IconRefresh data-icon="inline-start" aria-hidden />
                ) : (
                  <IconBan data-icon="inline-start" aria-hidden />
                )}
                {suspended ? "Reinstate Rider" : "Suspend Rider"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {suspended ? `Reinstate ${r.name}?` : `Suspend ${r.name}?`}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {suspended
                    ? "They will be able to go online and accept bookings again."
                    : "They will be taken offline and cannot accept bookings until reinstated. Any trip in progress should be reassigned first."}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant={suspended ? "default" : "destructive"}
                  onClick={toggleSuspend}
                >
                  {suspended ? "Reinstate" : "Suspend"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>
    </header>
  )
}
