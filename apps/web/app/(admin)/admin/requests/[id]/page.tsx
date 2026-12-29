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
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { EventTimeline } from "@/components/admin/ambulance/event-timeline"
import { AutoRefresh } from "@/components/admin/auto-refresh"
import { SectionHeader } from "@/components/admin/section-header"
import { TonePill } from "@/components/admin/tone-pill"
import { getRequestDetail } from "@/lib/admin/ambulance-ops"
import {
  formatKm,
  formatTime,
  REQUEST_STATUS_META,
  RESPONSE_STATUS_META,
} from "@/lib/admin/ambulance-ops-meta"
import { CATEGORY_LABELS, ratePerKm } from "@/lib/admin/driver-review-meta"
import {
  formatDateTime,
  formatPaise,
  formatPhone,
} from "@/lib/admin/rider-meta"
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

export default async function RequestDetailPage({
  params,
}: PageProps<"/admin/requests/[id]">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const { id } = await params
  const r = await getRequestDetail(id)
  if (r === null) notFound()
  if ("error" in r) {
    return (
      <main className="mx-auto grid w-full max-w-7xl content-start p-4 sm:p-6 lg:p-8">
        <AdminLoadError />
      </main>
    )
  }

  const meta = REQUEST_STATUS_META[r.status]
  const accepted = r.responses.filter((x) =>
    ["accepted", "selected", "not_selected"].includes(x.status)
  ).length

  return (
    <main className="mx-auto grid w-full max-w-7xl grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      {r.status === "collecting" ? (
        <AutoRefresh
          seconds={10}
          tables={["ambulance_requests", "driver_responses"]}
        />
      ) : null}
      <SectionHeader
        as="page"
        title={`Request from ${r.requester}`}
        description={`${r.city} · ${r.pickupArea} → ${r.destinationArea} · ${formatKm(r.distanceMetres)}`}
        action={<TonePill tone={meta.tone}>{meta.label}</TonePill>}
      />

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Sent to" value={String(r.responses.length)} />
        <Stat label="Accepted" value={String(accepted)} />
        <Stat label="Created" value={formatDateTime(r.createdAt)} />
        <Stat label="Deadline" value={formatTime(r.expiresAt)} />
      </dl>

      {r.booking ? (
        <p className="rounded-xl bg-success/10 p-4 text-sm ring-1 ring-success/20">
          Booked as{" "}
          <Link
            href={`/admin/bookings/${r.booking.id}`}
            className="font-mono font-semibold text-primary hover:underline"
          >
            {r.booking.code}
          </Link>{" "}
          for {formatDateTime(r.booking.scheduledStart)}.
        </p>
      ) : null}
      {r.status === "no_drivers_available" ? (
        <p className="rounded-xl bg-warning/10 p-4 text-sm">
          No driver took this request. Call the user on{" "}
          <a
            href={`tel:${r.requesterPhone}`}
            className="font-mono font-semibold hover:underline"
          >
            {formatPhone(r.requesterPhone)}
          </a>{" "}
          and help them another way.
        </p>
      ) : null}
      {r.cancellationReason ? (
        <p className="text-sm text-muted-foreground">
          Cancel reason: {r.cancellationReason}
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
                <TableHead className={`${ADMIN_TH} text-right`}>
                  Estimate
                </TableHead>
                <TableHead className={ADMIN_TH}>Status</TableHead>
                <TableHead className={ADMIN_TH}>At</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.responses.map((x) => {
                const m = RESPONSE_STATUS_META[x.status]
                return (
                  <TableRow key={x.id}>
                    <TableCell className="font-medium">
                      <Link
                        href={`/admin/riders/${x.riderId}`}
                        className="hover:text-primary hover:underline"
                      >
                        {x.driver}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {x.category ? CATEGORY_LABELS[x.category] : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {x.ratePaisePerKm ? ratePerKm(x.ratePaisePerKm) : "—"}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {x.estimatePaise ? formatPaise(x.estimatePaise) : "—"}
                    </TableCell>
                    <TableCell>
                      <TonePill tone={m.tone} size="sm">
                        {m.label}
                      </TonePill>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatTime(x.at)}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </AdminTableCard>
          <p className="text-xs text-muted-foreground">
            Quotes freeze when a driver accepts. Accepting reserves no time;
            only the user&apos;s confirmation does.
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
