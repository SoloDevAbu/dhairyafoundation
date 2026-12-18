"use client"

import * as React from "react"
import {
  IconCheck,
  IconExternalLink,
  IconFileText,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"

import { reviewAidDocument } from "@/lib/admin/aid-actions"
import { DOCUMENT_STATUS_META, type CaseDocument } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"
import { TonePill } from "../tone-pill"

export function CaseDocuments({
  reference,
  documents,
}: {
  reference: string
  documents: CaseDocument[]
}) {
  const [pending, start] = React.useTransition()

  const review = (doc: CaseDocument, status: CaseDocument["status"]) =>
    start(async () => {
      const result = await reviewAidDocument({
        documentId: doc.id,
        reference,
        status,
      })
      if ("error" in result) toast.error(result.error)
      else toast.success(`${doc.name}: ${DOCUMENT_STATUS_META[status].label}`)
    })

  return (
    <DashboardCard
      title="Uploaded Documents"
      description="Links open a private copy that expires in 10 minutes."
    >
      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">No documents uploaded.</p>
      ) : (
        <ul className="grid divide-y">
          {documents.map((d) => {
            const status = DOCUMENT_STATUS_META[d.status]
            return (
              <li
                key={d.id}
                className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                  <IconFileText className="size-5" aria-hidden />
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  {d.url ? (
                    <a
                      href={d.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 truncate text-sm font-semibold underline-offset-4 hover:text-primary hover:underline"
                    >
                      {d.name}
                      <IconExternalLink
                        className="size-3.5 shrink-0"
                        aria-hidden
                      />
                    </a>
                  ) : (
                    <p className="truncate text-sm font-semibold">{d.name}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {d.kind} · {d.size} · Uploaded {d.uploadedOn}
                  </p>
                </div>
                <TonePill tone={status.tone} size="sm">
                  {status.label}
                </TonePill>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending || d.status === "verified"}
                    onClick={() => review(d, "verified")}
                    aria-label={`Mark ${d.name} verified`}
                  >
                    <IconCheck data-icon="inline-start" aria-hidden />
                    Verify
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending || d.status === "rejected"}
                    onClick={() => review(d, "rejected")}
                    aria-label={`Ask to re-upload ${d.name}`}
                  >
                    <IconX data-icon="inline-start" aria-hidden />
                    Reject
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </DashboardCard>
  )
}
