import { cn } from "@workspace/ui/lib/utils"

import type { UrgentBloodRequest } from "@/lib/admin-dashboard-content"

import { CaseActions } from "./case-actions"
import { TONE_SOFT } from "./tone"

export function UrgentBloodRequestList({
  items,
}: {
  items: UrgentBloodRequest[]
}) {
  return (
    <ul className="grid divide-y">
      {items.map((req) => (
        <li key={req.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl font-mono text-sm font-bold",
              TONE_SOFT[req.tone]
            )}
            aria-label={`Blood group ${req.bloodGroup}`}
          >
            {req.bloodGroup}
          </span>
          <div className="grid min-w-0 flex-1 gap-3">
            <div className="grid gap-0.5">
              <p className="font-semibold">
                {req.hospital} · {req.units}{" "}
                {req.units === 1 ? "Unit" : "Units"}
              </p>
              <p className="text-sm text-muted-foreground">
                {req.id} · {req.details}
              </p>
            </div>
            <CaseActions
              phone={req.phone}
              primaryLabel="Assign"
              subject={req.id}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}
