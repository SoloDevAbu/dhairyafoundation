import Link from "next/link"
import { IconAlertTriangle } from "@tabler/icons-react"

import { AID_STATUS_META, type DuplicateMatch } from "@/lib/admin/aid-meta"

import { formatDate, formatValue } from "../format"

/** Other applications with the same phone, or the same patient name and age. */
export function DuplicateAlert({ matches }: { matches: DuplicateMatch[] }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-start gap-x-4 gap-y-3 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3"
    >
      <IconAlertTriangle className="size-5 shrink-0 text-warning" aria-hidden />
      <div className="grid min-w-0 flex-1 gap-1.5 text-sm">
        <p className="font-semibold text-warning">
          Possible duplicate: check before approving
        </p>
        <ul className="grid gap-1 text-foreground/80">
          {matches.map((m) => (
            <li key={m.reference}>
              {m.matchedOn} as{" "}
              <Link
                href={`/admin/aid-applications/${m.reference}`}
                className="font-mono font-semibold text-foreground underline underline-offset-4"
              >
                {m.reference}
              </Link>{" "}
              ({AID_STATUS_META[m.status].label}, received{" "}
              {formatDate(m.receivedOn)}
              {m.paid ? `, ${formatValue(m.paid, "inr")} paid` : ""}).
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
