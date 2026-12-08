import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"

import type { AidCase } from "@/lib/admin-aid-case-content"
import { initials } from "@/lib/profile-content"

import { DashboardCard } from "../dashboard-card"

export function CaseCommittee({
  aidCase,
  checklistComplete,
}: {
  aidCase: AidCase
  checklistComplete: boolean
}) {
  const routed = [
    "committee_review",
    "approved",
    "partially_approved",
    "paid",
    "closed",
  ].includes(aidCase.status)

  return (
    <DashboardCard
      title="Committee Decision"
      description={
        routed
          ? "Case is with the medical aid committee."
          : "Not yet routed. Complete the verification checklist first."
      }
    >
      <div className="grid gap-4">
        <ul className="grid gap-2.5">
          {aidCase.committeeMembers.map((m) => (
            <li key={m} className="flex items-center gap-3 text-sm">
              <Avatar className="size-8">
                <AvatarFallback className="bg-tertiary/10 text-xs font-semibold text-tertiary">
                  {initials(m.replace(/^(Dr\.|Adv\.)\s*/, ""))}
                </AvatarFallback>
              </Avatar>
              <span className="flex-1">{m}</span>
              <span className="text-xs text-muted-foreground">
                {routed ? "Vote pending" : "—"}
              </span>
            </li>
          ))}
        </ul>
        {/* TODO(admin): route to committee and notify members. */}
        <Button
          type="button"
          className="w-fit"
          disabled={routed || !checklistComplete}
        >
          Route to Committee
        </Button>
      </div>
    </DashboardCard>
  )
}
