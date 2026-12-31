"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

/** 80G menu for the donations list; the choice lives in the URL (`?tax=`). */
export function TaxFilter() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <NativeSelect
      aria-label="Filter by 80G receipt"
      value={searchParams.get("tax") ?? ""}
      onChange={(event) => {
        const params = new URLSearchParams(searchParams.toString())
        if (event.target.value) params.set("tax", event.target.value)
        else params.delete("tax")
        params.delete("page")
        router.replace(`${pathname}?${params}`, { scroll: false })
      }}
    >
      <NativeSelectOption value="">80G: all</NativeSelectOption>
      <NativeSelectOption value="yes">80G receipt</NativeSelectOption>
      <NativeSelectOption value="no">No 80G</NativeSelectOption>
    </NativeSelect>
  )
}
