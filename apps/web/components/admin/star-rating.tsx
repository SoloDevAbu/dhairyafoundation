import { IconStar, IconStarFilled } from "@tabler/icons-react"

/** Five stars, filled up to the rating. */
export function StarRating({ rating }: { rating: number }) {
  return (
    <span
      role="img"
      aria-label={`${rating} out of 5 stars`}
      className="inline-flex gap-0.5 text-warning"
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const Star = star <= Math.round(rating) ? IconStarFilled : IconStar
        return <Star key={star} className="size-4" aria-hidden />
      })}
    </span>
  )
}
