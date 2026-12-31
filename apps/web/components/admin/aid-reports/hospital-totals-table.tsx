import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import type { PlaceTotal } from "@/lib/admin/aid-report-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatValue } from "../format"

export function HospitalTotalsTable({ items }: { items: PlaceTotal[] }) {
  return (
    <AdminTableCard minWidth="26rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Hospital</TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>
            Cases paid
          </TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>
            Total paid
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((h) => (
          <TableRow key={`${h.name}-${h.city}`}>
            <TableCell className="max-w-48 py-3 xl:max-w-72">
              <p className="truncate">{h.name}</p>
              <p className="truncate text-xs text-muted-foreground">{h.city}</p>
            </TableCell>
            <TableCell className="text-right tabular-nums">{h.cases}</TableCell>
            <TableCell className="text-right font-mono tabular-nums">
              {formatValue(h.paid, "inr")}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </AdminTableCard>
  )
}
