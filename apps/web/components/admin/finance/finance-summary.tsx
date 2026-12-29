import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

export function FinanceSummary({
  items,
}: {
  items: readonly { label: string; value: string }[]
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
              {s.value}
            </CardTitle>
          </CardHeader>
        </Card>
      ))}
    </section>
  )
}
