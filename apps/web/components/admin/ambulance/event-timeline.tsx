import { cn } from "@workspace/ui/lib/utils"

import type { OpsEvent } from "@/lib/admin/ambulance-ops-meta"
import { formatDateTime } from "@/lib/admin/rider-meta"

const ACTORS: Record<string, { label: string; dot: string }> = {
  user: { label: "User", dot: "bg-primary" },
  rider: { label: "Driver", dot: "bg-success" },
  driver: { label: "Driver", dot: "bg-success" },
  admin: { label: "Admin", dot: "bg-warning" },
}
const SYSTEM = { label: "System", dot: "bg-outline" }

/** Request → responses → booking events, oldest first, with the actor. */
export function EventTimeline({ events }: { events: OpsEvent[] }) {
  if (events.length === 0) {
    return <p className="text-sm text-muted-foreground">No events recorded.</p>
  }
  return (
    <ol className="grid gap-0">
      {events.map((e, i) => {
        const actor = ACTORS[e.actorRole] ?? SYSTEM
        return (
          <li
            key={e.id}
            className="relative grid grid-cols-[1.25rem_1fr] gap-3 pb-5 last:pb-0"
          >
            {i < events.length - 1 ? (
              <span
                aria-hidden
                className="absolute top-4 left-[0.55rem] h-full w-px bg-border"
              />
            ) : null}
            <span
              aria-hidden
              className={cn(
                "mt-1 size-3 rounded-full ring-4 ring-card",
                actor.dot
              )}
            />
            <div className="grid gap-0.5">
              <p className="text-sm font-medium">{e.type}</p>
              {e.detail ? (
                <p className="text-xs text-muted-foreground">{e.detail}</p>
              ) : null}
              <p className="text-xs text-muted-foreground">
                <time dateTime={e.at}>{formatDateTime(e.at)}</time> ·{" "}
                {actor.label}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )
}
