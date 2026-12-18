import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { Progress } from "@workspace/ui/components/progress"

import type { ChecklistItem } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"

type CaseChecklistProps = {
  items: ChecklistItem[]
  /** Locked once the committee has decided. */
  locked: boolean
  pending: boolean
  onToggle: (item: ChecklistItem, done: boolean) => void
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  })

export function CaseChecklist({
  items,
  locked,
  pending,
  onToggle,
}: CaseChecklistProps) {
  const done = items.filter((i) => i.done).length

  return (
    <DashboardCard
      title="Verification Checklist"
      description={
        locked
          ? "Locked: the committee has decided this case."
          : "Ticking the first item moves the case to Under verification."
      }
      action={
        <span className="font-mono text-xs font-semibold text-muted-foreground">
          {done}/{items.length} complete
        </span>
      }
    >
      <div className="grid gap-4">
        <Progress
          value={(done / items.length) * 100}
          aria-label="Checklist progress"
          className="h-2"
        />
        <ul className="grid gap-3">
          {items.map((item) => {
            const id = `check-${item.key}`
            return (
              <li key={item.key} className="flex items-start gap-3">
                <Checkbox
                  id={id}
                  className="mt-0.5"
                  checked={item.done}
                  disabled={locked || pending}
                  onCheckedChange={(c) => onToggle(item, c === true)}
                />
                <div className="grid gap-0.5">
                  <Label
                    htmlFor={id}
                    className={
                      item.done ? "text-muted-foreground line-through" : ""
                    }
                  >
                    {item.label}
                  </Label>
                  {item.done && item.at ? (
                    <span className="text-xs text-muted-foreground">
                      {item.by ? `${item.by} · ` : ""}
                      {when(item.at)}
                    </span>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </DashboardCard>
  )
}
