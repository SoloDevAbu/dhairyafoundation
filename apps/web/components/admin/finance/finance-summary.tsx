import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { formatValue } from "../format"

export function FinanceSummary({
  items,
}: {
  items: readonly { label: string; value: number }[]
}) {
  return (
    <section
      aria-label="Finance summary"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      {items.map((s) => (
        <Card key={s.label}>
          <CardHeader>
            <CardDescription className="text-xs font-semibold text-foreground/80">
              {s.label}
            </CardDescription>
            <CardTitle className="text-2xl font-semibold tabular-nums">
              {formatValue(s.value, "inr")}
            </CardTitle>
          </CardHeader>
        </Card>
      ))}
    </section>
  )
}
