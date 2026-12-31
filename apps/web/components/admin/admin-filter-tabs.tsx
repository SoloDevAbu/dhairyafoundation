import Link from "next/link"

import { cn } from "@workspace/ui/lib/utils"

export type AdminFilterTab = {
  label: string
  href: string
  selected: boolean
  /** Shown as a small badge when known. */
  count?: number
}

/**
 * Pill-style filter tabs for admin lists ("All 25 · Pending 3 · …"). Each tab
 * is a link, so the filter lives in the URL.
 */
export function AdminFilterTabs({
  label,
  tabs,
  className,
}: {
  /** Accessible name, e.g. "Filter by status". */
  label: string
  tabs: AdminFilterTab[]
  className?: string
}) {
  return (
    <nav aria-label={label} className={cn("-mx-1 overflow-x-auto", className)}>
      <ul className="flex gap-1 px-1">
        {tabs.map((tab) => (
          <li key={tab.label}>
            <Link
              href={tab.href}
              aria-current={tab.selected ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors",
                tab.selected
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground/70 hover:bg-secondary hover:text-foreground"
              )}
            >
              {tab.label}
              {tab.count !== undefined ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 font-mono text-xs",
                    tab.selected
                      ? "bg-primary-foreground/20"
                      : "bg-secondary text-muted-foreground"
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Card that holds a list's filter tabs on the left and search on the right. */
export function AdminListToolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid gap-3 rounded-xl bg-card p-3 ring-1 ring-foreground/10 sm:flex sm:items-center sm:justify-between sm:p-2 sm:pl-3">
      {children}
    </div>
  )
}
