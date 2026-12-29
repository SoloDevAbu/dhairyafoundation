"use client"

import { exportDonations } from "@/lib/admin/donations-actions"
import type { DonationFilter } from "@/lib/admin/donations-meta"

import { ExportActions } from "../export-actions"

/** Exports every donation that matches the current filters. */
export function DonationsExport({ filter }: { filter: DonationFilter }) {
  return (
    <ExportActions fileName="donations" rows={() => exportDonations(filter)} />
  )
}
