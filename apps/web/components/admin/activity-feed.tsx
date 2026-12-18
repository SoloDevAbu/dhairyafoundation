import { cn } from "@workspace/ui/lib/utils"

import type { ActivityItem } from "@/lib/admin-dashboard-content"

import { TONE_FILL } from "./tone"

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <ol className="grid gap-4">
      {items.map((item) => (
        <li key={item.id} className="flex gap-3">
          <span
            className={cn(
              "mt-2 size-2 shrink-0 rounded-full",
              TONE_FILL[item.tone]
            )}
            aria-hidden
          />
          <p className="text-sm text-foreground/80">
            {item.parts.map((part, i) =>
              typeof part === "string" ? (
                part
              ) : (
                <strong key={i} className="font-semibold text-foreground">
                  {part.strong}
                </strong>
              )
            )}{" "}
            · <span className="text-muted-foreground">{item.time}</span>
          </p>
        </li>
      ))}
    </ol>
  )
}
