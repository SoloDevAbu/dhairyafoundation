import { IconCheck } from "@tabler/icons-react"

import type { RiderApprovalStatus } from "@workspace/shared"
import { cn } from "@workspace/ui/lib/utils"

type StepState = "done" | "current" | "upcoming"

const STEP_CLASS: Record<StepState, string> = {
  done: "bg-success/10 text-success",
  current: "bg-warning/15 text-warning",
  upcoming: "bg-secondary text-muted-foreground",
}

/** Applied → documents uploaded → documents verified → decision. */
export function ApprovalStepper({
  name,
  status,
  uploaded,
  verified,
  total,
}: {
  name: string
  status: RiderApprovalStatus
  uploaded: number
  verified: number
  total: number
}) {
  const decided = status !== "pending"
  const steps = [
    { label: "Applied", done: true },
    {
      label: `Documents uploaded (${uploaded}/${total})`,
      done: uploaded === total,
    },
    {
      label: `Documents verified (${verified}/${total})`,
      done: verified === total,
    },
    {
      label:
        status === "approved"
          ? "Approved"
          : status === "rejected"
            ? "Rejected"
            : status === "suspended"
              ? "Suspended"
              : "Decision",
      done: decided,
    },
  ]
  const firstOpen = steps.findIndex((s) => !s.done)

  return (
    <nav
      aria-label={`Application progress for ${name}`}
      className="rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <ol className="grid gap-2 sm:grid-cols-4">
        {steps.map((s, i) => {
          const state: StepState = s.done
            ? "done"
            : i === firstOpen
              ? "current"
              : "upcoming"
          return (
            <li
              key={i}
              aria-current={state === "current" ? "step" : undefined}
              className={cn(
                "flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-center text-xs font-semibold",
                STEP_CLASS[state]
              )}
            >
              {i + 1}. {s.label}
              {state === "done" ? (
                <IconCheck className="size-3.5" aria-label="done" />
              ) : null}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
