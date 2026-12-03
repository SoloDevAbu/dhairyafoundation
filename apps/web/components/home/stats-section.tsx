import { Card, CardContent } from "@workspace/ui/components/card"
import { NumberTicker } from "@workspace/ui/components/number-ticker"

import { STATS } from "@/lib/site-content"

export function StatsSection() {
  return (
    <section aria-label="Impact in numbers" className="border-y bg-blush">
      <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-4 py-10 sm:gap-5 sm:px-6 lg:grid-cols-4 lg:py-14">
        {STATS.map((stat) => (
          <Card key={stat.label} className="sm:[--card-spacing:--spacing(6)]">
            <CardContent className="flex flex-col">
              <dd className="order-1 font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-primary sm:text-3xl">
                <NumberTicker value={stat.value} locale="en-IN" />
                {stat.suffix}
              </dd>
              <dt className="order-2 mt-1 text-sm font-semibold sm:text-base">
                {stat.label}
              </dt>
              <dd className="order-3 mt-1 text-xs text-muted-foreground sm:text-sm">
                {stat.note}
              </dd>
            </CardContent>
          </Card>
        ))}
      </dl>
    </section>
  )
}
