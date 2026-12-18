"use client"

import * as React from "react"
import { IconSearch } from "@tabler/icons-react"
import { toast } from "sonner"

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
  type VolunteerStatus,
} from "@/lib/admin-volunteers-content"

import { SectionHeader } from "../section-header"
import { VolunteerReviewPanel } from "./volunteer-review-panel"
import { VolunteerTable } from "./volunteer-table"

const ALL = "all"
const SELECT_CLASS = "w-full [&_select]:h-10 [&_select]:bg-card"

function nextCertificateNo(items: VolunteerApplication[]) {
  const year = new Date().getFullYear()
  const highest = items.reduce((max, v) => {
    const n = Number(v.certificateNo?.split("-").at(-1))
    return Number.isFinite(n) && n > max ? n : max
  }, 0)
  return `DF-VOL-${year}-${String(highest + 1).padStart(4, "0")}`
}

export function VolunteersWorkspace({
  initialVolunteers,
}: {
  initialVolunteers: VolunteerApplication[]
}) {
  // TODO(data): replace local state with Supabase queries and admin RPCs.
  const [items, setItems] = React.useState(initialVolunteers)
  const [query, setQuery] = React.useState("")
  const [status, setStatus] = React.useState<string>(ALL)
  const [activeId, setActiveId] = React.useState<string | null>(
    initialVolunteers[0]?.id ?? null
  )
  const panelRef = React.useRef<HTMLDivElement>(null)

  const visible = React.useMemo(() => {
    const q = query.trim().toLowerCase()
    const digits = q.replace(/\D/g, "")
    return items.filter(
      (v) =>
        (status === ALL || v.status === status) &&
        (!q ||
          v.name.toLowerCase().includes(q) ||
          v.email.toLowerCase().includes(q) ||
          v.id.toLowerCase().includes(q) ||
          (digits.length > 2 && v.phone.replace(/\D/g, "").includes(digits)))
    )
  }, [items, query, status])

  const pendingCount = items.filter((v) => v.status === "pending").length
  const active = items.find((v) => v.id === activeId) ?? null

  const update = (id: string, patch: Partial<VolunteerApplication>) =>
    setItems((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)))

  const openVolunteer = (id: string) => {
    setActiveId(id)
    requestAnimationFrame(() =>
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })
    )
  }

  const decide = (v: VolunteerApplication, next: VolunteerStatus) => {
    update(v.id, { status: next })
    toast.success(`${v.name}: ${VOLUNTEER_STATUS_META[next].label}`, {
      description:
        next === "approved"
          ? "You can now send the volunteer certificate."
          : `Application #${v.id} updated.`,
    })
  }

  const sendCertificate = (v: VolunteerApplication) => {
    const certificateNo = v.certificateNo ?? nextCertificateNo(items)
    update(v.id, {
      certificateNo,
      certificateSentOn: new Date().toISOString().slice(0, 10),
    })
    toast.success("Certificate sent", {
      description: `${certificateNo} emailed to ${v.email}.`,
    })
  }

  return (
    <>
      <SectionHeader
        as="page"
        title={`Volunteer Applications (${pendingCount} Pending)`}
        description="Review people who applied to volunteer, approve them, and send their certificate by email."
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
                  placeholder="Search name, email or phone"
                  aria-label="Search name, email or phone"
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
              activeId={activeId}
              onOpen={openVolunteer}
            />
            <p className="text-xs text-muted-foreground" aria-live="polite">
              Showing {visible.length} of {items.length} applications.
            </p>
          </div>

          <div ref={panelRef} className="scroll-mt-20 @4xl:sticky @4xl:top-20">
            {active ? (
              <VolunteerReviewPanel
                key={active.id}
                volunteer={active}
                previewCertificateNo={nextCertificateNo(items)}
                onNotesChange={(notes) => update(active.id, { notes })}
                onDecide={(next) => decide(active, next)}
                onSendCertificate={() => sendCertificate(active)}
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
