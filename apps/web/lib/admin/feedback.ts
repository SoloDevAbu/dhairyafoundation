import "server-only"

import { createClient } from "@/lib/supabase/server"

import {
  summarizeRatings,
  type RatingComment,
  type RatingSummary,
} from "./feedback-meta"

/** The database returns at most this many rows per read. */
const PAGE = 1000
const LATEST = 10

export type RiderRatings = RatingSummary & { latest: RatingComment[] }

/** A driver's rating average, spread and latest comments. */
export async function getRiderRatings(
  riderId: string
): Promise<RiderRatings | { error: true }> {
  const supabase = await createClient()

  const loadAll = async () => {
    const ratings: number[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase
        .from("ride_feedback")
        .select("rating")
        .eq("rider_id", riderId)
        .order("id")
        .range(from, from + PAGE - 1)
      if (error) return null
      ratings.push(...data.map((row) => row.rating))
      if (data.length < PAGE) return ratings
    }
  }

  const [ratings, latest] = await Promise.all([
    loadAll(),
    supabase
      .from("ride_feedback")
      .select(
        "id, rating, comment, created_at, booking:bookings!ride_feedback_booking_id_fkey(id, booking_code)"
      )
      .eq("rider_id", riderId)
      .not("comment", "is", null)
      .order("created_at", { ascending: false })
      .limit(LATEST),
  ])
  if (!ratings || latest.error) return { error: true }

  return {
    ...summarizeRatings(ratings),
    latest: latest.data.map((row) => ({
      id: row.id,
      rating: row.rating,
      comment: row.comment,
      createdAt: row.created_at,
      booking: row.booking
        ? { id: row.booking.id, code: row.booking.booking_code }
        : null,
    })),
  }
}
