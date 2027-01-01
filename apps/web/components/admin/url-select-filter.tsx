"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

/**
 * Filter menu for admin lists; the choice lives in the URL (`?param=`). Other
 * filters are kept and the page goes back to 1.
 */
export function UrlSelectFilter({
  param,
  label,
  allLabel,
  options,
  className,
}: {
  param: string
  /** Accessible name, e.g. "Filter by city". */
  label: string
  /** The choice that shows everything, e.g. "All cities". */
  allLabel: string
  options: { id: string; label: string }[]
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <NativeSelect
      aria-label={label}
      className={className}
      value={searchParams.get(param) ?? ""}
      onChange={(event) => {
        const params = new URLSearchParams(searchParams.toString())
        if (event.target.value) params.set(param, event.target.value)
        else params.delete(param)
        params.delete("page")
        router.replace(`${pathname}?${params}`, { scroll: false })
      }}
    >
      <NativeSelectOption value="">{allLabel}</NativeSelectOption>
      {options.map((o) => (
        <NativeSelectOption key={o.id} value={o.id}>
          {o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
