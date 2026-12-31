import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  formatKm,
  REQUEST_STATUS_META,
  type RequestRow,
} from "@/lib/admin/ambulance-ops-meta"
import { formatDateTime } from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Requests monitor rows: coarse route only, counts and deadline. */
export function RequestsTable({ items }: { items: RequestRow[] }) {
  return (
    <AdminTableCard minWidth="64rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>User</TableHead>
          <TableHead className={ADMIN_TH}>Created (IST)</TableHead>
          <TableHead className={ADMIN_TH}>Route</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Sent to</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Delivered</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Accepted</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Declined</TableHead>
          <TableHead className={ADMIN_TH}>Deadline / booking</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => {
          const meta = REQUEST_STATUS_META[r.status]
          return (
            <TableRow key={r.id}>
              <TableCell>
                <Link
                  href={`/admin/requests/${r.id}`}
                  className="text-sm font-semibold text-primary hover:underline"
                >
                  {r.requester}
                </Link>
                <p className="text-xs text-muted-foreground">{r.city}</p>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {formatDateTime(r.createdAt)}
              </TableCell>
              <TableCell className="text-sm">
                {r.pickupArea} → {r.destinationArea}
                <p className="text-xs text-muted-foreground">
                  {formatKm(r.distanceMetres)}
                </p>
              </TableCell>
              <TableCell>
                <TonePill tone={meta.tone}>{meta.label}</TonePill>
              </TableCell>
              <TableCell className="text-right font-mono">
                {r.recipients}
              </TableCell>
              <TableCell className="text-right font-mono">
                {r.delivered}
                {r.failedDeliveries > 0 ? (
                  <span className="block text-xs text-warning">
                    {r.failedDeliveries} failed
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="text-right font-mono text-success">
                {r.accepted}
              </TableCell>
              <TableCell className="text-right font-mono">
                {r.declined}
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {r.booking ? (
                  <Link
                    href={`/admin/bookings/${r.booking.id}`}
                    className="font-mono text-primary hover:underline"
                  >
                    {r.booking.code}
                  </Link>
                ) : r.status === "collecting" ? (
                  formatDateTime(r.expiresAt)
                ) : (
                  "—"
                )}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
