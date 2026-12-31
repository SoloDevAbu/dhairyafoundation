import type { Metadata } from "next"
import { IconBuildingBank } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import {
  AdminFilterTabs,
  AdminListToolbar,
} from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { AdminSearch } from "@/components/admin/admin-search"
import { DisbursementsTable } from "@/components/admin/disbursements/disbursements-table"
import { ExportActions } from "@/components/admin/export-actions"
import { formatDate, formatValue } from "@/components/admin/format"
import { KpiGrid } from "@/components/admin/kpi-card"
import { SectionHeader } from "@/components/admin/section-header"
import {
  DISBURSEMENT_FILTER_LABELS,
  DISBURSEMENT_FILTERS,
  DISBURSEMENT_STATUS_META,
  disbursementTotals,
  indiaDay,
  matchesDisbursement,
  parseDisbursementFilter,
  type DisbursementFilter,
} from "@/lib/admin/disbursement-meta"
import { listDisbursements } from "@/lib/admin/disbursements"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Hospital Disbursements",
  description: "Medical aid paid directly to hospitals.",
}

const PATH = "/admin/disbursements"
const PAGE_SIZE = 20

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : ""

const cases = (count: number) => `${count} ${count === 1 ? "case" : "cases"}`

export default async function DisbursementsPage({
  searchParams,
}: PageProps<"/admin/disbursements">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const query = one(params.q).trim()
  const filter = parseDisbursementFilter(one(params.status))
  const all = await listDisbursements()

  if ("error" in all) {
    return (
      <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
        <AdminLoadError />
      </main>
    )
  }

  // The totals always cover every case; the search narrows the tabs and list.
  const totals = disbursementTotals(all, indiaDay(new Date()))
  const found = all.filter((row) => matchesDisbursement(row, query))
  const inTab = (tab: DisbursementFilter) =>
    tab === "all" ? found : found.filter((row) => row.status === tab)
  const rows = inTab(filter)
  const lastPage = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const page = Math.min(
    lastPage,
    Math.max(1, Math.floor(Number(one(params.page))) || 1)
  )

  const hrefFor = (tab: DisbursementFilter, toPage = 1) => {
    const search = new URLSearchParams()
    if (query) search.set("q", query)
    if (tab !== "all") search.set("status", tab)
    if (toPage > 1) search.set("page", String(toPage))
    const qs = search.toString()
    return qs ? `${PATH}?${qs}` : PATH
  }
  const filtered = Boolean(query) || filter !== "all"

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Hospital Disbursements"
        description="Medical aid approved by the committee and paid directly to hospitals. Open a case to record its payment."
        action={
          rows.length > 0 ? (
            <ExportActions
              fileName="hospital-disbursements"
              rows={[
                [
                  "Application ID",
                  "Patient",
                  "Hospital",
                  "City",
                  "Amount (INR)",
                  "Status",
                  "Approved / paid on",
                  "Bank / UTR reference",
                ],
                ...rows.map((d) => [
                  d.reference,
                  d.patient,
                  d.hospital,
                  d.hospitalCity,
                  d.amount,
                  DISBURSEMENT_STATUS_META[d.status].label,
                  formatDate(d.date),
                  d.bankReference ?? "",
                ]),
              ]}
            />
          ) : undefined
        }
      />
      <KpiGrid
        label="Disbursement totals"
        className="min-[480px]:grid-cols-1 sm:grid-cols-3"
        items={[
          {
            label: `Paid this month (${totals.monthLabel})`,
            value: formatValue(totals.month.amount, "inr"),
            note: cases(totals.month.count),
            noteTone: "success",
            mono: true,
          },
          {
            label: "Approved, still to pay",
            value: formatValue(totals.pending.amount, "inr"),
            note: totals.pending.count
              ? `${cases(totals.pending.count)} waiting for payment`
              : "Nothing waiting",
            noteTone: totals.pending.count ? "warning" : "neutral",
            valueTone: totals.pending.count ? "warning" : undefined,
            mono: true,
          },
          {
            label: `Paid in ${totals.yearLabel}`,
            value: formatValue(totals.year.amount, "inr"),
            note: cases(totals.year.count),
            noteTone: "neutral",
            mono: true,
          },
        ]}
      />
      <AdminListToolbar>
        <AdminFilterTabs
          label="Filter payments by status"
          tabs={DISBURSEMENT_FILTERS.map((tab) => ({
            label: DISBURSEMENT_FILTER_LABELS[tab],
            href: hrefFor(tab),
            selected: tab === filter,
            count: inTab(tab).length,
          }))}
        />
        <AdminSearch
          className="sm:w-72"
          placeholder="Search ID, patient, hospital or UTR"
          label="Search payments by application ID, patient, hospital, city or bank reference"
        />
      </AdminListToolbar>
      {rows.length === 0 ? (
        <AdminEmptyState
          icon={IconBuildingBank}
          title={
            filtered ? "No payments match these filters" : "No payments yet"
          }
          description={
            filtered
              ? undefined
              : "Cases appear here once the committee approves them."
          }
          clearHref={filtered ? PATH : undefined}
        />
      ) : (
        <>
          <DisbursementsTable
            items={rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
          />
          <AdminPagination
            page={page}
            pageSize={PAGE_SIZE}
            total={rows.length}
            hrefFor={(toPage) => hrefFor(filter, toPage)}
            itemLabel="payments"
          />
        </>
      )}
    </main>
  )
}
