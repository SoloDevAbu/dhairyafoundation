"use client"

import { useMemo, useState } from "react"
import { IconSearch, IconUserSearch } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui/components/empty"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { BLOOD_GROUPS } from "@workspace/shared/constants"
import type { BloodGroup } from "@workspace/shared/types"

import type { MatchDonor } from "@/lib/admin-donor-outreach-content"

import { DashboardCard } from "../dashboard-card"
import { DonorMatchCard } from "./donor-match-card"

type Query = { city: string; group: BloodGroup }

const SELECT_CLASS = "[&_select]:h-10 [&_select]:bg-card"

const search = (donors: MatchDonor[], q: Query) =>
  donors.filter(
    (d) => d.eligible && d.city === q.city && d.bloodGroup === q.group
  )

export function EligibleDonorSearch({
  donors,
  defaultQuery,
}: {
  donors: MatchDonor[]
  defaultQuery: Query
}) {
  const cities = useMemo(
    () => [...new Set(donors.map((d) => d.city))].sort(),
    [donors]
  )
  const [draft, setDraft] = useState(defaultQuery)
  const [query, setQuery] = useState(defaultQuery)
  const results = useMemo(() => search(donors, query), [donors, query])

  return (
    <DashboardCard
      title="Quick Eligible Donor Search"
      description="Search eligible donors by city and blood group without opening a specific request."
      action={
        <form
          role="search"
          aria-label="Find eligible donors"
          className="flex flex-wrap gap-2 @3xl:justify-end"
          onSubmit={(e) => {
            e.preventDefault()
            setQuery(draft)
          }}
        >
          <NativeSelect
            aria-label="City"
            className={SELECT_CLASS}
            value={draft.city}
            onChange={(e) => setDraft({ ...draft, city: e.target.value })}
          >
            {cities.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label="Blood group"
            className={SELECT_CLASS}
            value={draft.group}
            onChange={(e) =>
              setDraft({ ...draft, group: e.target.value as BloodGroup })
            }
          >
            {BLOOD_GROUPS.map((g) => (
              <NativeSelectOption key={g} value={g}>
                {g}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button type="submit" size="lg">
            <IconSearch data-icon="inline-start" aria-hidden />
            Find Eligible Donors
          </Button>
        </form>
      }
      // Stack the search controls under the title until the card is wide.
      className="@container [&_[data-slot=card-action]]:col-start-1! [&_[data-slot=card-action]]:row-span-1! [&_[data-slot=card-action]]:row-start-3! [&_[data-slot=card-action]]:justify-self-start! @3xl:[&_[data-slot=card-action]]:col-start-2! @3xl:[&_[data-slot=card-action]]:row-span-2! @3xl:[&_[data-slot=card-action]]:row-start-1! @3xl:[&_[data-slot=card-action]]:self-center @3xl:[&_[data-slot=card-action]]:justify-self-end! [&_[data-slot=card-header]]:grid-cols-1! @3xl:[&_[data-slot=card-header]]:grid-cols-[1fr_auto]!"
    >
      <p className="sr-only" aria-live="polite">
        {results.length} eligible {query.group} donors in {query.city}
      </p>
      {results.length > 0 ? (
        <ul className="grid gap-3 @3xl:grid-cols-2">
          {results.map((d) => (
            <li key={d.id}>
              <DonorMatchCard donor={d} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty className="border border-dashed py-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IconUserSearch aria-hidden />
            </EmptyMedia>
            <EmptyTitle>No eligible donors found</EmptyTitle>
            <EmptyDescription>
              No {query.group} donors in {query.city} are eligible right now.
              Try a nearby city or a compatible blood group.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </DashboardCard>
  )
}
