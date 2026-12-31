import type { ActivityRow } from "@/lib/admin/dashboard-meta"
import { timeAgo } from "@/lib/admin/rider-meta"

/** Latest admin and system actions from the audit log. */
export function ActivityFeed({ items }: { items: ActivityRow[] | null }) {
  if (!items || items.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {items ? "No activity yet." : "Activity could not be loaded."}
      </p>
    )
  }
  return (
    <ol className="grid gap-4">
      {items.map((item) => (
        <li key={item.id} className="flex gap-3">
          <span
            className="mt-2 size-2 shrink-0 rounded-full bg-primary"
            aria-hidden
          />
          <p className="text-sm text-foreground/80">
            <strong className="font-semibold text-foreground">
              {item.actor}
            </strong>{" "}
            {item.text} ·{" "}
            <span className="text-muted-foreground">{timeAgo(item.at)}</span>
          </p>
        </li>
      ))}
    </ol>
  )
}
