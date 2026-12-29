/** Ride ratings: types and small pure helpers. */

export type RideRating = {
  id: string
  /** 1 to 5. */
  rating: number
  comment: string | null
  createdAt: string
}

export type RatingComment = RideRating & {
  booking: { id: string; code: string } | null
}

export type RatingSummary = {
  count: number
  /** Rounded to one decimal; null without ratings. */
  average: number | null
  /** Five stars first. */
  distribution: { stars: number; count: number }[]
}

export function summarizeRatings(ratings: number[]): RatingSummary {
  const total = ratings.reduce((sum, r) => sum + r, 0)
  return {
    count: ratings.length,
    average: ratings.length
      ? Math.round((total / ratings.length) * 10) / 10
      : null,
    distribution: [5, 4, 3, 2, 1].map((stars) => ({
      stars,
      count: ratings.filter((r) => r === stars).length,
    })),
  }
}
