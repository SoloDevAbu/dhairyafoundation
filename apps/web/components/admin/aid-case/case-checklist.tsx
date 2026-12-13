import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import { Progress } from "@workspace/ui/components/progress"

import type { ChecklistItem } from "@/lib/admin-aid-case-content"

import { DashboardCard } from "../dashboard-card"

type CaseChecklistProps = {
  items: ChecklistItem[]
  onToggle: (index: number, done: boolean) => void
}

export function CaseChecklist({ items, onToggle }: CaseChecklistProps) {
  const done = items.filter((i) => i.done).length

  return (
    <DashboardCard
      title="Verification Checklist"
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
          {items.map((item, i) => {
            const id = `check-${i}`
            return (
              <li key={item.label} className="flex items-center gap-3">
                <Checkbox
                  id={id}
                  checked={item.done}
                  onCheckedChange={(c) => onToggle(i, c === true)}
                />
                <Label
                  htmlFor={id}
                  className={
                    item.done ? "text-muted-foreground line-through" : ""
                  }
                >
                  {item.label}
                </Label>
              </li>
            )
          })}
        </ul>
      </div>
    </DashboardCard>
  )
}
