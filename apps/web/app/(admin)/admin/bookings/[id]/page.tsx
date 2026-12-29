import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { IconAlertTriangle, IconMapPin } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { AdminLoadError } from "@/components/admin/admin-load-error"
import { BookingActions } from "@/components/admin/ambulance/booking-actions"
import { EventTimeline } from "@/components/admin/ambulance/event-timeline"
import { FareChanges } from "@/components/admin/ambulance/fare-changes"
import { AutoRefresh } from "@/components/admin/auto-refresh"
import { SectionHeader } from "@/components/admin/section-header"
import { StarRating } from "@/components/admin/star-rating"
import { TonePill } from "@/components/admin/tone-pill"
import { getBookingDetail } from "@/lib/admin/ambulance-ops"
import {
  BOOKING_STATUS_META,
  formatKm,
  formatTime,
  isLate,
} from "@/lib/admin/ambulance-ops-meta"
import { CATEGORY_LABELS, ratePerKm } from "@/lib/admin/driver-review-meta"
import { DISPUTE_STATUS_META } from "@/lib/admin/fare-disputes-meta"
import {
  formatDateTime,
  formatPaise,
  formatPhone,
  timeAgo,
} from "@/lib/admin/rider-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Booking Details",
  description: "Booking timeline, fare snapshot and admin interventions.",
}

function Row({
  label,
  value,
  mono,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={
          mono
            ? "text-right font-mono text-sm"
            : "text-right text-sm font-medium"
        }
      >
        {value}
      </dd>
    </div>
  )
}

export default async function BookingDetailPage({
  params,
}: PageProps<"/admin/bookings/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const b = await getBookingDetail(id)
  if (b === null) notFound()
  if ("error" in b) {
    return (
      <main className="mx-auto grid w-full max-w-7xl content-start p-4 sm:p-6 lg:p-8">
        <AdminLoadError />
      </main>
    )
  }

  const meta = BOOKING_STATUS_META[b.status]
  const commission = Math.round((b.farePaise * b.commissionBps) / 10_000)
  const phoneLink = (phone: string | null) =>
    phone ? (
      <a href={`tel:${phone}`} className="hover:text-primary">
        {formatPhone(phone)}
      </a>
    ) : (
      "—"
    )

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {b.location ? <AutoRefresh seconds={15} tables={["bookings"]} /> : null}
      <SectionHeader
        as="page"
        title={`Booking ${b.code}`}
        description={[
          b.city,
          b.scheduledStart
            ? `${formatDateTime(b.scheduledStart)} – ${formatTime(b.expectedEnd)}`
            : formatDateTime(b.createdAt),
          b.revision > 1 ? `time changed ${b.revision - 1}×` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        action={<TonePill tone={meta.tone}>{meta.label}</TonePill>}
      />

      {isLate(b) ? (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            The pickup time has passed and the driver has not started. Call the
            driver first, then the user.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          <section
            aria-labelledby="journey"
            className="grid gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="journey" className="font-semibold">
              Journey
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid content-start gap-1 rounded-lg bg-secondary/60 p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Pickup
                </p>
                <p className="flex items-start gap-1.5 text-sm">
                  <IconMapPin
                    className="mt-0.5 size-4 shrink-0 text-success"
                    aria-hidden
                  />
                  {b.pickupAddress}
                  {b.pickupLandmark ? ` (${b.pickupLandmark})` : ""}
                </p>
              </div>
              <div className="grid content-start gap-1 rounded-lg bg-secondary/60 p-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  Drop
                </p>
                <p className="flex items-start gap-1.5 text-sm">
                  <IconMapPin
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden
                  />
                  {b.destination}
                </p>
              </div>
            </div>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <Row label="User" value={b.user} />
              <Row label="User phone" value={phoneLink(b.userPhone)} mono />
              <Row label="Patient" value={b.patientName ?? "—"} />
              <Row
                label="Patient phone"
                value={phoneLink(b.patientPhone)}
                mono
              />
              <Row
                label="Driver"
                value={
                  b.riderId ? (
                    <Link
                      href={`/admin/riders/${b.riderId}`}
                      className="text-primary hover:underline"
                    >
                      {b.driver}
                    </Link>
                  ) : (
                    "—"
                  )
                }
              />
              <Row label="Driver phone" value={phoneLink(b.driverPhone)} mono />
              <Row
                label="Ambulance"
                value={
                  [b.category && CATEGORY_LABELS[b.category], b.vehicle]
                    .filter(Boolean)
                    .join(" · ") || "—"
                }
              />
              <Row
                label="Request"
                value={
                  b.requestId ? (
                    <Link
                      href={`/admin/requests/${b.requestId}`}
                      className="text-primary hover:underline"
                    >
                      Open request
                    </Link>
                  ) : (
                    "—"
                  )
                }
              />
            </dl>
            {b.notes ? (
              <p className="rounded-lg bg-secondary/60 p-3 text-sm">
                <span className="font-semibold">Note from user: </span>
                {b.notes}
              </p>
            ) : null}
          </section>

          {b.location?.active ? (
            <section
              aria-labelledby="tracking"
              className="grid gap-2 rounded-xl bg-success/10 p-5 ring-1 ring-success/20"
            >
              <h2
                id="tracking"
                className="flex items-center gap-2 font-semibold"
              >
                <span className="size-2 rounded-full bg-success" aria-hidden />{" "}
                Live tracking
              </h2>
              <p className="text-sm">
                {b.location.updatedAt
                  ? `Driver location updated ${timeAgo(b.location.updatedAt)}.`
                  : "The driver's phone has not sent a location yet."}
                {b.location.updatedAt && b.location.stale
                  ? " It is old: call the driver."
                  : ""}
              </p>
              {b.location.lat !== null && b.location.lng !== null ? (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${b.location.lat},${b.location.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-fit text-sm font-medium text-primary hover:underline"
                >
                  Open on map
                </a>
              ) : null}
            </section>
          ) : null}

          <section
            aria-labelledby="fare"
            className="grid gap-2 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="fare" className="font-semibold">
              Fare
            </h2>
            <dl>
              <Row label="Rate" value={ratePerKm(b.ratePaisePerKm)} mono />
              <Row label="Distance" value={formatKm(b.distanceMetres)} mono />
              <Row
                label="Estimate"
                value={formatPaise(b.fares.estimatedPaise)}
                mono
              />
              <Row
                label="Agreed fare"
                value={
                  b.fares.agreedPaise === null
                    ? "—"
                    : formatPaise(b.fares.agreedPaise)
                }
                mono
              />
              {b.fares.driverPaise !== null ? (
                <Row
                  label="Driver reported"
                  value={formatPaise(b.fares.driverPaise)}
                  mono
                />
              ) : null}
              {b.fares.userPaise !== null ? (
                <Row
                  label="User paid"
                  value={formatPaise(b.fares.userPaise)}
                  mono
                />
              ) : null}
              <Row
                label={`NGO commission (${b.commissionBps / 100}%)`}
                value={formatPaise(commission)}
                mono
              />
              <Row
                label="Payment"
                value={`${b.paymentMethod === "cash" ? "Cash" : "Online"}${b.paid ? " · paid" : ""}`}
              />
            </dl>
            {b.disputeStatus !== "none" ? (
              <p className="text-sm font-medium text-primary">
                The amounts do not match (
                {DISPUTE_STATUS_META[b.disputeStatus].label.toLowerCase()}).{" "}
                <Link
                  href={`/admin/fare-disputes?status=${b.disputeStatus}`}
                  className="underline underline-offset-4"
                >
                  Open fare disputes
                </Link>
              </p>
            ) : null}
            {b.fareChanges.length > 0 ? (
              <>
                <h3 className="text-sm font-semibold">
                  Fare changes asked by the driver
                </h3>
                <FareChanges items={b.fareChanges} />
              </>
            ) : null}
            {b.cancelReason ? (
              <p className="text-sm text-muted-foreground">
                Cancelled{b.cancelledByRole ? ` by ${b.cancelledByRole}` : ""}:{" "}
                {b.cancelReason}
              </p>
            ) : null}
            {b.noShowNotes ? (
              <p className="text-sm text-muted-foreground">
                No-show notes: {b.noShowNotes}
              </p>
            ) : null}
          </section>
        </div>

        <div className="grid gap-5">
          <BookingActions booking={b} />
          {b.status === "completed" ? (
            <section
              aria-labelledby="rating"
              className="grid gap-2 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
            >
              <h2 id="rating" className="font-semibold">
                User rating
              </h2>
              {b.rating ? (
                <>
                  <StarRating rating={b.rating.rating} />
                  {b.rating.comment ? (
                    <p className="text-sm break-words whitespace-pre-wrap">
                      {b.rating.comment}
                    </p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(b.rating.createdAt)}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No rating yet.</p>
              )}
            </section>
          ) : null}
          <section
            aria-labelledby="events"
            className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="events" className="font-semibold">
              Timeline
            </h2>
            <EventTimeline events={b.events} />
          </section>
        </div>
      </div>
    </main>
  )
}
