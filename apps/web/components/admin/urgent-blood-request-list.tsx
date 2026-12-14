import Link from "next/link"
import { IconChevronRight, IconPhone } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { BloodRequestRow } from "@/lib/admin/blood"
import { timeAgo } from "@/lib/admin/rider-meta"
import {
  formatBloodGroup,
  URGENCY_LABELS,
  URGENCY_TONES,
} from "@/lib/blood-meta"

import { TONE_SOFT } from "./tone"

/** Open urgent / critical blood requests on the dashboard (real data, W07). */
export function UrgentBloodRequestList({
  items,
}: {
  items: BloodRequestRow[]
}) {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No urgent blood requests right now.
      </p>
    )
  }

  return (
    <ul className="grid divide-y">
      {items.map((req) => (
        <li key={req.id} className="flex gap-3 py-4 first:pt-0 last:pb-0">
          <span
            className={cn(
              "grid size-10 shrink-0 place-items-center rounded-xl font-mono text-sm font-bold",
              TONE_SOFT[URGENCY_TONES[req.urgency]]
            )}
            aria-label={`Blood group ${formatBloodGroup(req.bloodGroup)}`}
          >
            {formatBloodGroup(req.bloodGroup)}
          </span>
          <div className="grid min-w-0 flex-1 gap-3">
            <div className="grid gap-0.5">
              <p className="font-semibold">
                {req.hospitalName} · {req.units}{" "}
                {req.units === 1 ? "Unit" : "Units"}
              </p>
              <p className="text-sm text-muted-foreground">
                {URGENCY_LABELS[req.urgency]} · {req.patientName} ·{" "}
                {timeAgo(req.createdAt)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <a href={`tel:${req.requesterPhone}`}>
                  <IconPhone data-icon="inline-start" aria-hidden />
                  Call
                </a>
              </Button>
              <Button asChild size="sm">
                <Link href={`/admin/blood-requests/${req.id}`}>
                  Open
                  <IconChevronRight data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  )
}
