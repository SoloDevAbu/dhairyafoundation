import type { Metadata } from "next"
import { IconInbox } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { RequestsTable } from "@/components/admin/ambulance/requests-table"
import { SampleDataNote } from "@/components/admin/ambulance/sample-data-note"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import {
  AMBULANCE_REQUESTS,
  REQUEST_TABS,
  type RequestTab,
  requestTab,
} from "@/lib/admin-ambulance-content"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Ambulance Requests",
  description: "Monitor ambulance requests, driver responses and follow-ups.",
}

const TAB_LABELS: Record<RequestTab, string> = {
  collecting: "Collecting",
  "follow-up": "Needs follow-up",
  confirmed: "Confirmed",
  closed: "Expired / cancelled",
}

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined)

export default async function RequestsPage({ searchParams }: PageProps<"/admin/requests">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const raw = one(params.tab)
  const tab: RequestTab = REQUEST_TABS.includes(raw as RequestTab) ? (raw as RequestTab) : "collecting"

  // TODO(data): admin_list_requests(city_id?, status?, date?) + Realtime invalidations.
  const all = AMBULANCE_REQUESTS
  const items = all.filter((r) => requestTab(r) === tab)
  const count = (t: RequestTab) => all.filter((r) => requestTab(r) === t).length

  const responses = all.flatMap((r) => r.responses)
  const answered = responses.filter((x) => x.status !== "pending" && x.status !== "expired").length
  const accepted = responses.filter((x) =>
    ["accepted", "selected", "not_selected", "withdrawn"].includes(x.status)
  ).length

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Ambulance Requests"
        description="Every request reaches all eligible drivers in the pickup city. Users choose the driver; admins follow up, never assign."
      />
      <SampleDataNote />
      <KpiGrid
        label="Request summary"
        className="lg:grid-cols-4"
        items={[
          { label: "Collecting now", value: String(count("collecting")), note: "Open for responses", noteTone: "primary", icon: "clipboard" },
          { label: "Needs follow-up", value: String(count("follow-up")), note: "No drivers or failed delivery", noteTone: "warning", icon: "phone" },
          { label: "Confirmed", value: String(count("confirmed")), note: "Became bookings", noteTone: "success", icon: "circle-check" },
          { label: "Acceptance rate", value: `${answered ? Math.round((accepted / answered) * 100) : 0}%`, note: `${accepted} of ${answered} answers`, noteTone: "neutral", icon: "truck" },
        ]}
      />
      <AdminFilterTabs
        label="Filter requests"
        tabs={REQUEST_TABS.map((t) => ({
          label: TAB_LABELS[t],
          href: `/admin/requests?tab=${t}`,
          selected: t === tab,
          count: count(t),
        }))}
      />
      {items.length === 0 ? (
        <AdminEmptyState icon={IconInbox} title={`No ${TAB_LABELS[tab].toLowerCase()} requests`} />
      ) : (
        <RequestsTable items={items} />
      )}
    </main>
  )
}
