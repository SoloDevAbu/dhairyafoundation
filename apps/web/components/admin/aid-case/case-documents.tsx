import { IconFileText } from "@tabler/icons-react"

import {
  DOCUMENT_STATUS_META,
  type CaseDocument,
} from "@/lib/admin-aid-case-content"

import { DashboardCard } from "../dashboard-card"
import { TonePill } from "../tone-pill"

export function CaseDocuments({ documents }: { documents: CaseDocument[] }) {
  return (
    <DashboardCard title="Uploaded Documents">
      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No documents uploaded yet.
        </p>
      ) : (
        <ul className="grid divide-y">
          {documents.map((d) => {
            const status = DOCUMENT_STATUS_META[d.status]
            return (
              <li
                key={d.name}
                className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                  <IconFileText className="size-5" aria-hidden />
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <p className="truncate text-sm font-semibold">{d.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.kind} · Uploaded {d.uploadedOn}
                  </p>
                </div>
                <TonePill tone={status.tone} size="sm">
                  {status.label}
                </TonePill>
              </li>
            )
          })}
        </ul>
      )}
    </DashboardCard>
  )
}
