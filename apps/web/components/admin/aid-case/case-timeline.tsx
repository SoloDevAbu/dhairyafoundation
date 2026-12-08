import { cn } from "@workspace/ui/lib/utils"

import type { TimelineEvent } from "@/lib/admin-aid-case-content"

import { DashboardCard } from "../dashboard-card"
import { TONE_FILL } from "../tone"

export function CaseTimeline({ events }: { events: TimelineEvent[] }) {
  return (
    <DashboardCard title="Timeline">
      <ol className="relative grid gap-5 border-l border-border pl-5">
        {events.map((e) => (
          <li key={`${e.at}-${e.title}`} className="relative grid gap-0.5">
            <span
              className={cn(
                "absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full ring-4 ring-card",
                TONE_FILL[e.tone]
              )}
              aria-hidden
            />
            <p className="text-sm font-semibold">{e.title}</p>
            {e.detail ? (
              <p className="text-sm text-muted-foreground">{e.detail}</p>
            ) : null}
            <p className="font-mono text-xs text-muted-foreground">{e.at}</p>
          </li>
        ))}
      </ol>
    </DashboardCard>
  )
}
