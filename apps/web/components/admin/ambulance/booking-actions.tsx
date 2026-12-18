"use client"

import * as React from "react"
import { IconBan, IconPhone, IconUserX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  BOOKING_STATUS_META,
  type BookingStatus,
} from "@/lib/admin-ambulance-content"
import { SITE } from "@/lib/site-content"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"

const CANCELLABLE: BookingStatus[] = ["confirmed", "driver_en_route", "arrived_at_pickup"]

/**
 * Audited admin interventions (W05 §4.4): cancel before transport, no-show only
 * after arrival. Admins never pick or reassign a driver: a different driver
 * needs a new user choice. Mock: updates local state until
 * `cancel_booking` / `admin_record_no_show` exist.
 */
export function BookingActions({
  initialStatus,
  scheduledStart,
}: {
  initialStatus: BookingStatus
  scheduledStart: string
}) {
  const [status, setStatus] = React.useState(initialStatus)
  const [, rerender] = React.useReducer((n: number) => n + 1, 0)
  const meta = BOOKING_STATUS_META[status]
  const canCancel = CANCELLABLE.includes(status)
  const canNoShow =
    status === "arrived_at_pickup" && Date.now() >= new Date(scheduledStart).getTime()

  React.useEffect(() => {
    const t = setInterval(rerender, 30_000)
    return () => clearInterval(t)
  }, [])

  return (
    <section
      aria-labelledby="interventions"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="interventions" className="font-semibold">
          Interventions
        </h2>
        <TonePill tone={meta.tone}>{meta.label}</TonePill>
      </div>
      <p className="text-sm text-muted-foreground">
        Every action needs a reason and is recorded in the timeline. To change the
        driver, help the user send a new request and choose again.
      </p>
      <div className="grid gap-2">
        <ReasonDialog
          trigger={
            <Button variant="outline" disabled={!canCancel} className="justify-start">
              <IconBan aria-hidden /> Cancel booking
            </Button>
          }
          title="Cancel this booking?"
          description="The reserved time is released and both the user and the driver are notified. No fee is charged."
          confirmLabel="Cancel booking"
          destructive
          reasonHint="The user and driver see this reason."
          successMessage="Booking cancelled"
          onConfirm={async () => {
            setStatus("cancelled")
            return { ok: true }
          }}
        />
        <ReasonDialog
          trigger={
            <Button variant="outline" disabled={!canNoShow} className="justify-start">
              <IconUserX aria-hidden /> Record no-show
            </Button>
          }
          title="Record a no-show?"
          description="Only after the driver arrived and the pickup time passed. Write down who called whom and when."
          confirmLabel="Record no-show"
          destructive
          reasonHint="Contact attempts (times, numbers called) are kept as evidence."
          successMessage="No-show recorded"
          onConfirm={async () => {
            setStatus("no_show")
            return { ok: true }
          }}
        />
        <Button variant="ghost" asChild className="justify-start">
          <a href={SITE.helplineHref}>
            <IconPhone aria-hidden /> NGO helpline
          </a>
        </Button>
      </div>
      {!canCancel && status !== "cancelled" && status !== "no_show" ? (
        <p className="text-xs text-muted-foreground">
          Cancel is not possible once transport has started.
        </p>
      ) : null}
    </section>
  )
}
