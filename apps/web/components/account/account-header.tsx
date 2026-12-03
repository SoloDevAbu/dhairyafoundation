import Link from "next/link"
import { IconDropletFilled } from "@tabler/icons-react"

import { cn } from "@workspace/ui/lib/utils"

import { SITE } from "@/lib/site-content"

/** Slim header for account pages: logo on the left, one action on the right. */
export function AccountHeader({
  children,
  className,
}: {
  children?: React.ReactNode
  /** Width of the inner row, to line up with the page content. */
  className?: string
}) {
  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur supports-backdrop-filter:bg-card/80">
      <div
        className={cn(
          "mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:h-18 sm:px-6",
          className
        )}
      >
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground sm:size-10">
            <IconDropletFilled className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-semibold tracking-tight sm:text-xl">
            {SITE.name}
          </span>
        </Link>
        {children}
      </div>
    </header>
  )
}
