import Link from "next/link"
import { IconChevronRight } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import type { AidApplication } from "@/lib/admin/aid-meta"
import { formatPaise } from "@/lib/admin/rider-meta"

/** Critical aid cases still waiting, each linking to its review page. */
export function CriticalAidList({ items }: { items: AidApplication[] }) {
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No critical applications waiting.
      </p>
    )
  }
  return (
    <ul className="grid divide-y">
      {items.map((app) => (
        <li
          key={app.id}
          className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="grid gap-1">
            <p className="font-semibold">
              {app.reference} · {app.patient} ·{" "}
              <span className="tabular-nums">
                {formatPaise(app.amountRequested * 100)}
              </span>
            </p>
            <p className="text-sm text-muted-foreground">
              {app.hospital}, {app.city} · {app.treatment}
            </p>
          </div>
          <Button asChild size="sm" className="w-fit">
            <Link href={`/admin/aid-applications/${app.reference}`}>
              Review
              <IconChevronRight data-icon="inline-end" aria-hidden />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  )
}
