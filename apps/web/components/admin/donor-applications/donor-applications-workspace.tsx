"use client"

import * as React from "react"
import { toast } from "sonner"

import {
  APPLICATION_STATUS_META,
  OPEN_STATUSES,
  TOTAL_PENDING_APPLICATIONS,
  type ApplicationStatus,
  type DonorApplication,
} from "@/lib/admin-donor-applications-content"

import { SectionHeader } from "../section-header"
import {
  ALL,
  ApplicationFilters,
  type ApplicationFilterState,
} from "./application-filters"
import { ApplicationReviewPanel } from "./application-review-panel"
import { ApplicationTable } from "./application-table"

const isOpen = (s: ApplicationStatus) => OPEN_STATUSES.includes(s)

export function DonorApplicationsWorkspace({
  initialApplications,
}: {
  initialApplications: DonorApplication[]
}) {
  // TODO(data): replace local state with Supabase mutations.
  const [apps, setApps] = React.useState(initialApplications)
  const [filters, setFilters] = React.useState<ApplicationFilterState>({
    query: "",
    status: ALL,
    group: ALL,
    city: ALL,
  })
  const [activeId, setActiveId] = React.useState<string | null>(
    initialApplications[0]?.id ?? null
  )
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const panelRef = React.useRef<HTMLDivElement>(null)

  const cities = React.useMemo(
    () => [...new Set(initialApplications.map((a) => a.city))].sort(),
    [initialApplications]
  )

  const visible = React.useMemo(() => {
    const q = filters.query.trim().toLowerCase()
    const digits = q.replace(/\D/g, "")
    return apps.filter(
      (a) =>
        (filters.status === ALL || a.status === filters.status) &&
        (filters.group === ALL || a.bloodGroup === filters.group) &&
        (filters.city === ALL || a.city === filters.city) &&
        (!q ||
          a.name.toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q) ||
          (digits.length > 0 && a.phone.replace(/\D/g, "").includes(digits)))
    )
  }, [apps, filters])

  const active = apps.find((a) => a.id === activeId) ?? null
  const decidedHere = initialApplications.filter(
    (a) => isOpen(a.status) && !isOpen(apps.find((x) => x.id === a.id)!.status)
  ).length
  const pendingCount = TOTAL_PENDING_APPLICATIONS - decidedHere

  const updateApp = (id: string, patch: Partial<DonorApplication>) =>
    setApps((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))

  const openApp = (id: string) => {
    setActiveId(id)
    // When the panel sits below the list, bring it into view (no-op when visible).
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    )
  }

  const decide = (id: string, status: ApplicationStatus) => {
    const app = apps.find((a) => a.id === id)
    if (!app) return
    updateApp(id, { status })
    setSelected((prev) => {
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    toast.success(`${app.name} — ${APPLICATION_STATUS_META[status].label}`, {
      description: `Application #${app.id} updated.`,
    })
  }

  const bulkApprove = () => {
    const ids = [...selected]
    setApps((prev) =>
      prev.map((a) => (selected.has(a.id) ? { ...a, status: "approved" } : a))
    )
    setSelected(new Set())
    toast.success(
      `${ids.length} application${ids.length === 1 ? "" : "s"} approved`
    )
  }

  const toggle = (id: string, checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })

  const toggleAll = (checked: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const a of visible) {
        if (!isOpen(a.status)) continue
        if (checked) next.add(a.id)
        else next.delete(a.id)
      }
      return next
    })

  return (
    <>
      <SectionHeader
        as="page"
        title={`Donor Applications (${pendingCount} Pending)`}
        description="Verify new donor registrations before they join the donor network."
      />

      <div className="@container">
        <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(22rem,26rem)] @6xl:grid-cols-[minmax(0,1fr)_28rem]">
          <div className="grid gap-5">
            <ApplicationFilters
              value={filters}
              onChange={setFilters}
              cities={cities}
              selectedCount={selected.size}
              onBulkApprove={bulkApprove}
            />
            <ApplicationTable
              items={visible}
              activeId={activeId}
              onOpen={openApp}
              selected={selected}
              onToggle={toggle}
              onToggleAll={toggleAll}
            />
            <p className="text-xs text-muted-foreground" aria-live="polite">
              Showing {visible.length} of {apps.length} applications on this
              page.
            </p>
          </div>

          <div ref={panelRef} className="scroll-mt-20 @4xl:sticky @4xl:top-20">
            {active ? (
              <ApplicationReviewPanel
                key={active.id}
                application={active}
                onNotesChange={(notes) => updateApp(active.id, { notes })}
                onDecide={(status) => decide(active.id, status)}
              />
            ) : (
              <p className="rounded-xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
                Select an application to review it.
              </p>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
