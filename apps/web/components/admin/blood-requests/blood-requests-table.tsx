import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { URGENCY_META } from "@/lib/admin-aid-applications-content"
import {
  BLOOD_REQUEST_STATUS_META,
  type BloodRequest,
} from "@/lib/admin-blood-requests-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatAgo } from "../format"
import { TonePill } from "../tone-pill"

export function BloodRequestsTable({ items }: { items: BloodRequest[] }) {
  return (
    <AdminTableCard minWidth="64rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Request ID</TableHead>
          <TableHead className={ADMIN_TH}>Patient</TableHead>
          <TableHead className={ADMIN_TH}>Group</TableHead>
          <TableHead className={ADMIN_TH}>Units</TableHead>
          <TableHead className={ADMIN_TH}>Hospital</TableHead>
          <TableHead className={ADMIN_TH}>City</TableHead>
          <TableHead className={ADMIN_TH}>Urgency</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Assigned Admin</TableHead>
          <TableHead className={ADMIN_TH}>Time</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.length === 0 ? (
          <TableRow>
            <TableCell
              colSpan={10}
              className="py-10 text-center text-muted-foreground"
            >
              No requests match these filters.
            </TableCell>
          </TableRow>
        ) : (
          items.map((r) => {
            const urgency = URGENCY_META[r.urgency]
            const status = BLOOD_REQUEST_STATUS_META[r.status]
            return (
              <TableRow key={r.id}>
                <TableCell className="py-3">
                  <Link
                    href={`/admin/blood-requests/${r.id}`}
                    className="font-mono text-primary underline-offset-4 hover:underline"
                  >
                    {r.id}
                  </Link>
                </TableCell>
                <TableCell>{r.patient}</TableCell>
                <TableCell className="font-mono font-bold text-primary">
                  {r.bloodGroup}
                </TableCell>
                <TableCell className="tabular-nums">{r.units}</TableCell>
                <TableCell>{r.hospital}</TableCell>
                <TableCell>{r.city}</TableCell>
                <TableCell>
                  <TonePill tone={urgency.tone} size="sm">
                    {urgency.label}
                  </TonePill>
                </TableCell>
                <TableCell>
                  <TonePill tone={status.tone} size="sm">
                    {status.label}
                  </TonePill>
                </TableCell>
                <TableCell>{r.assignedAdmin}</TableCell>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {formatAgo(r.ageMinutes)}
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </AdminTableCard>
  )
}
