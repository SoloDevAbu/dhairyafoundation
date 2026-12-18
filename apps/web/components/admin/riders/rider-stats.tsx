import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { formatDay, formatPaise, timeAgo } from "@/lib/admin/rider-meta"
import type { RiderDetail } from "@/lib/admin/riders"

export function RiderStats({ rider: r }: { rider: RiderDetail }) {
  const maxUnpaid = r.eligibility?.dues_summary.max_unpaid_cash_rides
  const stats = [
    {
      label: "Commission Due",
      value: formatPaise(r.commissionDuePaise),
      note: r.lastCommissionSettledAt
        ? `Last paid ${formatDay(r.lastCommissionSettledAt)}`
        : "Never settled",
    },
    {
      label: "Unpaid Cash Rides",
      value: maxUnpaid
        ? `${r.unpaidCashRides} / ${maxUnpaid}`
        : String(r.unpaidCashRides),
      note: r.isDuesBlocked
        ? "Blocked until dues are paid"
        : "Blocked when the limit is reached",
    },
    {
      label: "Online Earnings Payable",
      value: formatPaise(r.onlineEarningsPayablePaise),
      note: "Owed to the rider for online rides",
    },
    {
      label: "Last Location",
      value: timeAgo(r.lastLocationAt),
      note: r.lastOnlineAt
        ? `Last online ${timeAgo(r.lastOnlineAt)}`
        : "Never online",
    },
  ]

  return (
    <section
      aria-label="Rider summary"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {stats.map((s) => (
        <Card key={s.label}>
          <CardHeader>
            <CardDescription className="text-xs font-semibold text-foreground/80">
              {s.label}
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {s.value}
            </CardTitle>
            <CardDescription className="text-xs">{s.note}</CardDescription>
          </CardHeader>
        </Card>
      ))}
    </section>
  )
}
