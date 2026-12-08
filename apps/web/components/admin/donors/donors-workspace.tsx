"use client"

import * as React from "react"

import {
  TOTAL_VERIFIED_DONORS,
  donorEligibility,
  nextEligibleDate,
  type VerifiedDonor,
} from "@/lib/admin-donors-content"

import { SectionHeader } from "../section-header"
import { formatValue } from "../format"
import { ALL, DonorFilters, type DonorFilterState } from "./donor-filters"
import { DonorsTable } from "./donors-table"

const uniqueSorted = (values: string[]) => [...new Set(values)].sort()

export function DonorsWorkspace({
  donors,
  today,
}: {
  donors: VerifiedDonor[]
  /** ISO date eligibility is measured against (from the server). */
  today: string
}) {
  const [filters, setFilters] = React.useState<DonorFilterState>({
    query: "",
    group: ALL,
    city: ALL,
    area: ALL,
    availability: ALL,
    eligibility: ALL,
  })

  const rows = React.useMemo(
    () =>
      donors.map((d) => ({
        ...d,
        nextEligible: nextEligibleDate(d),
        eligibility: donorEligibility(d, today),
      })),
    [donors, today]
  )

  const cities = React.useMemo(
    () => uniqueSorted(donors.map((d) => d.city)),
    [donors]
  )
  const areas = React.useMemo(
    () =>
      uniqueSorted(
        donors
          .filter((d) => filters.city === ALL || d.city === filters.city)
          .map((d) => d.area)
      ),
    [donors, filters.city]
  )

  const visible = React.useMemo(() => {
    const q = filters.query.trim().toLowerCase()
    const digits = q.replace(/\D/g, "")
    return rows.filter(
      (d) =>
        (filters.group === ALL || d.bloodGroup === filters.group) &&
        (filters.city === ALL || d.city === filters.city) &&
        (filters.area === ALL || d.area === filters.area) &&
        (filters.availability === ALL ||
          d.availability === filters.availability) &&
        (filters.eligibility === ALL ||
          d.eligibility === filters.eligibility) &&
        (!q ||
          d.name.toLowerCase().includes(q) ||
          (digits.length > 0 && d.phone.replace(/\D/g, "").includes(digits)))
    )
  }, [rows, filters])

  return (
    <>
      <SectionHeader
        as="page"
        title={`Verified Donors Directory (${formatValue(TOTAL_VERIFIED_DONORS, "count")})`}
        description="Search verified donors by group, location, eligibility and availability."
      />
      <DonorFilters
        value={filters}
        onChange={setFilters}
        cities={cities}
        areas={areas}
      />
      <DonorsTable items={visible} />
      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {visible.length} of {donors.length} donors on this page.
      </p>
    </>
  )
}
