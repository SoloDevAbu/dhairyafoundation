import { Table } from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

/** Header-cell class shared by admin data tables. */
export const ADMIN_TH = "h-11 text-xs font-semibold whitespace-nowrap"

/** Rounded card frame + tinted header row for admin data tables. */
export function AdminTableCard({
  minWidth,
  className,
  children,
}: {
  /** Below this width the table scrolls sideways inside the card. */
  minWidth?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10 [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4 [&_thead]:bg-secondary/70 [&_thead_tr]:hover:bg-transparent",
        className
      )}
    >
      <Table style={minWidth ? { minWidth } : undefined}>{children}</Table>
    </div>
  )
}
