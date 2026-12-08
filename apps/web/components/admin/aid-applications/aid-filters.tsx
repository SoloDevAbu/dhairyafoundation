import { Input } from "@workspace/ui/components/input"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { URGENCY_LEVELS } from "@workspace/shared/constants"

import {
  AID_STAGES,
  AMOUNT_RANGES,
  URGENCY_META,
} from "@/lib/admin-aid-applications-content"

export const ALL = "all"

export type AidFilterState = {
  stage: string
  city: string
  urgency: string
  amount: string
  /** yyyy-mm-dd: show applications received on or after this date. */
  receivedFrom: string
}

type AidFiltersProps = {
  value: AidFilterState
  onChange: (next: AidFilterState) => void
  cities: string[]
}

const SELECT_CLASS =
  "w-full [&_select]:h-9 [&_select]:border-primary/15 [&_select]:bg-secondary/50"

export function AidFilters({ value, onChange, cities }: AidFiltersProps) {
  const set = (patch: Partial<AidFilterState>) =>
    onChange({ ...value, ...patch })

  return (
    <div
      role="search"
      aria-label="Filter aid applications"
      className="@container rounded-xl bg-card p-3 ring-1 ring-foreground/10"
    >
      <div className="grid gap-2.5 @md:grid-cols-2 @3xl:grid-cols-5">
        <NativeSelect
          aria-label="Filter by status"
          className={SELECT_CLASS}
          value={value.stage}
          onChange={(e) => set({ stage: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Statuses</NativeSelectOption>
          {AID_STAGES.map((s) => (
            <NativeSelectOption key={s.key} value={s.key}>
              {s.label}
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
          aria-label="Filter by amount requested"
          className={SELECT_CLASS}
          value={value.amount}
          onChange={(e) => set({ amount: e.target.value })}
        >
          <NativeSelectOption value={ALL}>All Amounts</NativeSelectOption>
          {AMOUNT_RANGES.map((r) => (
            <NativeSelectOption key={r.key} value={r.key}>
              {r.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>

        <Input
          type="date"
          aria-label="Received on or after"
          title="Received on or after"
          className="h-9 border-primary/15 bg-secondary/50 @md:col-span-2 @3xl:col-span-1"
          value={value.receivedFrom}
          onChange={(e) => set({ receivedFrom: e.target.value })}
        />
      </div>
    </div>
  )
}
