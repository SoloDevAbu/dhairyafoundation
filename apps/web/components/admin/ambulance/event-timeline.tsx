import { cn } from "@workspace/ui/lib/utils"

import {
  formatIstDateTime,
  type TimelineEvent,
} from "@/lib/admin-ambulance-content"

const ACTOR_DOT: Record<TimelineEvent["actor"], string> = {
  user: "bg-primary",
  driver: "bg-success",
  system: "bg-outline",
  admin: "bg-warning",
}

const ACTOR_LABEL: Record<TimelineEvent["actor"], string> = {
  user: "User",
  driver: "Driver",
  system: "System",
  admin: "Admin",
}

/** Request → responses → booking events, oldest first, with the actor. */
export function EventTimeline({ events }: { events: TimelineEvent[] }) {
  return (
    <ol className="grid gap-0">
      {events.map((e, i) => (
        <li key={`${e.at}-${i}`} className="relative grid grid-cols-[1.25rem_1fr] gap-3 pb-5 last:pb-0">
          {i < events.length - 1 ? (
            <span aria-hidden className="absolute top-4 left-[0.55rem] h-full w-px bg-border" />
          ) : null}
          <span
            aria-hidden
            className={cn("mt-1 size-3 rounded-full ring-4 ring-card", ACTOR_DOT[e.actor])}
          />
          <div className="grid gap-0.5">
            <p className="text-sm font-medium">{e.label}</p>
            {e.detail ? <p className="text-xs text-muted-foreground">{e.detail}</p> : null}
            <p className="text-xs text-muted-foreground">
              <time dateTime={e.at}>{formatIstDateTime(e.at)}</time> · {ACTOR_LABEL[e.actor]}
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}
