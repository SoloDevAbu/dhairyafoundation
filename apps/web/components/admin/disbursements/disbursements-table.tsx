import Link from "next/link"

import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import {
  DISBURSEMENT_STATUS_META,
  type Disbursement,
} from "@/lib/admin-medical-aid-finance-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatDate, formatValue } from "../format"
import { TonePill } from "../tone-pill"

export function DisbursementsTable({ items }: { items: Disbursement[] }) {
  return (
    <AdminTableCard minWidth="52rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Application ID</TableHead>
          <TableHead className={ADMIN_TH}>Hospital</TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>Amount</TableHead>
          <TableHead className={ADMIN_TH}>Date</TableHead>
          <TableHead className={ADMIN_TH}>UTR / Reference</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((d) => {
          const status = DISBURSEMENT_STATUS_META[d.status]
          return (
            <TableRow key={d.applicationId}>
              <TableCell className="py-3 font-mono text-xs">
                <Link
                  href={`/admin/aid-applications/${d.applicationId}`}
                  className="underline-offset-4 hover:text-primary hover:underline"
                >
                  {d.applicationId}
                </Link>
              </TableCell>
              <TableCell>{d.hospital}</TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                {formatValue(d.amount, "inr")}
              </TableCell>
              <TableCell className="font-mono text-xs">
                {formatDate(d.date)}
              </TableCell>
              <TableCell className="font-mono text-xs">
                {d.utr ?? (
                  <span className="text-muted-foreground">
                    —<span className="sr-only">Not paid yet</span>
                  </span>
                )}
              </TableCell>
              <TableCell>
                <TonePill tone={status.tone} size="sm">
                  {status.label}
                </TonePill>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
