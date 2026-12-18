import { cn } from "@workspace/ui/lib/utils"

import type { Tone } from "@/lib/admin-dashboard-content"

import { TONE_SOFT } from "./tone"

/** Small tinted status / urgency label. */
export function TonePill({
  tone,
  size = "default",
  className,
  children,
}: {
  tone: Tone
  size?: "sm" | "default"
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full font-semibold whitespace-nowrap ring-0",
        size === "sm" ? "h-5 px-2 text-[0.6875rem]" : "h-6 px-2.5 text-xs",
        TONE_SOFT[tone],
        className
      )}
    >
      {children}
    </span>
  )
}
