import { IconDownload } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"

import type { DownloadableReport } from "@/lib/admin-medical-aid-finance-content"

import { DashboardCard } from "../dashboard-card"

export function ReportDownloadsCard({
  reports,
}: {
  reports: DownloadableReport[]
}) {
  return (
    <DashboardCard title="Downloadable Donor & Audit Reports">
      <ul className="grid divide-y">
        {reports.map((r) => (
          <li
            key={r.title}
            className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
          >
            <div className="grid min-w-0 gap-0.5">
              <p className="text-sm">{r.title}</p>
              <p className="text-xs font-medium text-muted-foreground">
                {r.format} · {r.detail}
              </p>
            </div>
            {/* TODO(data): link to the generated file in Supabase Storage. */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Download ${r.title}`}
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
