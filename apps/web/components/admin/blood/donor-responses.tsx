import Link from "next/link"
import { IconCircleCheckFilled } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import type { DonorResponse } from "@/lib/admin/blood"
import { formatDateTime, timeAgo } from "@/lib/admin/rider-meta"

import { TonePill } from "../tone-pill"

/**
 * Donors who agreed to give blood for a request. The backend shares only the
 * name (B07), so the phone number is looked up in the Donors List.
 */
export function DonorResponses({
  bloodGroup,
  responses,
}: {
  bloodGroup: string
  /** Null when they could not be loaded. */
  responses: DonorResponse[] | null
}) {
  return (
    <section
      aria-labelledby="responses-heading"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 border-b pb-3">
        <h2
          id="responses-heading"
          className="flex items-center gap-2 font-semibold"
        >
          Donors who said yes
          {responses?.length ? (
            <TonePill size="sm" tone="success">
              {responses.length}
            </TonePill>
          ) : null}
        </h2>
        {responses?.length ? (
          <Button asChild variant="outline" size="sm">
            <Link
              href={`/admin/donors?status=available&group=${encodeURIComponent(bloodGroup)}`}
            >
              Find phone number
            </Link>
          </Button>
        ) : null}
      </div>

      {responses === null ? (
        <p className="text-sm text-destructive">
          Could not load donor replies. Refresh to try again.
        </p>
      ) : responses.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No donor has said yes yet.
        </p>
      ) : (
        <ul className="grid gap-2">
          {responses.map((r) => (
            <li
              key={r.id}
              className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
            >
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <IconCircleCheckFilled
                  className="size-4 shrink-0 text-success"
                  aria-hidden
                />
                <span className="[overflow-wrap:anywhere]">{r.name}</span>
              </span>
              <time
                dateTime={r.respondedAt}
                title={formatDateTime(r.respondedAt)}
                className="shrink-0 text-xs text-muted-foreground"
              >
                {timeAgo(r.respondedAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
