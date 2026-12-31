"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

/** Date box for admin lists; the choice lives in the URL. */
export function DateFilter({
  label,
  param = "date",
  className,
}: {
  /** Accessible name, e.g. "Filter by pickup date". */
  label: string
  param?: string
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const value = searchParams.get(param) ?? ""

  return (
    <Input
      // Start again when the URL changes elsewhere ("Clear filters", Back).
      key={value}
      type="date"
      aria-label={label}
      title={label}
      defaultValue={value}
      className={cn("w-40 bg-background", className)}
      onChange={(event) => {
        const next = event.target.value
        // Half-typed years look like 0002: wait for a full one.
        if (next && next < "2000") return
        const params = new URLSearchParams(searchParams.toString())
        if (next) params.set(param, next)
        else params.delete(param)
        params.delete("page")
        router.replace(`${pathname}?${params}`, { scroll: false })
      }}
    />
  )
}
