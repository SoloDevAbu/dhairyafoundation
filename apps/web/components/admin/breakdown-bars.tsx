import { cn } from "@workspace/ui/lib/utils"

import type { BreakdownItem } from "@/lib/admin-dashboard-content"

import { TONE_FILL } from "./tone"

type BreakdownBarsProps = {
  items: BreakdownItem[]
  /**
   * inline: label · bar · value on one row (compact lists).
   * stacked: label + value above a full-width bar (long labels).
   */
  layout?: "inline" | "stacked"
  /** Optional unit appended to each value, e.g. "%". */
  unit?: string
  /** Two columns on wider cards (e.g. blood groups). */
  columns?: 1 | 2
  /** Label column width for the inline layout, so bars line up. */
  labelWidth?: string
  /** Monospace labels (codes such as blood groups). */
  monoLabels?: boolean
  className?: string
}

/** Horizontal bar breakdown; widths are relative to the largest value. */
export function BreakdownBars({
  items,
  layout = "inline",
  unit = "",
  columns = 1,
  labelWidth = "6rem",
  monoLabels = false,
  className,
}: BreakdownBarsProps) {
  const max = Math.max(...items.map((i) => i.value), 1)

  return (
    <ul
      className={cn(
        "grid gap-x-6",
        layout === "stacked" ? "gap-y-4" : "gap-y-3",
        columns === 2 && "sm:grid-cols-2",
        className
      )}
    >
      {items.map((item) => {
        const bar = (
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
            role="presentation"
          >
            <div
              className={cn("h-full rounded-full", TONE_FILL[item.tone])}
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </div>
        )
        const value = (
          <span className="font-mono text-xs font-medium tabular-nums">
            {item.value.toLocaleString("en-IN")}
            {unit}
          </span>
        )

        return layout === "stacked" ? (
          <li key={item.label} className="grid gap-1.5">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-sm text-foreground/80">{item.label}</span>
              {value}
            </div>
            {bar}
          </li>
        ) : (
          <li
            key={item.label}
            className="grid items-center gap-3 text-xs sm:text-sm"
            style={{ gridTemplateColumns: `${labelWidth} 1fr 2.5rem` }}
          >
            <span
              className={cn(
                "text-muted-foreground",
                monoLabels && "font-mono font-medium text-foreground"
              )}
            >
              {item.label}
            </span>
            {bar}
            <span className="text-right">{value}</span>
          </li>
        )
      })}
    </ul>
  )
}
