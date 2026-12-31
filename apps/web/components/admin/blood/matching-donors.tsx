import Link from "next/link"
import { IconPhone, IconRosetteDiscountCheck } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import type { MatchingDonor } from "@/lib/admin/blood"
import { formatDay, formatPhone } from "@/lib/admin/rider-meta"
import { formatBloodGroup } from "@/lib/blood-meta"

/**
 * Donors who can be called for a request: same blood group, available and
 * past the 90-day gap. Verified donors first.
 */
export function MatchingDonors({
  bloodGroup,
  donors,
  total,
  failed = false,
}: {
  bloodGroup: string
  donors: MatchingDonor[]
  total: number
  failed?: boolean
}) {
  const sorted = [...donors].sort(
    (a, b) => Number(b.isVerified) - Number(a.isVerified)
  )
  const group = formatBloodGroup(bloodGroup)

  return (
    <section
      aria-labelledby="matching-heading"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <h2 id="matching-heading" className="font-semibold">
          Donors to call · {group}
        </h2>
        <Button asChild variant="outline" size="sm">
          <Link
            href={`/admin/donor-matching?group=${encodeURIComponent(bloodGroup)}`}
          >
            Search by area
          </Link>
        </Button>
      </div>

      {failed ? (
        <p className="text-sm text-destructive">
          Could not load matching donors. Refresh to try again.
        </p>
      ) : sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No available {group} donors past the 90-day gap. Send the emergency
          alert or call blood banks.
        </p>
      ) : (
        <>
          <ul className="grid gap-2">
            {sorted.map((d) => (
              <li
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2.5"
              >
                <span className="grid min-w-0">
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className="truncate">{d.name}</span>
                    {d.isVerified ? (
                      <IconRosetteDiscountCheck
                        className="size-4 shrink-0 text-success"
                        aria-label="Verified donor"
                      />
                    ) : null}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {d.cityArea} · Last donated{" "}
                    {d.lastDonatedOn ? formatDay(d.lastDonatedOn) : "never"}
                  </span>
                </span>
                <Button asChild variant="secondary" size="sm">
                  <a href={`tel:${d.phone}`}>
                    <IconPhone data-icon="inline-start" aria-hidden />
                    <span className="font-mono">{formatPhone(d.phone)}</span>
                  </a>
                </Button>
              </li>
            ))}
          </ul>
          {total > sorted.length ? (
            <p className="text-xs text-muted-foreground">
              Showing {sorted.length} of {total} matching donors.
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
