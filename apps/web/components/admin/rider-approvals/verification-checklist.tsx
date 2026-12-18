import { IconCheck } from "@tabler/icons-react"

import type { RiderDocumentType } from "@workspace/shared"
import { cn } from "@workspace/ui/lib/utils"

import {
  DOCUMENT_STATUS_META,
  type ChecklistItem,
} from "@/lib/admin/rider-meta"

import { TONE_TEXT } from "../tone"

/** The six required documents; each row opens that document in the viewer. */
export function VerificationChecklist({
  items,
  selected,
  onSelect,
}: {
  items: ChecklistItem[]
  selected: RiderDocumentType
  onSelect: (type: RiderDocumentType) => void
}) {
  return (
    <section
      aria-labelledby="checklist-heading"
      className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <h2 id="checklist-heading" className="border-b pb-3 font-semibold">
        Documents
      </h2>
      <ul className="grid gap-0.5">
        {items.map((item) => {
          const meta = DOCUMENT_STATUS_META[item.status]
          const active = item.type === selected
          return (
            <li key={item.type}>
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(item.type)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm outline-none hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-secondary/70 font-medium"
                )}
              >
                <span>{item.label}</span>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
                    TONE_TEXT[meta.tone]
                  )}
                >
                  {meta.label}
                  {item.status === "verified" ? (
                    <IconCheck className="size-3.5" aria-hidden />
                  ) : null}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
