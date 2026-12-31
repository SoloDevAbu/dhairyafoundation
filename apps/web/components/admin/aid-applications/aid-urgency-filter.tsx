"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useTransition } from "react"

import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { cn } from "@workspace/ui/lib/utils"

import { AID_URGENCIES, URGENCY_META } from "@/lib/admin/aid-meta"

/** Urgency drop-down that keeps its value in the `urgency` URL param. */
export function AidUrgencyFilter({ className }: { className?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const value = searchParams.get("urgency") ?? ""

  function change(next: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (next) params.set("urgency", next)
    else params.delete("urgency")
    params.delete("page")
    const qs = params.toString()
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname))
  }

  return (
    <NativeSelect
      aria-label="Filter by urgency"
      value={value}
      onChange={(event) => change(event.target.value)}
      className={cn("w-full sm:w-40", pending && "opacity-70", className)}
    >
      <NativeSelectOption value="">All urgencies</NativeSelectOption>
      {AID_URGENCIES.map((urgency) => (
        <NativeSelectOption key={urgency} value={urgency}>
          {URGENCY_META[urgency].label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
