import Link from "next/link"
import { IconCalendarEvent } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { CAMP_REGISTER_HREF } from "@/lib/camps-content"

/** Shown when no camp is planned, or none besides the featured one. */
export function NoCampsNotice({
  more = false,
  className,
}: {
  more?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        "mx-auto grid max-w-xl justify-items-center gap-3 rounded-2xl border bg-card px-6 py-10 text-center",
        className
      )}
    >
      <IconCalendarEvent className="size-8 text-primary" aria-hidden />
      <p className="text-lg font-semibold">
        {more ? "No other camps planned yet" : "No camps planned right now"}
      </p>
      <p className="text-sm text-muted-foreground">
        New camps appear here as soon as they are confirmed. Want to hold one at
        your college, office or society? Tell us.
      </p>
      <Button asChild size="lg" variant="outline" className="mt-1 h-11 px-5">
        <Link href={CAMP_REGISTER_HREF}>Contact Us</Link>
      </Button>
    </div>
  )
}
