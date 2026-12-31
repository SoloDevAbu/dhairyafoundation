import Link from "next/link"

import type { FollowUp } from "@/lib/admin/ambulance-ops-meta"
import { timeAgo } from "@/lib/admin/rider-meta"

/** Requests and bookings that need a call from the team (dashboard). */
export function FollowUpList({
  requests,
  lateBookings,
}: {
  requests: FollowUp[]
  lateBookings: number
}) {
  if (requests.length === 0 && lateBookings === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Nothing needs follow-up right now.
      </p>
    )
  }
  return (
    <ul className="grid divide-y">
      {lateBookings > 0 ? (
        <li className="py-3 text-sm first:pt-0 last:pb-0">
          <Link
            href="/admin/bookings?tab=late"
            className="font-semibold text-primary hover:underline"
          >
            {lateBookings} {lateBookings === 1 ? "booking is" : "bookings are"}{" "}
            late to start
          </Link>
        </li>
      ) : null}
      {requests.map((r) => (
        <li key={r.id} className="grid gap-0.5 py-3 first:pt-0 last:pb-0">
          <Link
            href={`/admin/requests/${r.id}`}
            className="font-semibold text-primary hover:underline"
          >
            {r.requester} · {r.city}
          </Link>
          <p className="text-sm text-muted-foreground">
            {r.reason} · {timeAgo(r.createdAt)}
          </p>
        </li>
      ))}
    </ul>
  )
}
