import { cn } from "@workspace/ui/lib/utils"

import {
  BLOOD_REQUEST_STATUSES,
  BLOOD_REQUEST_STATUS_META,
  type BloodRequestStatus,
} from "@/lib/admin-blood-requests-content"

import { TONE_TEXT } from "../tone"

/** Queue counts per status; clicking a card filters the table to it. */
export function RequestStageCards({
  active,
  onSelect,
}: {
  active: BloodRequestStatus | null
  onSelect: (status: BloodRequestStatus | null) => void
}) {
  return (
    <ul
      aria-label="Requests by status"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
    >
      {BLOOD_REQUEST_STATUSES.map((s, i) => {
        const meta = BLOOD_REQUEST_STATUS_META[s]
        const pressed = active === s
        return (
          <li key={s}>
            <button
              type="button"
              aria-pressed={pressed}
              onClick={() => onSelect(pressed ? null : s)}
              className={cn(
                "grid h-full w-full gap-1 rounded-xl bg-card p-4 text-left ring-1 ring-foreground/10 transition outline-none hover:ring-primary/30 focus-visible:ring-3 focus-visible:ring-ring/50",
                pressed && "ring-2 ring-primary",
                active && !pressed && "opacity-60 hover:opacity-100"
              )}
            >
              <span
                className={cn("text-xs font-semibold", TONE_TEXT[meta.tone])}
              >
                {i + 1}. {meta.stage}
              </span>
              <span className="font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums">
                {meta.total.toLocaleString("en-IN")}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
