"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useTransition } from "react"

import { BLOOD_GROUPS } from "@workspace/shared"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { cn } from "@workspace/ui/lib/utils"

import { formatBloodGroup } from "@/lib/blood-meta"

/** Blood group drop-down that keeps its value in the `group` URL param. */
export function BloodGroupFilter({ className }: { className?: string }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [pending, startTransition] = useTransition()
  const value = searchParams.get("group") ?? ""

  function change(next: string) {
    const params = new URLSearchParams(searchParams.toString())
    if (next) params.set("group", next)
    else params.delete("group")
    params.delete("page")
    const qs = params.toString()
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname))
  }

  return (
    <NativeSelect
      aria-label="Filter by blood group"
      value={value}
      onChange={(event) => change(event.target.value)}
      className={cn("w-full sm:w-40", pending && "opacity-70", className)}
    >
      <NativeSelectOption value="">All blood groups</NativeSelectOption>
      {BLOOD_GROUPS.map((group) => (
        <NativeSelectOption key={group} value={group}>
          {formatBloodGroup(group)}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
