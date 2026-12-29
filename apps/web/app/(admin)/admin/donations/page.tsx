import type { Metadata } from "next"
import { IconReceiptRupee } from "@tabler/icons-react"

import { AdminEmptyState } from "@/components/admin/admin-empty-state"
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs"
import { AdminLoadError } from "@/components/admin/admin-load-error"
import { AdminPagination } from "@/components/admin/admin-pagination"
import { DateFilter } from "@/components/admin/date-filter"
import { DonationsExport } from "@/components/admin/finance/donations-export"
import { DonationsTable } from "@/components/admin/finance/donations-table"
import { FinanceSummary } from "@/components/admin/finance/finance-summary"
import { TaxFilter } from "@/components/admin/finance/tax-filter"
import { SectionHeader } from "@/components/admin/section-header"
import { getFinanceTotals } from "@/lib/admin/dashboard"
import { countDonations, listDonations } from "@/lib/admin/donations"
import { DONATION_TABS, type DonationFilter } from "@/lib/admin/donations-meta"
import { istDay } from "@/lib/admin/ist-day"
import { formatPaise } from "@/lib/admin/rider-meta"
import { requireAdmin } from "@/lib/auth/require-admin"

export const metadata: Metadata = {
  title: "Donations",
  description: "Razorpay donations and 80G receipts.",
}

const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : undefined
const day = (v: string | string[] | undefined) => {
  const value = one(v)
  return value && istDay(value) ? value : null
}

export default async function DonationsPage({
  searchParams,
}: PageProps<"/admin/donations">) {
  const check = await requireAdmin()
  if (!check.ok) return null

  const params = await searchParams
  const tab =
    DONATION_TABS.find((t) => t.value === one(params.status)) ??
    DONATION_TABS[0]!
  const tax = one(params.tax)
  const filter: DonationFilter = {
    tab: tab.value,
    tax: tax === "yes" || tax === "no" ? tax : null,
    from: day(params.from),
    to: day(params.to),
  }
  const page = Math.max(1, Math.floor(Number(one(params.page))) || 1)

  const [data, counts, totals] = await Promise.all([
    listDonations(filter, page),
    countDonations(filter),
    getFinanceTotals(),
  ])
  const href = (status: string, toPage = 1) => {
    const query = new URLSearchParams({ status })
    if (filter.tax) query.set("tax", filter.tax)
    if (filter.from) query.set("from", filter.from)
    if (filter.to) query.set("to", filter.to)
    if (toPage > 1) query.set("page", String(toPage))
    return `/admin/donations?${query}`
  }

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Donations"
        description="Money given on the website through Razorpay, with 80G receipts."
        action={<DonationsExport filter={filter} />}
      />
      {totals ? (
        <FinanceSummary
          items={[
            {
              label: "Donations received this month",
              value: formatPaise(totals.donationsPaise),
            },
            {
              label: "Payments received this month",
              value: totals.donationsCount.toLocaleString("en-IN"),
            },
            {
              label: "Driver commission due now",
              value: formatPaise(totals.commissionDuePaise),
            },
          ]}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <TaxFilter />
        <DateFilter label="From date" param="from" />
        <span className="text-sm text-muted-foreground">to</span>
        <DateFilter label="To date" param="to" />
      </div>
      <AdminFilterTabs
        label="Filter donations by status"
        className="print:hidden"
        tabs={DONATION_TABS.map((t) => ({
          label: t.label,
          href: href(t.value),
          selected: t === tab,
          count: counts?.[t.value],
        }))}
      />
      {"error" in data ? (
        <AdminLoadError />
      ) : data.rows.length === 0 ? (
        <AdminEmptyState
          icon={IconReceiptRupee}
          title="No donations here yet"
          clearHref={
            filter.tax || filter.from || filter.to
              ? `/admin/donations?status=${tab.value}`
              : undefined
          }
        />
      ) : (
        <>
          <DonationsTable items={data.rows} />
          <AdminPagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            hrefFor={(p) => href(tab.value, p)}
            itemLabel="donations"
          />
        </>
      )}
    </main>
  )
}
