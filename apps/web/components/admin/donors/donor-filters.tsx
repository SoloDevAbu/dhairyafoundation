import { IconSearch } from "@tabler/icons-react"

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
  AVAILABILITY_META,
  DONOR_AVAILABILITIES,
  ELIGIBILITY_META,
  type DonorEligibility,
} from "@/lib/admin-donors-content"

export type DonorFilterState = {
  query: string
  group: string
  city: string
  area: string
  availability: string
  eligibility: string
}

export const ALL = "all"

const SELECT_CLASS = "w-full [&_select]:h-10 [&_select]:bg-card"

const ELIGIBILITIES = Object.keys(ELIGIBILITY_META) as DonorEligibility[]

export function DonorFilters({
  value,
  onChange,
  cities,
  areas,
}: {
  value: DonorFilterState
  onChange: (next: DonorFilterState) => void
  cities: string[]
  /** Areas for the selected city (or every area when no city is chosen). */
  areas: string[]
}) {
  const set = (patch: Partial<DonorFilterState>) =>
    onChange({ ...value, ...patch })

  return (
    <div
      role="search"
      aria-label="Filter verified donors"
      className="@container rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <div className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3 @6xl:grid-cols-6">
        <InputGroup className="h-10 bg-card @md:col-span-2 @3xl:col-span-3 @6xl:col-span-1">
          <InputGroupAddon>
            <IconSearch aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Name or phone…"
            aria-label="Search donor name or phone"
            value={value.query}
            onChange={(e) => set({ query: e.target.value })}
          />
        </InputGroup>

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
          // A new city invalidates the chosen area.
          onChange={(e) => set({ city: e.target.value, area: ALL })}
        >
          <NativeSelectOption value={ALL}>All Cities</NativeSelectOption>
          {cities.map((c) => (
            <NativeSelectOption key={c} value={c}>
              {c}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by area"
          className={SELECT_CLASS}
          value={value.area}
          onChange={(e) => set({ area: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Areas</NativeSelectOption>
          {areas.map((a) => (
            <NativeSelectOption key={a} value={a}>
              {a}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by availability"
          className={SELECT_CLASS}
          value={value.availability}
          onChange={(e) => set({ availability: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Availability</NativeSelectOption>
          {DONOR_AVAILABILITIES.map((a) => (
            <NativeSelectOption key={a} value={a}>
              {AVAILABILITY_META[a].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <NativeSelect
          aria-label="Filter by eligibility"
          className={SELECT_CLASS}
          value={value.eligibility}
          onChange={(e) => set({ eligibility: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Eligibility</NativeSelectOption>
          {ELIGIBILITIES.map((e) => (
            <NativeSelectOption key={e} value={e}>
              {ELIGIBILITY_META[e].label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    </div>
  )
}
