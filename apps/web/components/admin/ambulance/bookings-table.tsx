import Link from "next/link"
import { IconFlag } from "@tabler/icons-react"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  BOOKING_STATUS_META,
  type BookingRow,
  CATEGORY_LABELS,
  formatIstDateTime,
  formatIstTime,
  inrFromPaise,
} from "@/lib/admin-ambulance-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Bookings board rows: time window, parties, status and agreed fare. */
export function BookingsTable({ items }: { items: BookingRow[] }) {
  return (
    <AdminTableCard minWidth="64rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Booking</TableHead>
          <TableHead className={ADMIN_TH}>Scheduled (IST)</TableHead>
          <TableHead className={ADMIN_TH}>User</TableHead>
          <TableHead className={ADMIN_TH}>Driver</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Payment</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Agreed fare</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((b) => {
          const meta = BOOKING_STATUS_META[b.status]
          return (
            <TableRow key={b.id}>
              <TableCell>
                <Link
                  href={`/admin/bookings/${b.code}`}
                  className="font-mono text-sm font-semibold text-primary hover:underline"
                >
                  {b.code}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {b.city} · {b.pickupArea}
                </p>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {formatIstDateTime(b.scheduledStart)}
                <p className="text-xs text-muted-foreground">
                  until {formatIstTime(b.expectedEnd)}
                  {b.revision > 1 ? ` · rev ${b.revision}` : ""}
                </p>
              </TableCell>
              <TableCell className="text-sm">{b.user}</TableCell>
              <TableCell className="text-sm">
                {b.driver}
                <p className="text-xs text-muted-foreground">
                  {CATEGORY_LABELS[b.category]} · {b.vehicle}
                </p>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center gap-1.5">
                  <TonePill tone={meta.tone}>{meta.label}</TonePill>
                  {b.flag ? (
                    <span title={b.flag} className="inline-flex items-center text-warning">
                      <IconFlag className="size-4" aria-label="Flagged" />
                    </span>
                  ) : null}
                </div>
              </TableCell>
              <TableCell className="text-sm capitalize">
                {b.paymentMethod} · {b.paymentStatus}
              </TableCell>
              <TableCell className="text-right font-mono font-semibold">
                {inrFromPaise(b.agreedFarePaise)}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
