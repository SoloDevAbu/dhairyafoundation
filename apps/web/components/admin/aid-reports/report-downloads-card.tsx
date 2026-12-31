"use client"

import { IconDownload } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import { downloadCsv } from "@/lib/download-csv"

import { DashboardCard } from "../dashboard-card"

export type ReportDownload = {
  title: string
  detail: string
  /** File name without extension. */
  fileName: string
  /** First row is the header. */
  rows: (string | number)[][]
}

export function ReportDownloadsCard({
  reports,
}: {
  reports: ReportDownload[]
}) {
  return (
    <DashboardCard
      title="Download reports"
      description="Excel (CSV) files for the selected year."
    >
      <ul className="grid divide-y">
        {reports.map((r) => (
          <li
            key={r.fileName}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <div className="grid min-w-0 gap-0.5">
              <p className="text-sm font-medium">{r.title}</p>
              <p className="text-xs text-muted-foreground">{r.detail}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              aria-label={`Download ${r.title}`}
              onClick={() => downloadCsv(r.fileName, r.rows)}
            >
              <IconDownload data-icon="inline-start" aria-hidden />
              Download
            </Button>
          </li>
        ))}
      </ul>
    </DashboardCard>
  )
}
