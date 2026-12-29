"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import { COMPLAINT_CATEGORIES } from "@workspace/shared"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

import { COMPLAINT_CATEGORY_LABELS } from "@/lib/admin/complaints-meta"

/** Category menu for complaints; the choice lives in the URL (`?category=`). */
export function CategoryFilter() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <NativeSelect
      aria-label="Filter by category"
      value={searchParams.get("category") ?? ""}
      onChange={(event) => {
        const params = new URLSearchParams(searchParams.toString())
        if (event.target.value) params.set("category", event.target.value)
        else params.delete("category")
        params.delete("page")
        router.replace(`${pathname}?${params}`, { scroll: false })
      }}
    >
      <NativeSelectOption value="">All categories</NativeSelectOption>
      {COMPLAINT_CATEGORIES.map((category) => (
        <NativeSelectOption key={category} value={category}>
          {COMPLAINT_CATEGORY_LABELS[category]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
