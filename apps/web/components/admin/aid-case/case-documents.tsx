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
import { SITE } from "@/lib/site-content"

import { DashboardCard } from "../dashboard-card"
import { TonePill } from "../tone-pill"

export function CaseDocuments({
  caseId,
  reference,
  documents,
  open,
}: {
  caseId: string
  reference: string
  documents: CaseDocument[]
  /** Documents can be reviewed only while the case is under verification. */
  open: boolean
}) {
  const [code, setCode] = React.useState<{ name: string; value: string }>()
  const [pending, start] = React.useTransition()

  const review = (doc: CaseDocument, status: "verified" | "rejected") =>
    start(async () => {
      const result = await reviewAidDocument({
        id: caseId,
        documentId: doc.id,
        reference,
        status,
      })
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      setCode(
        result.replacementCode
          ? { name: doc.name, value: result.replacementCode }
          : undefined
      )
      toast.success(`${doc.name}: ${DOCUMENT_STATUS_META[status].label}`)
    })

  return (
    <DashboardCard
      title="Uploaded Documents"
      description={
        open
          ? "Links open a private copy that expires in 10 minutes."
          : "Documents can be reviewed only while the case is under verification."
      }
    >
      {code ? (
        <div
          role="status"
          className="mb-4 grid gap-1 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm"
        >
          <p className="font-semibold">Replacement code for {code.name}</p>
          <p className="font-mono break-all select-all">{code.value}</p>
          <p className="text-muted-foreground">
            Shown only once and valid for 1 hour. Share it privately with the
            applicant on their registered number, with this page:{" "}
            <span className="font-medium text-foreground select-all">
              {SITE.url}/medical-help/upload-document
            </span>
          </p>
        </div>
      ) : null}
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
                    disabled={pending || !open || d.status !== "pending"}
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
                    disabled={
                      pending ||
                      !open ||
                      !["pending", "rejected"].includes(d.status)
                    }
                    onClick={() => review(d, "rejected")}
                    aria-label={`Ask to re-upload ${d.name}`}
                  >
                    <IconX data-icon="inline-start" aria-hidden />
                    {d.status === "rejected" ? "New code" : "Reject"}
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
