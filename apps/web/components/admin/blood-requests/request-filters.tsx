import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { BLOOD_GROUPS, URGENCY_LEVELS } from "@workspace/shared/constants"

import { URGENCY_META } from "@/lib/admin-aid-applications-content"
import {
  BLOOD_REQUEST_STATUSES,
  BLOOD_REQUEST_STATUS_META,
} from "@/lib/admin-blood-requests-content"

export const ALL = "all"

export type RequestFilterState = {
  city: string
  group: string
  urgency: string
  status: string
}

const SELECT_CLASS =
  "w-full [&_select]:h-9 [&_select]:border-primary/15 [&_select]:bg-secondary/50"

export function RequestFilters({
  value,
  onChange,
  cities,
}: {
  value: RequestFilterState
  onChange: (next: RequestFilterState) => void
  cities: string[]
}) {
  const set = (patch: Partial<RequestFilterState>) =>
    onChange({ ...value, ...patch })

  return (
    <div
      role="search"
      aria-label="Filter blood requests"
      className="@container rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <div className="grid gap-2.5 @md:grid-cols-2 @3xl:grid-cols-4">
        <NativeSelect
          aria-label="Filter by city"
          className={SELECT_CLASS}
          value={value.city}
          onChange={(e) => set({ city: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Cities</NativeSelectOption>
          {cities.map((c) => (
            <NativeSelectOption key={c} value={c}>
              {c}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by blood group"
          className={SELECT_CLASS}
          value={value.group}
          onChange={(e) => set({ group: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Blood Groups</NativeSelectOption>
          {BLOOD_GROUPS.map((g) => (
            <NativeSelectOption key={g} value={g}>
              {g}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by urgency"
          className={SELECT_CLASS}
          value={value.urgency}
          onChange={(e) => set({ urgency: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Urgency</NativeSelectOption>
          {URGENCY_LEVELS.map((u) => (
            <NativeSelectOption key={u} value={u}>
              {URGENCY_META[u].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by status"
          className={SELECT_CLASS}
          value={value.status}
          onChange={(e) => set({ status: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Statuses</NativeSelectOption>
          {BLOOD_REQUEST_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {BLOOD_REQUEST_STATUS_META[s].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  )
}
