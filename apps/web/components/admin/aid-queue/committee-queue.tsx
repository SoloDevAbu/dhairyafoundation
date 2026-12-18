"use client"

import { usePathname } from "next/navigation"
import { IconGavel } from "@tabler/icons-react"

import type { Kpi } from "@/lib/admin-dashboard-content"
import type { AidQueueItem, CommitteeFilter } from "@/lib/admin/aid-meta"

import { AdminEmptyState } from "../admin-empty-state"
import { AdminFilterTabs, AdminListToolbar } from "../admin-filter-tabs"
import { AdminSearch } from "../admin-search"
import { AidUrgencyFilter } from "../aid-applications/aid-urgency-filter"
import { KpiGrid } from "../kpi-card"
import { SectionHeader } from "../section-header"
import { AidQueueCard } from "./aid-queue-card"

const TABS: { value: CommitteeFilter; label: string }[] = [
  { value: "awaiting", label: "Awaiting decision" },
  { value: "decided", label: "Recent decisions" },
]

export function CommitteeQueue({
  items,
  counts,
  filter,
  query,
  urgency,
  stats,
}: {
  items: AidQueueItem[]
  counts: Record<CommitteeFilter, number>
  filter: CommitteeFilter
  query: string
  urgency: string | null
  stats: Kpi[]
}) {
  const pathname = usePathname()
  const filtered = Boolean(query) || Boolean(urgency)

  const tabHref = (value: CommitteeFilter) => {
    const params = new URLSearchParams()
    if (query) params.set("q", query)
    if (urgency) params.set("urgency", urgency)
    if (value !== "awaiting") params.set("status", value)
    const qs = params.toString()
    return qs ? `${pathname}?${qs}` : pathname
  }

  return (
    <>
      <SectionHeader
        as="page"
        title="Committee Approvals"
        description="Verified cases ready for a decision. Approve the full amount, sanction part of it, or reject with a reason. Aid is paid only to the hospital."
      />

      <KpiGrid
        label="Committee summary"
        items={stats}
        className="lg:grid-cols-4"
      />

      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter committee cases"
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
            label="Search committee cases"
          />
        </div>
      </AdminListToolbar>

      {items.length === 0 ? (
        <AdminEmptyState
          icon={IconGavel}
          title={
            filtered
              ? "No cases match these filters"
              : filter === "awaiting"
                ? "No cases waiting for the committee"
                : "No decisions yet"
          }
          description={
            filtered
              ? undefined
              : filter === "awaiting"
                ? "Cases appear here once all six verification checks are done."
                : undefined
          }
          clearHref={filtered ? tabHref(filter).split("?")[0] : undefined}
        />
      ) : (
        <ul
          className="grid gap-4 xl:grid-cols-2"
          aria-label={
            filter === "awaiting"
              ? "Cases awaiting decision"
              : "Recent decisions"
          }
        >
          {items.map((item) => (
            <li key={item.id}>
              <AidQueueCard
                item={item}
                variant={filter === "awaiting" ? "committee" : "decided"}
              />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
