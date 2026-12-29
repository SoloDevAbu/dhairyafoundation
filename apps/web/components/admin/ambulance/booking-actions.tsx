"use client"

import { IconBan, IconUserX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  canCancelBooking,
  canRecordNoShow,
  type BookingRow,
} from "@/lib/admin/ambulance-ops-meta"
import { cancelBooking } from "@/lib/admin/ambulance-ops-actions"
import { createIdempotencyKey } from "@/lib/api/idempotency"
import { SITE } from "@/lib/site-content"

import { ReasonDialog } from "../reason-dialog"
import { NoShowDialog } from "./no-show-dialog"

/**
 * Audited admin interventions (W05 §4.4): cancel before transport, no-show
 * only after arrival. Admins never pick or reassign a driver.
 */
export function BookingActions({
  booking,
}: {
  booking: Pick<BookingRow, "id" | "status" | "legacy" | "scheduledStart">
}) {
  const canCancel = canCancelBooking(booking)
  const canNoShow = canRecordNoShow(booking)

  return (
    <section
      aria-labelledby="interventions"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <h2 id="interventions" className="font-semibold">
        Actions
      </h2>
      {booking.legacy ? (
        <p className="text-sm text-muted-foreground">
          This booking came from the old app. It is shown for reference only.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            To change the driver, help the user send a new request and choose
            again. If a trip stops midway, call both people from the NGO number{" "}
            {SITE.helpline}.
          </p>
          <div className="grid gap-2">
            <ReasonDialog
              trigger={
                <Button
                  variant="outline"
                  disabled={!canCancel}
                  className="justify-start"
                >
                  <IconBan aria-hidden /> Cancel booking
                </Button>
              }
              title="Cancel this booking?"
              description="The reserved time is released and both the user and the driver are notified."
              confirmLabel="Cancel booking"
              destructive
              reasonHint="The user and driver see this reason."
              successMessage="Booking cancelled"
              onConfirm={(reason) =>
                cancelBooking({
                  booking_id: booking.id,
                  reason,
                  idempotency_key: createIdempotencyKey(),
                })
              }
            />
            <NoShowDialog
              bookingId={booking.id}
              trigger={
                <Button
                  variant="outline"
                  disabled={!canNoShow}
                  className="justify-start"
                >
                  <IconUserX aria-hidden /> Record no-show
                </Button>
              }
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Cancel works until transport starts. No-show works after the driver
            arrived and the pickup time passed.
          </p>
        </>
      )}
    </section>
  )
}
