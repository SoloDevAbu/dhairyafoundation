import Link from "next/link"
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react"

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@workspace/ui/components/pagination"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { pageRange } from "@/lib/pagination"

/**
 * Numbered pager for admin lists, built from the shadcn Pagination parts.
 * "Showing 21–40 of 95" on the left and Previous · 1 … 4 5 6 … 10 · Next on
 * the right. Every page is a real link (`?page=N`), so pages can be
 * bookmarked and the back button works. Links use Next.js `Link` styled like
 * `PaginationLink` (which only renders a plain `<a>`), so changing page does
 * not reload the whole app.
 */
export function AdminPagination({
  page,
  pageSize,
  total,
  hrefFor,
  itemLabel = "items",
  className,
}: {
  page: number
  pageSize: number
  total: number
  /** URL of a given page number, keeping the current filters. */
  hrefFor: (page: number) => string
  /** Plural noun for the summary, e.g. "users". */
  itemLabel?: string
  className?: string
}) {
  const last = Math.max(1, Math.ceil(total / pageSize))
  const current = Math.min(Math.max(1, page), last)
  const first = total === 0 ? 0 : (current - 1) * pageSize + 1
  const end = Math.min(total, current * pageSize)

  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3 sm:flex-row sm:justify-between",
        className
      )}
    >
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {total === 0 ? (
          `No ${itemLabel}`
        ) : (
          <>
            Showing{" "}
            <span className="font-medium text-foreground">
              {first}–{end}
            </span>{" "}
            of <span className="font-medium text-foreground">{total}</span>{" "}
            {itemLabel}
          </>
        )}
      </p>

      {last > 1 ? (
        <Pagination className="mx-0 w-auto">
          <PaginationContent>
            <PaginationItem>
              {current > 1 ? (
                <Button asChild variant="ghost" className="pl-1.5!">
                  <Link
                    href={hrefFor(current - 1)}
                    aria-label="Go to previous page"
                  >
                    <IconChevronLeft data-icon="inline-start" />
                    <span className="hidden sm:block">Previous</span>
                  </Link>
                </Button>
              ) : (
                <PaginationPrevious
                  aria-disabled="true"
                  className="pointer-events-none opacity-50"
                />
              )}
            </PaginationItem>

            {pageRange(current, last).map((slot, index) =>
              slot === "ellipsis" ? (
                <PaginationItem key={`gap-${index}`}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={slot}>
                  <Button
                    asChild
                    variant={slot === current ? "outline" : "ghost"}
                    size="icon"
                  >
                    <Link
                      href={hrefFor(slot)}
                      aria-label={`Page ${slot}`}
                      aria-current={slot === current ? "page" : undefined}
                    >
                      {slot}
                    </Link>
                  </Button>
                </PaginationItem>
              )
            )}

            <PaginationItem>
              {current < last ? (
                <Button asChild variant="ghost" className="pr-1.5!">
                  <Link
                    href={hrefFor(current + 1)}
                    aria-label="Go to next page"
                  >
                    <span className="hidden sm:block">Next</span>
                    <IconChevronRight data-icon="inline-end" />
                  </Link>
                </Button>
              ) : (
                <PaginationNext
                  aria-disabled="true"
                  className="pointer-events-none opacity-50"
                />
              )}
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ) : null}
    </div>
  )
}
