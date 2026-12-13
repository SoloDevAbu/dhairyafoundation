import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import {
  AVAILABILITY_META,
  ELIGIBILITY_META,
  type DonorEligibility,
  type VerifiedDonor,
} from "@/lib/admin-donors-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatDate } from "../format"
import { TonePill } from "../tone-pill"

export type DonorRow = VerifiedDonor & {
  nextEligible: string
  eligibility: DonorEligibility
}

const COLUMNS = [
  "Donor",
  "Group",
  "City & Area",
  "Last Donation",
  "Next Eligible",
  "Total Donations",
  "Times Contacted",
  "Eligibility",
  "Availability",
]

export function DonorsTable({ items }: { items: DonorRow[] }) {
  return (
    <AdminTableCard minWidth="64rem">
      <TableHeader>
        <TableRow>
          {COLUMNS.map((c) => (
            <TableHead key={c} className={ADMIN_TH}>
              {c}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.length === 0 ? (
          <TableRow className="hover:bg-transparent">
            <TableCell
              colSpan={COLUMNS.length}
              className="py-10 text-center text-muted-foreground"
            >
              No donors match these filters.
            </TableCell>
          </TableRow>
        ) : (
          items.map((d) => {
            const eligible = d.eligibility === "eligible"
            return (
              <TableRow key={d.id}>
                <TableCell className="py-3">
                  <div className="grid gap-0.5">
                    <span className="font-semibold">{d.name}</span>
                    <a
                      href={`tel:${d.phone.replace(/\s/g, "")}`}
                      className="w-fit font-mono text-xs text-muted-foreground hover:text-primary"
                    >
                      {d.phone}
                    </a>
                  </div>
                </TableCell>
                <TableCell className="font-mono font-bold text-primary">
                  {d.bloodGroup}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {d.city} · {d.area}
                </TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">
                  {formatDate(d.lastDonated)}
                </TableCell>
                <TableCell
                  className={cn(
                    "font-mono text-xs whitespace-nowrap",
                    eligible && "text-success"
                  )}
                >
                  {eligible ? "Eligible Now" : formatDate(d.nextEligible)}
                </TableCell>
                <TableCell className="tabular-nums">
                  {d.totalDonations}
                </TableCell>
                <TableCell className="tabular-nums">
                  {d.timesContacted}
                </TableCell>
                <TableCell>
                  <TonePill
                    size="sm"
                    tone={ELIGIBILITY_META[d.eligibility].tone}
                  >
                    {ELIGIBILITY_META[d.eligibility].label}
                  </TonePill>
                </TableCell>
                <TableCell>
                  <TonePill
                    size="sm"
                    tone={AVAILABILITY_META[d.availability].tone}
                  >
                    {AVAILABILITY_META[d.availability].label}
                  </TonePill>
                </TableCell>
              </TableRow>
            )
          })
        )}
      </TableBody>
    </AdminTableCard>
  )
}
