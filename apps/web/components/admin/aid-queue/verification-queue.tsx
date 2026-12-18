"use client"

import { usePathname } from "next/navigation"
import { IconClipboardCheck } from "@tabler/icons-react"

import type { Kpi } from "@/lib/admin-dashboard-content"
import type { AidQueueItem, VerificationFilter } from "@/lib/admin/aid-meta"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminSearch } from "../admin-search"
import { AidUrgencyFilter } from "../aid-applications/aid-urgency-filter"
import { KpiGrid } from "../kpi-card"
import { SectionHeader } from "../section-header"
import { AidQueueCard } from "./aid-queue-card"

const TABS: { value: VerificationFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "new", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "ready", label: "Ready for committee" },
]

export function VerificationQueue({
  items,
  counts,
  filter,
  query,
  urgency,
  stats,
}: {
  items: AidQueueItem[]
  counts: Record<VerificationFilter, number>
  filter: VerificationFilter
  query: string
  urgency: string | null
  stats: Kpi[]
}) {
  const pathname = usePathname()
  const filtered = Boolean(query) || Boolean(urgency) || filter !== "all"

  const tabHref = (value: VerificationFilter) => {
    const params = new URLSearchParams()
    if (query) params.set("q", query)
    if (urgency) params.set("urgency", urgency)
    if (value !== "all") params.set("status", value)
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Verification Queue"
        description="Call the family and hospital, check each document and complete the six checks. Critical cases and the longest-waiting are first."
      />

      <KpiGrid
        label="Verification summary"
        items={stats}
        className="lg:grid-cols-4"
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter the verification queue"
          tabs={TABS.map((tab) => ({
            label: tab.label,
            href: tabHref(tab.value),
            selected: tab.value === filter,
            count: counts[tab.value],
          }))}
        />
        <div className="flex flex-col gap-2 sm:flex-row">
          <AidUrgencyFilter />
          <AdminSearch
            className="sm:w-72"
            placeholder="Search ID, patient, hospital or phone"
            label="Search the verification queue"
          />
        </div>
      </AdminListToolbar>

      {items.length === 0 ? (
        <AdminEmptyState
          icon={IconClipboardCheck}
          title={
            filtered ? "No cases match these filters" : "Nothing to verify"
          }
          description={
            filtered
              ? undefined
              : "New applications from the website appear here."
          }
          clearHref={filtered ? pathname : undefined}
        />
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2" aria-label="Cases to verify">
          {items.map((item) => (
            <li key={item.id}>
              <AidQueueCard item={item} variant="verification" />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
