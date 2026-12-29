"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"

import {
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

import { activityTitle, AUDIT_GROUPS } from "@/lib/admin/audit-meta"

/** Activity menu: a whole area or one action, in the URL (`?type=`). */
export function AuditTypeFilter() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <NativeSelect
      aria-label="Filter by activity"
      className="w-full sm:w-64"
      value={searchParams.get("type") ?? ""}
      onChange={(event) => {
        const params = new URLSearchParams(searchParams.toString())
        if (event.target.value) params.set("type", event.target.value)
        else params.delete("type")
        params.delete("page")
        router.replace(`${pathname}?${params}`, { scroll: false })
      }}
    >
      <NativeSelectOption value="">All activity</NativeSelectOption>
      {AUDIT_GROUPS.map((group) => (
        <NativeSelectOptGroup key={group.value} label={group.label}>
          <NativeSelectOption value={group.value}>
            All: {group.label}
          </NativeSelectOption>
          {Object.keys(group.actions).map((action) => (
            <NativeSelectOption key={action} value={action}>
              {activityTitle(action)}
            </NativeSelectOption>
          ))}
        </NativeSelectOptGroup>
      ))}
    </NativeSelect>
  )
}
