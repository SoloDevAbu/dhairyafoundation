"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

/** City menu for ambulance lists; the choice lives in the URL (`?city=`). */
export function CityFilter({
  cities,
}: {
  cities: { id: string; label: string }[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <NativeSelect
      aria-label="Filter by city"
      value={searchParams.get("city") ?? ""}
      onChange={(event) => {
        const params = new URLSearchParams(searchParams.toString())
        if (event.target.value) params.set("city", event.target.value)
        else params.delete("city")
        params.delete("page")
        router.replace(`${pathname}?${params}`, { scroll: false })
      }}
    >
      <NativeSelectOption value="">All cities</NativeSelectOption>
      {cities.map((c) => (
        <NativeSelectOption key={c.id} value={c.id}>
          {c.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
