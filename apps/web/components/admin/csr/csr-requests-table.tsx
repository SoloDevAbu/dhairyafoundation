import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  CSR_REQUEST_STATUS_META,
  type CsrRequest,
  csrItemTitle,
  formatCsrDate,
  formatInr,
} from "@/lib/csr-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Company sponsor requests list. */
export function CsrRequestsTable({ items }: { items: CsrRequest[] }) {
  return (
    <AdminTableCard minWidth="60rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Request</TableHead>
          <TableHead className={ADMIN_TH}>Company</TableHead>
          <TableHead className={ADMIN_TH}>Contact</TableHead>
          <TableHead className={ADMIN_TH}>Project / event</TableHead>
          <TableHead className={`${ADMIN_TH} text-right`}>Proposed</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Received</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => {
          const meta = CSR_REQUEST_STATUS_META[r.status]
          return (
            <TableRow key={r.id}>
              <TableCell>
                <Link
                  href={`/admin/csr/requests/${r.id}`}
                  className="font-mono text-sm font-semibold text-primary hover:underline"
                >
                  {r.id}
                </Link>
              </TableCell>
              <TableCell className="font-medium">{r.company}</TableCell>
              <TableCell className="text-sm">
                {r.contactPerson}
                <p className="text-xs text-muted-foreground">{r.email}</p>
              </TableCell>
              <TableCell className="max-w-72 truncate text-sm">
                {r.itemId === "general" ? "General CSR grant" : csrItemTitle(r.itemId)}
              </TableCell>
              <TableCell className="text-right font-mono">
                {formatInr(r.agreedAmountInr ?? r.proposedAmountInr)}
              </TableCell>
              <TableCell>
                <TonePill tone={meta.tone}>{meta.label}</TonePill>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">{formatCsrDate(r.createdAt)}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
