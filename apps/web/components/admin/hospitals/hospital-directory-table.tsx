import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import type { PartnerHospital } from "@/lib/admin-medical-aid-finance-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatValue } from "../format"

/** Show only the last 4 digits of an account number on screen. */
const maskAccount = (n: string) => `••••${n.slice(-4)}`

export function HospitalDirectoryTable({
  items,
}: {
  items: PartnerHospital[]
}) {
  return (
    <AdminTableCard minWidth="56rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Hospital &amp; City</TableHead>
          <TableHead className={ADMIN_TH}>Billing Contact Person</TableHead>
          <TableHead className={ADMIN_TH}>Verified Bank Details</TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>
            Cases Helped
          </TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>
            Total Aid Paid
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((h) => (
          <TableRow key={`${h.name}-${h.city}`}>
            <TableCell className="py-3">
              <div className="grid gap-0.5">
                <span>{h.name}</span>
                <span className="text-xs font-medium text-muted-foreground">
                  {h.city}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <div className="grid gap-0.5">
                <span>{h.contactName}</span>
                <a
                  href={`tel:${h.contactPhone.replace(/\s/g, "")}`}
                  className="w-fit font-mono text-xs text-muted-foreground hover:text-primary"
                >
                  {h.contactPhone}
                </a>
              </div>
            </TableCell>
            <TableCell className="font-mono text-xs font-semibold">
              {h.bank} · A/C{" "}
              <span aria-label={`ending ${h.accountNumber.slice(-4)}`}>
                {maskAccount(h.accountNumber)}
              </span>{" "}
              · {h.ifsc}
            </TableCell>
            <TableCell className="text-right tabular-nums">
              {h.casesHelped}
            </TableCell>
            <TableCell className="text-right font-mono text-success tabular-nums">
              {formatValue(h.totalAidPaid, "inr")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </AdminTableCard>
  )
}
