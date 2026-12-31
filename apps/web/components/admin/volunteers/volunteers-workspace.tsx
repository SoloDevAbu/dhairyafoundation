"use client"

import * as React from "react"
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

import {
  VOLUNTEER_STATUS_META,
  VOLUNTEER_STATUSES,
  type VolunteerApplication,
} from "@/lib/admin/volunteers-meta"

import { SectionHeader } from "../section-header"
import { VolunteerReviewPanel } from "./volunteer-review-panel"
import { VolunteerTable } from "./volunteer-table"

const ALL = "all"
const SELECT_CLASS = "w-full [&_select]:h-10 [&_select]:bg-card"

export function VolunteersWorkspace({
  volunteers: items,
}: {
  volunteers: VolunteerApplication[]
}) {
  const [query, setQuery] = React.useState("")
  const [status, setStatus] = React.useState<string>(ALL)
  const [activeId, setActiveId] = React.useState<string | null>(
    items[0]?.id ?? null
  )
  const panelRef = React.useRef<HTMLDivElement>(null)

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const digits = q.replace(/\D/g, "")
    return items.filter(
      (v) =>
        (status === ALL || v.status === status) &&
        (!q ||
          v.full_name.toLowerCase().includes(q) ||
          v.email.toLowerCase().includes(q) ||
          v.reference.toLowerCase().includes(q) ||
          (digits.length > 2 && v.phone.replace(/\D/g, "").includes(digits)))
    )
  }, [items, query, status])

  const pendingCount = items.filter((v) => v.status === "pending").length
  const active = items.find((v) => v.id === activeId) ?? null

  const openVolunteer = (id: string) => {
    setActiveId(id)
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    )
  }

  return (
    <>
      <SectionHeader
        as="page"
        title={`Volunteer Applications (${pendingCount} Pending)`}
        description="Review people who applied to volunteer on the website, then approve or reject them."
      />

      <div className="@container">
        <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_minmax(22rem,26rem)] @6xl:grid-cols-[minmax(0,1fr)_28rem]">
          <div className="grid gap-5">
            <div
              role="search"
              aria-label="Filter volunteer applications"
              className="@container grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10 @md:grid-cols-[minmax(12rem,1fr)_12rem]"
            >
              <InputGroup className="h-10 bg-card">
                <InputGroupAddon>
                  <IconSearch aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  type="search"
                  placeholder="Search name, email, phone or number"
                  aria-label="Search name, email, phone or application number"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </InputGroup>
              <NativeSelect
                aria-label="Filter by status"
                className={SELECT_CLASS}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <NativeSelectOption value={ALL}>All Status</NativeSelectOption>
                {VOLUNTEER_STATUSES.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {VOLUNTEER_STATUS_META[s].label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>

            <VolunteerTable
              items={visible}
              total={items.length}
              activeId={activeId}
              onOpen={openVolunteer}
            />
            <p className="text-xs text-muted-foreground" aria-live="polite">
              Showing {visible.length} of {items.length} applications.
            </p>
          </div>

          <div ref={panelRef} className="scroll-mt-20 @4xl:sticky @4xl:top-20">
            {active ? (
              <VolunteerReviewPanel key={active.id} volunteer={active} />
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
