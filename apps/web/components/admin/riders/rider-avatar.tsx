import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { cn } from "@workspace/ui/lib/utils"

import { initials } from "@/lib/profile-content"

// TODO(data): show the rider's profile photo (AvatarImage) once stored.
export function RiderAvatar({
  name,
  className,
}: {
  name: string
  className?: string
}) {
  return (
    <Avatar className={cn("size-9", className)}>
      <AvatarFallback className="bg-primary-container text-xs font-semibold text-primary">
        {initials(name)}
      </AvatarFallback>
    </Avatar>
  )
}
