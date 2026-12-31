import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { Progress } from "@workspace/ui/components/progress"

import type { ChecklistItem } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"

type CaseChecklistProps = {
  items: ChecklistItem[]
  /** Open only while the case is under verification. */
  locked: boolean
  pending: boolean
  onToggle: (item: ChecklistItem, done: boolean) => void
}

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
          ? "Open only while the case is under verification."
          : "Check the documents first: reviewing a document clears these ticks."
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
                </div>
              </li>
            )
          })}
        </ul>
      </div>
    </DashboardCard>
  )
}
