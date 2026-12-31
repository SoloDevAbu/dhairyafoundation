import Link from "next/link"
import type { Icon } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

/** Empty list card: icon, message and an optional "Clear filters" link. */
export function AdminEmptyState({
  icon: EmptyIcon,
  title,
  description,
  clearHref,
}: {
  icon: Icon
  title: string
  description?: string
  /** Shown as a "Clear filters" button when filters hide every row. */
  clearHref?: string
}) {
  return (
    <div className="grid justify-items-center gap-3 rounded-xl bg-card px-6 py-14 text-center ring-1 ring-foreground/10">
      <span className="grid size-12 place-items-center rounded-full bg-secondary text-muted-foreground">
        <EmptyIcon className="size-6" aria-hidden />
      </span>
      <div className="grid gap-1">
        <p className="font-semibold">{title}</p>
        {description ? (
          <p className="max-w-md text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {clearHref ? (
        <Button asChild variant="outline" size="lg">
          <Link href={clearHref}>Clear filters</Link>
        </Button>
      ) : null}
    </div>
  )
}
