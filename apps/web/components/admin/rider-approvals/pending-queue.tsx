import { IconCheck } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import {
  verifiedCount,
  type RiderApplication,
} from "@/lib/admin-rider-approvals-content"

import { TonePill } from "../tone-pill"

export function PendingQueue({
  items,
  activeId,
  onOpen,
}: {
  items: RiderApplication[]
  activeId: string | null
  onOpen: (id: string) => void
}) {
  return (
    <section
      aria-labelledby="pending-queue-heading"
      className="grid gap-2 rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <h2
        id="pending-queue-heading"
        className="px-1 text-xs font-semibold text-muted-foreground"
      >
        Pending Queue
      </h2>
      <ul className="grid gap-2">
        {items.map((app) => {
          const active = app.id === activeId
          const done = verifiedCount(app)
          const total = app.docs.length
          // On track: every document is in hand (none missing or sent back).
          const onTrack = app.docs.every(
            (d) => d.status === "verified" || d.status === "reviewing"
          )
          return (
            <li key={app.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onOpen(app.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left ring-1 ring-border transition-colors outline-none hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-secondary/70 ring-primary/60"
                )}
              >
                <span className="grid gap-0.5">
                  <span className="font-semibold">{app.name}</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {app.id} · {app.city}
                  </span>
                </span>
                {app.decision ? (
                  <TonePill
                    size="sm"
                    tone={app.decision === "approved" ? "success" : "primary"}
                  >
                    {app.decision === "approved" ? "Approved" : "Rejected"}
                  </TonePill>
                ) : (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 font-mono text-xs font-semibold",
                      onTrack ? "text-success" : "text-warning"
                    )}
                    aria-label={`${done} of ${total} documents verified`}
                  >
                    {done}/{total}
                    {onTrack ? (
                      <IconCheck className="size-3.5" aria-hidden />
                    ) : null}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
