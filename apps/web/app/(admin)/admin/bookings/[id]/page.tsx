import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { IconAlertTriangle, IconMapPin, IconPhone } from "@tabler/icons-react"

import { Alert, AlertDescription } from "@workspace/ui/components/alert"

import { BookingActions } from "@/components/admin/ambulance/booking-actions"
import { EventTimeline } from "@/components/admin/ambulance/event-timeline"
import { SampleDataNote } from "@/components/admin/ambulance/sample-data-note"
import { SectionHeader } from "@/components/admin/section-header"
import { TonePill } from "@/components/admin/tone-pill"
import {
  AMBULANCE_BOOKINGS,
  AMBULANCE_REQUESTS,
  BOOKING_STATUS_META,
  CATEGORY_LABELS,
  formatIstDateTime,
  formatIstTime,
  inrFromPaise,
  ratePerKm,
} from "@/lib/admin-ambulance-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Booking Details",
  description: "Booking timeline, fare snapshot and admin interventions.",
}

function Row({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={mono ? "text-right font-mono text-sm" : "text-right text-sm font-medium"}>{value}</dd>
    </div>
  )
}

export default async function BookingDetailPage({ params }: PageProps<"/admin/bookings/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const b = AMBULANCE_BOOKINGS.find((x) => x.code === decodeURIComponent(id))
  if (!b) notFound()

  const meta = BOOKING_STATUS_META[b.status]
  const request = AMBULANCE_REQUESTS.find((r) => r.id === b.requestId)
  const live = b.status === "driver_en_route" || b.status === "arrived_at_pickup" || b.status === "in_progress"
  const commission = Math.round((b.agreedFarePaise * b.commissionBps) / 10_000)

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title={`Booking ${b.code}`}
        description={`${b.city} · ${formatIstDateTime(b.scheduledStart)} – ${formatIstTime(b.expectedEnd)}${b.revision > 1 ? ` · revision ${b.revision}` : ""}`}
        action={<TonePill tone={meta.tone}>{meta.label}</TonePill>}
      />
      <SampleDataNote />

      {b.flag ? (
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertDescription>
            {b.flag}. A different driver needs a new user choice: call the user and
            help them send a new request.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          <section aria-labelledby="journey" className="grid gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 id="journey" className="font-semibold">Journey</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1 rounded-lg bg-secondary/60 p-3">
                <p className="text-xs font-semibold text-muted-foreground">Pickup</p>
                <p className="flex items-start gap-1.5 text-sm">
                  <IconMapPin className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  {b.pickupAddress}
                </p>
              </div>
              <div className="grid gap-1 rounded-lg bg-secondary/60 p-3">
                <p className="text-xs font-semibold text-muted-foreground">Drop</p>
                <p className="flex items-start gap-1.5 text-sm">
                  <IconMapPin className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  {b.destination}
                </p>
              </div>
            </div>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <div>
                <Row label="User" value={b.user} />
                <Row label="User phone" value={<a href={`tel:${b.userPhone.replace(/\s/g, "")}`} className="hover:text-primary">{b.userPhone}</a>} mono />
              </div>
              <div>
                <Row label="Driver" value={b.driver} />
                <Row label="Driver phone" value={<a href={`tel:${b.driverPhone.replace(/\s/g, "")}`} className="hover:text-primary">{b.driverPhone}</a>} mono />
              </div>
              <div>
                <Row label="Ambulance" value={`${CATEGORY_LABELS[b.category]} · ${b.vehicle}`} />
              </div>
              <div>
                <Row
                  label="Request"
                  value={
                    request ? (
                      <Link href={`/admin/requests/${request.id}`} className="font-mono text-primary hover:underline">
                        {request.shortId}
                      </Link>
                    ) : (
                      "—"
                    )
                  }
                />
              </div>
            </dl>
          </section>

          {live ? (
            <section aria-labelledby="tracking" className="grid gap-2 rounded-xl bg-success/10 p-5 ring-1 ring-success/20">
              <h2 id="tracking" className="flex items-center gap-2 font-semibold">
                <span className="size-2 rounded-full bg-success" aria-hidden /> Live tracking
              </h2>
              <p className="text-sm">
                Last driver location 20 s ago. Tracking shows only from departure until the trip ends.
              </p>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <IconPhone className="size-4" aria-hidden /> Late or stuck? Call the driver first, then the user.
              </p>
            </section>
          ) : null}

          <section aria-labelledby="fare" className="grid gap-2 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 id="fare" className="font-semibold">Fare snapshot</h2>
            <dl>
              <Row label="Driver rate (frozen at acceptance)" value={ratePerKm(b.ratePaisePerKm)} mono />
              <Row label="Distance" value={`${b.distanceKm.toFixed(1)} km`} mono />
              <Row label="Agreed fare" value={inrFromPaise(b.agreedFarePaise)} mono />
              <Row label={`NGO commission (${b.commissionBps / 100}%)`} value={inrFromPaise(commission)} mono />
              <Row label="Payment" value={`${b.paymentMethod} · ${b.paymentStatus}`} />
            </dl>
            {b.cancelReason ? (
              <p className="text-sm text-muted-foreground">Cancel reason: {b.cancelReason}</p>
            ) : null}
          </section>
        </div>

        <div className="grid gap-5">
          <BookingActions initialStatus={b.status} scheduledStart={b.scheduledStart} />
          <section aria-labelledby="events" className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
            <h2 id="events" className="font-semibold">Timeline</h2>
            <EventTimeline events={[...(request?.events ?? []), ...b.events]} />
          </section>
        </div>
      </div>
    </main>
  )
}
