import type { Metadata } from "next"

import { ExportActions } from "@/components/admin/export-actions"
import { DonationsTable } from "@/components/admin/finance/donations-table"
import { FinanceSummary } from "@/components/admin/finance/finance-summary"
import { SectionHeader } from "@/components/admin/section-header"
import {
  FINANCE_SUMMARY,
  RAZORPAY_DONATIONS,
  RECEIPT_80G_META,
} from "@/lib/admin-finance-content"

export const metadata: Metadata = {
  title: "Finance & Donations",
  description:
    "Razorpay donations, 80G receipts, rider registration fees and payouts.",
}

export default function DonationsPage() {
  // TODO(data): fetch this month's payments from Supabase.
  const exportRows: (string | number)[][] = [
    [
      "Payment ID",
      "Donor",
      "City",
      "Amount (INR)",
      "Captured At",
      "80G Status",
      "Receipt No",
    ],
    ...RAZORPAY_DONATIONS.map((d) => [
      d.paymentId,
      d.donor,
      d.city,
      d.amount,
      d.capturedAt,
      RECEIPT_80G_META[d.status].label,
      d.receiptNo ?? "",
    ]),
  ]

  return (
    <main className="mx-auto grid w-full max-w-[90rem] grid-cols-1 content-start gap-5 p-4 sm:p-6 lg:p-8">
      <SectionHeader
        as="page"
        title="Finance, Razorpay Donations & Payouts"
        description="Month-to-date donations, 80G receipts, rider fees and driver payouts."
        action={
          <ExportActions fileName="razorpay-donations" rows={exportRows} />
        }
      />
      <FinanceSummary items={FINANCE_SUMMARY} />
      <DonationsTable donations={RAZORPAY_DONATIONS} />
    </main>
  )
}
