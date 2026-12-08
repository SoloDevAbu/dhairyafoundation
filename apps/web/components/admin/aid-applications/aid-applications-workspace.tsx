"use client"

import * as React from "react"
import { IconPlus } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import {
  AID_STAGES,
  AMOUNT_RANGES,
  type AidApplication,
  type AidStageKey,
} from "@/lib/admin-aid-applications-content"

import { SectionHeader } from "../section-header"
import { AidApplicationsTable } from "./aid-applications-table"
import { ALL, AidFilters, type AidFilterState } from "./aid-filters"
import { AidPipeline } from "./aid-pipeline"

export function AidApplicationsWorkspace({
  applications,
}: {
  applications: AidApplication[]
}) {
  const [filters, setFilters] = React.useState<AidFilterState>({
    stage: ALL,
    city: ALL,
    urgency: ALL,
    amount: ALL,
    receivedFrom: "",
  })

  const cities = React.useMemo(
    () => [...new Set(applications.map((a) => a.city))].sort(),
    [applications]
  )

  const visible = React.useMemo(() => {
    const stage = AID_STAGES.find((s) => s.key === filters.stage)
    const range = AMOUNT_RANGES.find((r) => r.key === filters.amount)
    return applications.filter(
      (a) =>
        (!stage || (stage.statuses as readonly string[]).includes(a.status)) &&
        (filters.city === ALL || a.city === filters.city) &&
        (filters.urgency === ALL || a.urgency === filters.urgency) &&
        (!range ||
          (a.amountRequested >= range.min && a.amountRequested < range.max)) &&
        // ISO dates compare correctly as strings.
        (!filters.receivedFrom || a.receivedOn >= filters.receivedFrom)
    )
  }, [applications, filters])

  const activeStage =
    filters.stage === ALL ? null : (filters.stage as AidStageKey)

  return (
    <>
      <SectionHeader
        as="page"
        title="Medical Aid Applications"
        description="Verify documents, route to committee, and disburse funds directly to hospitals"
        action={
          // TODO(admin): open the manual-entry form for phone / walk-in cases.
          <Button type="button" size="lg">
            <IconPlus data-icon="inline-start" aria-hidden />
            Add application manually
          </Button>
        }
      />

      <AidPipeline
        active={activeStage}
        onSelect={(stage) => setFilters((f) => ({ ...f, stage: stage ?? ALL }))}
      />

      <AidFilters value={filters} onChange={setFilters} cities={cities} />

      <AidApplicationsTable items={visible} />

      <p className="text-xs text-muted-foreground" aria-live="polite">
        Showing {visible.length} of {applications.length} applications on this
        page.
      </p>
    </>
  )
}
