import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { ADMIN_TH, AdminTableCard } from "@/components/admin/admin-table-card"
import { EventTimeline } from "@/components/admin/ambulance/event-timeline"
import { SampleDataNote } from "@/components/admin/ambulance/sample-data-note"
import { SectionHeader } from "@/components/admin/section-header"
import { TonePill } from "@/components/admin/tone-pill"
import {
  AMBULANCE_BOOKINGS,
  AMBULANCE_REQUESTS,
  CATEGORY_LABELS,
  formatIstDateTime,
  formatIstTime,
  inrFromPaise,
  ratePerKm,
  REQUEST_STATUS_META,
  RESPONSE_STATUS_META,
} from "@/lib/admin-ambulance-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Request Details",
  description: "Request, driver responses and booking timeline.",
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5 rounded-lg bg-secondary/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-lg font-semibold">{value}</dd>
    </div>
  )
}

export default async function RequestDetailPage({ params }: PageProps<"/admin/requests/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const r = AMBULANCE_REQUESTS.find((x) => x.id === id)
  if (!r) notFound()

  const meta = REQUEST_STATUS_META[r.status]
  const booking = r.bookingId ? AMBULANCE_BOOKINGS.find((b) => b.id === r.bookingId) : undefined
  const accepted = r.responses.filter((x) =>
    ["accepted", "selected", "not_selected"].includes(x.status)
  ).length

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title={`Request ${r.shortId}`}
        description={`${r.city} · ${r.pickupArea} → ${r.destinationArea} · ${r.distanceKm.toFixed(1)} km`}
        action={<TonePill tone={meta.tone}>{meta.label}</TonePill>}
      />
      <SampleDataNote />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Invited" value={String(r.recipients)} />
        <Stat label="Delivered" value={`${r.delivered}/${r.recipients}`} />
        <Stat label="Accepted" value={String(accepted)} />
        <Stat label="Created" value={formatIstTime(r.createdAt)} />
        <Stat label="Deadline" value={formatIstTime(r.expiresAt)} />
      </dl>

      {booking ? (
        <p className="rounded-xl bg-success/10 p-4 text-sm ring-1 ring-success/20">
          Booked as{" "}
          <Link href={`/admin/bookings/${booking.code}`} className="font-mono font-semibold text-primary hover:underline">
            {booking.code}
          </Link>{" "}
          with {booking.driver} for {formatIstDateTime(booking.scheduledStart)}.
        </p>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section aria-labelledby="responses" className="grid gap-3">
          <h2 id="responses" className="text-lg font-semibold">
            Driver responses
          </h2>
          <AdminTableCard minWidth="40rem">
            <TableHeader>
              <TableRow>
                <TableHead className={ADMIN_TH}>Driver</TableHead>
                <TableHead className={ADMIN_TH}>Category</TableHead>
                <TableHead className={`${ADMIN_TH} text-right`}>Rate</TableHead>
                <TableHead className={`${ADMIN_TH} text-right`}>Estimate</TableHead>
                <TableHead className={ADMIN_TH}>Status</TableHead>
                <TableHead className={ADMIN_TH}>At</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.responses.map((x) => {
                const m = RESPONSE_STATUS_META[x.status]
                return (
                  <TableRow key={x.responseId}>
                    <TableCell className="font-medium">{x.driver}</TableCell>
                    <TableCell>{CATEGORY_LABELS[x.category]}</TableCell>
                    <TableCell className="text-right font-mono">{ratePerKm(x.ratePaisePerKm)}</TableCell>
                    <TableCell className="text-right font-mono">{inrFromPaise(x.estimatePaise)}</TableCell>
                    <TableCell>
                      <TonePill tone={m.tone} size="sm">{m.label}</TonePill>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {x.at ? formatIstTime(x.at) : "—"}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </AdminTableCard>
          <p className="text-xs text-muted-foreground">
            Quotes freeze when a driver accepts. Accepting reserves no time; only the
            user&apos;s confirmation does.
          </p>
        </section>

        <section
          aria-labelledby="timeline"
          className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
        >
          <h2 id="timeline" className="font-semibold">
            Timeline
          </h2>
          <EventTimeline events={r.events} />
        </section>
      </div>
    </main>
  )
}
