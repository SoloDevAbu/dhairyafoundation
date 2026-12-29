import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  BOOKING_STATUS_META,
  formatTime,
  isLate,
  type BookingRow,
} from "@/lib/admin/ambulance-ops-meta"
import { CATEGORY_LABELS } from "@/lib/admin/driver-review-meta"
import { formatDateTime, formatPaise } from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Bookings board rows: time window, parties, status and fare. */
export function BookingsTable({ items }: { items: BookingRow[] }) {
  return (
    <AdminTableCard minWidth="64rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Booking</TableHead>
          <TableHead className={ADMIN_TH}>Pickup time (IST)</TableHead>
          <TableHead className={ADMIN_TH}>User</TableHead>
          <TableHead className={ADMIN_TH}>Driver</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Payment</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Fare</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((b) => {
          const meta = BOOKING_STATUS_META[b.status]
          return (
            <TableRow key={b.id}>
              <TableCell>
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="font-mono text-sm font-semibold text-primary hover:underline"
                >
                  {b.code}
                </Link>
                <p className="text-xs text-muted-foreground">{b.city ?? "—"}</p>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {formatDateTime(b.scheduledStart ?? b.createdAt)}
                <p className="text-xs text-muted-foreground">
                  {b.scheduledStart
                    ? `until ${formatTime(b.expectedEnd)}`
                    : "booked for now"}
                  {b.revision > 1 ? ` · changed ${b.revision - 1}×` : ""}
                </p>
              </TableCell>
              <TableCell className="text-sm">{b.user}</TableCell>
              <TableCell className="text-sm">
                {b.driver ?? "—"}
                <p className="text-xs text-muted-foreground">
                  {[b.category && CATEGORY_LABELS[b.category], b.vehicle]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1.5">
                  <TonePill tone={meta.tone}>{meta.label}</TonePill>
                  {isLate(b) ? <TonePill tone="warning">Late</TonePill> : null}
                </div>
              </TableCell>
              <TableCell className="text-sm capitalize">
                {b.paymentMethod}
                {b.paid ? " · paid" : ""}
              </TableCell>
              <TableCell className="text-right font-mono font-semibold">
                {formatPaise(b.farePaise)}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
