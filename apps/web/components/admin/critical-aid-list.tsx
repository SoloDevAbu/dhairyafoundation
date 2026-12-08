import type { CriticalAidApplication } from "@/lib/admin-dashboard-content"

import { CaseActions } from "./case-actions"

export function CriticalAidList({
  items,
}: {
  items: CriticalAidApplication[]
}) {
  return (
    <ul className="grid divide-y">
      {items.map((app) => (
        <li
          key={app.id}
          className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="grid gap-1">
            <p className="font-semibold">
              {app.id} · {app.patient} ·{" "}
              <span className="tabular-nums">{app.amount}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {app.hospital} · {app.details}
            </p>
          </div>
          <CaseActions
            phone={app.phone}
            primaryLabel="Review"
            subject={app.id}
          />
        </li>
      ))}
    </ul>
  )
}
