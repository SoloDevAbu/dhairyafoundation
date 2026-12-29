import type { FareChangeStatus } from "@workspace/shared"

import type { FareChange } from "@/lib/admin/fare-disputes-meta"
import { formatDateTime, formatPaise } from "@/lib/admin/rider-meta"

const STATUS_LABELS: Record<FareChangeStatus, string> = {
  pending: "Waiting for the user",
  approved: "User approved",
  rejected: "User rejected",
  expired: "Expired",
}

/** Fare changes the driver asked for, with the reason and the answer. */
export function FareChanges({ items }: { items: FareChange[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">None.</p>
  }
  return (
    <ul className="grid gap-2">
      {items.map((c) => (
        <li key={c.id} className="rounded-lg bg-secondary/60 p-3 text-sm">
          <p className="font-medium">
            {c.previousPaise !== null
              ? `${formatPaise(c.previousPaise)} → `
              : ""}
            {formatPaise(c.proposedPaise)} · {STATUS_LABELS[c.status]}
          </p>
          <p className="break-words">{c.reason}</p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(c.createdAt)}
          </p>
        </li>
      ))}
    </ul>
  )
}
