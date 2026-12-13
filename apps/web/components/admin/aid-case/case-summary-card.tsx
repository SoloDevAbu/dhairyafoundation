import type { AidCase } from "@/lib/admin-aid-case-content"

import { DashboardCard } from "../dashboard-card"

export function CaseSummaryCard({ aidCase }: { aidCase: AidCase }) {
  const rows = [
    { label: "Source", value: aidCase.source },
    { label: "Submitted", value: aidCase.submittedOn, mono: true },
    { label: "Assigned Verifier", value: aidCase.verifier ?? "Unassigned" },
    { label: "Payment Rule", value: aidCase.paymentRule, success: true },
  ]

  return (
    <DashboardCard title="Assignment & Quick Summary">
      <dl className="grid gap-3 text-sm">
        {rows.map((r) => (
          <div
            key={r.label}
            className="flex items-center justify-between gap-4"
          >
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd
              className={
                r.success
                  ? "text-right text-success"
                  : r.mono
                    ? "text-right font-mono"
                    : "text-right"
              }
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
    </DashboardCard>
  )
}
