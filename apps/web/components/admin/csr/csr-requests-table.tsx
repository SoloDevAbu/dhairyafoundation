import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { formatPaise } from "@/lib/admin/rider-meta"
import { formatCsrDate } from "@/lib/csr-content"
import { CSR_REQUEST_STATUS_META, type CsrRequest } from "@/lib/csr-requests"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Companies that want to donate their CSR funds. */
export function CsrRequestsTable({ items }: { items: CsrRequest[] }) {
  return (
    <AdminTableCard minWidth="52rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Request</TableHead>
          <TableHead className={ADMIN_TH}>Company</TableHead>
          <TableHead className={ADMIN_TH}>Contact</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Amount</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Sent on</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => {
          const meta = CSR_REQUEST_STATUS_META[r.status]
          return (
            <TableRow key={r.reference}>
              <TableCell>
                <Link
                  href={`/admin/csr/requests/${r.reference}`}
                  className="font-mono text-sm font-semibold text-primary hover:underline"
                >
                  {r.reference}
                </Link>
              </TableCell>
              <TableCell className="font-medium">{r.companyName}</TableCell>
              <TableCell className="text-sm">
                {r.contactPerson}
                <p className="font-mono text-xs text-muted-foreground">
                  {r.phone}
                </p>
              </TableCell>
              <TableCell className="text-right font-mono">
                {formatPaise(r.payment?.amountPaise ?? r.amountPaise)}
              </TableCell>
              <TableCell>
                <TonePill tone={meta.tone}>{meta.label}</TonePill>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {formatCsrDate(r.createdAt)}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
