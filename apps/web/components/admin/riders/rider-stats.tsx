import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { formatJoined, type Rider } from "@/lib/admin-riders-content"

import { formatValue } from "../format"

export function RiderStats({ rider: r }: { rider: Rider }) {
  const stats = [
    {
      label: "Rating",
      value: `${r.rating.toFixed(1)} ★`,
      note: `${formatValue(r.ratingCount, "count")} ratings`,
    },
    {
      label: "Total Trips",
      value: formatValue(r.trips, "count"),
      note: `Since ${formatJoined(r.joined)}`,
    },
    {
      label: "Lifetime Earnings",
      value: formatValue(r.earnings.lifetime, "inr"),
      note: `${formatValue(r.earnings.thisMonth, "inr")} this month`,
    },
    {
      label: "Pending Payout",
      value: formatValue(r.earnings.pendingPayout, "inr"),
      note: `via ${r.payout.method}`,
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
