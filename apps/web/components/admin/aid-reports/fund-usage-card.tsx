import { cn } from "@workspace/ui/lib/utils"

import type { FundUsage } from "@/lib/admin-medical-aid-finance-content"

import { DashboardCard } from "../dashboard-card"
import { formatValue } from "../format"
import { TONE_FILL } from "../tone"

export function FundUsageCard({
  title,
  items,
}: {
  title: string
  items: FundUsage[]
}) {
  return (
    <DashboardCard title={title}>
      <ul className="grid gap-4">
        {items.map((u) => (
          <li key={u.label} className="grid gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span>{u.label}</span>
              <span className="font-mono text-xs tabular-nums">
                {u.percent.toFixed(1)}% ({formatValue(u.amount, "inr")})
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="presentation"
            >
              <div
                className={cn("h-full rounded-full", TONE_FILL[u.tone])}
                style={{ width: `${u.percent}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}
