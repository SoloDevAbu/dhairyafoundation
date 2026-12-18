import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  type AmbulanceRequestRow,
  formatIstDateTime,
  REQUEST_STATUS_META,
} from "@/lib/admin-ambulance-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Requests monitor rows: coarse route only, counts and deadline. */
export function RequestsTable({ items }: { items: AmbulanceRequestRow[] }) {
  return (
    <AdminTableCard minWidth="64rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Request</TableHead>
          <TableHead className={ADMIN_TH}>Created (IST)</TableHead>
          <TableHead className={ADMIN_TH}>Route</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Invited</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Delivered</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Accepted</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Declined</TableHead>
          <TableHead className={ADMIN_TH}>Deadline</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => {
          const meta = REQUEST_STATUS_META[r.status]
          const accepted = r.responses.filter(
            (x) => x.status === "accepted" || x.status === "selected" || x.status === "not_selected"
          ).length
          const declined = r.responses.filter(
            (x) => x.status === "rejected" || x.status === "withdrawn"
          ).length
          return (
            <TableRow key={r.id}>
              <TableCell>
                <Link
                  href={`/admin/requests/${r.id}`}
                  className="font-mono text-sm font-semibold text-primary hover:underline"
                >
                  {r.shortId}
                </Link>
                <p className="text-xs text-muted-foreground">{r.city}</p>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {formatIstDateTime(r.createdAt)}
              </TableCell>
              <TableCell className="text-sm">
                {r.pickupArea} → {r.destinationArea}
                <p className="text-xs text-muted-foreground">{r.distanceKm.toFixed(1)} km</p>
              </TableCell>
              <TableCell>
                <TonePill tone={meta.tone}>{meta.label}</TonePill>
              </TableCell>
              <TableCell className="text-right font-mono">{r.recipients}</TableCell>
              <TableCell className="text-right font-mono">
                {r.delivered}
                {r.failedDeliveries > 0 ? (
                  <span className="block text-xs text-warning">{r.failedDeliveries} failed</span>
                ) : null}
              </TableCell>
              <TableCell className="text-right font-mono text-success">{accepted}</TableCell>
              <TableCell className="text-right font-mono">{declined}</TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {r.status === "collecting" ? formatIstDateTime(r.expiresAt) : "—"}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
