import { IconChecks, IconSearch } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui/components/input-group"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { BLOOD_GROUPS } from "@workspace/shared/constants"

import {
  APPLICATION_STATUSES,
  APPLICATION_STATUS_META,
} from "@/lib/admin-donor-applications-content"

export type ApplicationFilterState = {
  query: string
  status: string
  group: string
  city: string
}

export const ALL = "all"

type ApplicationFiltersProps = {
  value: ApplicationFilterState
  onChange: (next: ApplicationFilterState) => void
  cities: string[]
  selectedCount: number
  onBulkApprove: () => void
}

const SELECT_CLASS = "w-full [&_select]:h-10 [&_select]:bg-card"

export function ApplicationFilters({
  value,
  onChange,
  cities,
  selectedCount,
  onBulkApprove,
}: ApplicationFiltersProps) {
  const set = (patch: Partial<ApplicationFilterState>) =>
    onChange({ ...value, ...patch })

  return (
    <div
      role="search"
      aria-label="Filter donor applications"
      className="@container grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <div className="grid gap-3 @md:grid-cols-2 @2xl:grid-cols-[minmax(12rem,1.4fr)_repeat(3,minmax(8rem,1fr))]">
        <InputGroup className="h-10 bg-card @md:col-span-2 @2xl:col-span-1">
          <InputGroupAddon>
            <IconSearch aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Search donor name or phone"
            aria-label="Search donor name or phone"
            value={value.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </InputGroup>

        <NativeSelect
          aria-label="Filter by status"
          className={SELECT_CLASS}
          value={value.status}
          onChange={(e) => set({ status: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Status</NativeSelectOption>
          {APPLICATION_STATUSES.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {APPLICATION_STATUS_META[s].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by blood group"
          className={SELECT_CLASS}
          value={value.group}
          onChange={(e) => set({ group: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Groups</NativeSelectOption>
          {BLOOD_GROUPS.map((g) => (
            <NativeSelectOption key={g} value={g}>
              {g}
            </NativeSelectOption>
          ))}
        </NativeSelect>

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
      </div>

      <div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={selectedCount === 0}
          onClick={onBulkApprove}
        >
          <IconChecks data-icon="inline-start" aria-hidden />
          Bulk Approve ({selectedCount})
        </Button>
      </div>
    </div>
  )
}
