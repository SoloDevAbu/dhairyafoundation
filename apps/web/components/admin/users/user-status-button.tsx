import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import type { UserStatus } from "@/lib/admin-users-content"

/** Soft Block (red) / Unblock (green) toggle for a user account. */
export function UserStatusButton({
  status,
  name,
  label,
  className,
  onToggle,
}: {
  status: UserStatus
  name: string
  /** Visible text override, e.g. "Block User". */
  label?: string
  className?: string
  onToggle: () => void
}) {
  const blocked = status === "blocked"
  const text = label ?? (blocked ? "Unblock" : "Block")
  return (
    <Button
      type="button"
      size="sm"
      aria-label={`${blocked ? "Unblock" : "Block"} ${name}`}
      className={cn(
        "font-semibold",
        blocked
          ? "bg-success/10 text-success hover:bg-success/20"
          : "bg-primary/10 text-primary hover:bg-primary/20",
        className
      )}
      onClick={(e) => {
        // Rows open the user on click; the button must not also do that.
        e.stopPropagation()
        onToggle()
      }}
    >
      {text}
    </Button>
  )
}
