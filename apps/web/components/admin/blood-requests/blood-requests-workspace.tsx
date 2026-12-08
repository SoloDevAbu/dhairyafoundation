"use client"

import { useMemo, useState } from "react"

import type {
  BloodRequest,
  BloodRequestStatus,
} from "@/lib/admin-blood-requests-content"

import { BloodRequestsTable } from "./blood-requests-table"
import { ALL, RequestFilters, type RequestFilterState } from "./request-filters"
import { RequestStageCards } from "./request-stage-cards"

export function BloodRequestsWorkspace({
  requests,
}: {
  requests: BloodRequest[]
}) {
  const [filters, setFilters] = useState<RequestFilterState>({
    city: ALL,
    group: ALL,
    urgency: ALL,
    status: ALL,
  })

  const cities = useMemo(
    () => [...new Set(requests.map((r) => r.city))].sort(),
    [requests]
  )

  const visible = useMemo(
    () =>
      requests.filter(
        (r) =>
          (filters.city === ALL || r.city === filters.city) &&
          (filters.group === ALL || r.bloodGroup === filters.group) &&
          (filters.urgency === ALL || r.urgency === filters.urgency) &&
          (filters.status === ALL || r.status === filters.status)
      ),
    [requests, filters]
  )

  return (
    <>
      <RequestStageCards
        active={
          filters.status === ALL ? null : (filters.status as BloodRequestStatus)
        }
        onSelect={(s) => setFilters((f) => ({ ...f, status: s ?? ALL }))}
      />
      <RequestFilters value={filters} onChange={setFilters} cities={cities} />
      <BloodRequestsTable items={visible} />
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {visible.length} of {requests.length} requests on this page.
      </p>
    </>
  )
}
