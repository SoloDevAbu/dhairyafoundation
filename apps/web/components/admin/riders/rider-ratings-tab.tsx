import Link from "next/link"

import { Progress } from "@workspace/ui/components/progress"

import type { RiderRatings } from "@/lib/admin/feedback"
import { formatDay } from "@/lib/admin/rider-meta"

import { AdminLoadError } from "../admin-load-error"
import { StarRating } from "../star-rating"

/** Average rating, spread and latest comments on the driver page. */
export function RiderRatingsTab({
  ratings,
}: {
  ratings: RiderRatings | { error: true }
}) {
  if ("error" in ratings) return <AdminLoadError />
  if (ratings.average === null) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        No ratings yet. Users can rate a driver after a completed trip.
      </p>
    )
  }

  return (
    <div className="grid gap-5">
      <div className="grid items-center gap-5 sm:grid-cols-[auto_minmax(0,1fr)]">
        <div className="grid justify-items-center gap-1 rounded-lg bg-secondary/70 px-6 py-4">
          <p className="text-3xl font-bold tabular-nums">
            {ratings.average.toFixed(1)}
          </p>
          <StarRating rating={ratings.average} />
          <p className="text-xs text-muted-foreground">
            {ratings.count} {ratings.count === 1 ? "rating" : "ratings"}
          </p>
        </div>
        <ul aria-label="Ratings by stars" className="grid gap-2">
          {ratings.distribution.map((d) => (
            <li
              key={d.stars}
              className="grid grid-cols-[3.5rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm"
            >
              <span>
                {d.stars} {d.stars === 1 ? "star" : "stars"}
              </span>
              <Progress
                value={(d.count / ratings.count) * 100}
                aria-label={`${d.stars} star ratings`}
              />
              <span className="text-right font-mono">{d.count}</span>
            </li>
          ))}
        </ul>
      </div>

      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">Latest comments</h3>
        {ratings.latest.length === 0 ? (
          <p className="text-sm text-muted-foreground">No comments yet.</p>
        ) : (
          <ul className="divide-y rounded-lg ring-1 ring-border">
            {ratings.latest.map((r) => (
              <li key={r.id} className="grid gap-1 p-3.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StarRating rating={r.rating} />
                  <span className="text-xs text-muted-foreground">
                    {formatDay(r.createdAt)}
                    {r.booking ? (
                      <>
                        {" · "}
                        <Link
                          href={`/admin/bookings/${r.booking.id}`}
                          className="font-mono text-primary hover:underline"
                        >
                          {r.booking.code}
                        </Link>
                      </>
                    ) : null}
                  </span>
                </div>
                <p className="break-words whitespace-pre-wrap">{r.comment}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
