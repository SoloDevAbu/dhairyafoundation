import { IconCheck } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import {
  RIDER_DOC_STATUS_META,
  type RiderApplicationDoc,
} from "@/lib/admin-rider-approvals-content"

import { TONE_TEXT } from "../tone"

/** Each row opens that document in the viewer. */
export function VerificationChecklist({
  docs,
  activeKey,
  onSelect,
}: {
  docs: RiderApplicationDoc[]
  activeKey: string
  onSelect: (key: string) => void
}) {
  return (
    <section
      aria-labelledby="checklist-heading"
      className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <h2 id="checklist-heading" className="border-b pb-3 font-semibold">
        Verification Checklist
      </h2>
      <ul className="grid gap-0.5">
        {docs.map((d) => {
          const meta = RIDER_DOC_STATUS_META[d.status]
          const active = d.key === activeKey
          return (
            <li key={d.key}>
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => onSelect(d.key)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-secondary/70 font-medium"
                )}
              >
                <span>{d.label}</span>
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 text-xs font-medium",
                    TONE_TEXT[meta.tone]
                  )}
                >
                  {d.key === "fee" && d.status === "pending"
                    ? "Awaiting Payment"
                    : meta.label}
                  {d.status === "verified" ? (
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
