import type { AidCase } from "@/lib/admin-aid-case-content"

import { DashboardCard } from "../dashboard-card"
import { formatValue } from "../format"

export function CasePayment({ aidCase }: { aidCase: AidCase }) {
  const paid = aidCase.status === "paid" || aidCase.status === "closed"
  const rows = [
    {
      label: "Total hospital estimate",
      value: formatValue(aidCase.hospitalEstimate, "inr"),
    },
    {
      label: "Aid requested",
      value: formatValue(aidCase.amountRequested, "inr"),
    },
    {
      label: "Family / other sources",
      value: formatValue(
        Math.max(aidCase.hospitalEstimate - aidCase.amountRequested, 0),
        "inr"
      ),
    },
    { label: "Payee", value: aidCase.hospitalFull },
    {
      label: "Payment status",
      value: paid ? "Paid to hospital" : "Awaiting committee sanction",
    },
  ]

  return (
    <DashboardCard
      title="Payment"
      description="Aid is always paid directly to the hospital, never to the family."
    >
      <dl className="grid gap-3 text-sm">
        {rows.map((r) => (
          <div
            key={r.label}
            className="flex items-center justify-between gap-4 border-b pb-3 last:border-0 last:pb-0"
          >
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="text-right font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
    </DashboardCard>
  )
}
