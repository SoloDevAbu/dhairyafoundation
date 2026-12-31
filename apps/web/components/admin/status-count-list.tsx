import { cn } from "@workspace/ui/lib/utils"

import type { StatusCount } from "@/lib/admin-dashboard-content"

import { TONE_SOFT } from "./tone"

/** Pipeline stages with a tinted count chip on the right. */
export function StatusCountList({ items }: { items: StatusCount[] }) {
  return (
    <dl className="grid gap-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-center justify-between gap-3"
        >
          <dt className="text-sm text-foreground/80">{item.label}</dt>
          <dd
            className={cn(
              "min-w-9 rounded-md px-2 py-0.5 text-center font-mono text-xs font-semibold tabular-nums",
              TONE_SOFT[item.tone]
            )}
          >
            {item.count}
          </dd>
        </div>
      ))}
    </dl>
  )
}
