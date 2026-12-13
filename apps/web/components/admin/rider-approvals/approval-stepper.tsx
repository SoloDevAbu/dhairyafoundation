import { IconCheck } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import type { RiderApplication } from "@/lib/admin-rider-approvals-content"

type StepState = "done" | "current" | "upcoming"

const STEP_CLASS: Record<StepState, string> = {
  done: "bg-success/10 text-success",
  current: "bg-warning/15 text-warning",
  upcoming: "bg-primary/5 text-primary/80",
}

function steps(app: RiderApplication) {
  const decided = Boolean(app.decision)
  // Riders upload every document first, then pay the registration fee.
  const reached = [
    true,
    app.docs.every((d) => d.key === "fee" || d.file),
    app.feePaid,
    decided,
    decided,
  ]
  const finalLabel =
    app.decision === "approved"
      ? "Approved"
      : app.decision === "rejected"
        ? "Rejected"
        : "Approved / Rejected"
  const labels = [
    "Registered",
    "Docs Submitted",
    "Payment Done",
    "Under Review",
    finalLabel,
  ]
  const firstOpen = reached.indexOf(false)
  return labels.map((label, i) => ({
    label: `${i + 1}. ${label}`,
    state: (reached[i]
      ? "done"
      : i === firstOpen
        ? "current"
        : "upcoming") as StepState,
  }))
}

export function ApprovalStepper({
  application,
}: {
  application: RiderApplication
}) {
  return (
    <nav
      aria-label={`Approval stages for ${application.name}`}
      className="rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <ol className="grid gap-2 sm:grid-cols-5">
        {steps(application).map((s) => (
          <li
            key={s.label}
            aria-current={s.state === "current" ? "step" : undefined}
            className={cn(
              "flex h-9 items-center justify-center gap-1 rounded-lg px-2 text-center text-xs font-semibold",
              STEP_CLASS[s.state]
            )}
          >
            {s.label}
            {s.state === "done" ? (
              <IconCheck className="size-3.5" aria-label="done" />
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  )
}
