"use client"

import * as React from "react"
import {
  IconCheck,
  IconExternalLink,
  IconFileOff,
  IconFileText,
  IconFileUpload,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"

import {
  DOCUMENT_STATUS_META,
  formatBytes,
  formatDateTime,
  type ChecklistItem,
} from "@/lib/admin/rider-meta"
import { verifyRiderDocument } from "@/lib/admin/riders-actions"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"

/**
 * Shows one KYC document from a short-lived signed link and lets the admin
 * verify or reject it. Images show inline; PDFs open in a new tab.
 */
export function DocumentViewer({
  item,
  riderName,
}: {
  item: ChecklistItem
  riderName: string
}) {
  const doc = item.document
  const meta = DOCUMENT_STATUS_META[item.status]
  const [pending, startTransition] = React.useTransition()
  const isImage = doc?.mimeType.startsWith("image/") ?? false

  const verify = () => {
    if (!doc) return
    startTransition(async () => {
      const result = await verifyRiderDocument({
        document_id: doc.id,
        status: "verified",
      })
      if ("error" in result) toast.error(result.error)
      else toast.success(`${item.label} verified`, { description: riderName })
    })
  }

  return (
    <section
      aria-labelledby="viewer-heading"
      className="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="viewer-heading" className="text-lg font-semibold">
              {item.label}
            </h2>
            <TonePill size="sm" tone={meta.tone}>
              {meta.label}
            </TonePill>
          </div>
          {doc ? (
            <p className="text-xs text-muted-foreground">
              Uploaded {formatDateTime(doc.uploadedAt)} ·{" "}
              {doc.mimeType === "application/pdf" ? "PDF" : "Image"} ·{" "}
              {formatBytes(doc.sizeBytes)}
            </p>
          ) : null}
        </div>
        {doc?.url ? (
          <Button asChild variant="outline" size="sm">
            <a href={doc.url} target="_blank" rel="noopener noreferrer">
              <IconExternalLink data-icon="inline-start" aria-hidden />
              Open full size
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </Button>
        ) : null}
      </header>

      <div className="grid min-h-72 place-items-center overflow-hidden rounded-lg bg-secondary/50 ring-1 ring-border">
        {!doc ? (
          <Placeholder
            icon={IconFileUpload}
            title="Not uploaded yet"
            text="The rider uploads this document from the ambulance app."
          />
        ) : !doc.url ? (
          <Placeholder
            icon={IconFileOff}
            title="File not found"
            text="The file could not be opened. You can still reject it so the rider uploads it again."
          />
        ) : isImage ? (
          <a
            href={doc.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block p-2"
          >
            {/* Short-lived signed link: plain img, no image optimisation. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={doc.url}
              alt={`${item.label} uploaded by ${riderName}`}
              className="max-h-[28rem] w-auto rounded-md object-contain"
            />
          </a>
        ) : (
          <div className="grid justify-items-center gap-3 p-6 text-center">
            <IconFileText className="size-10 text-primary" aria-hidden />
            <p className="text-sm font-medium">PDF document</p>
            <Button asChild>
              <a href={doc.url} target="_blank" rel="noopener noreferrer">
                <IconExternalLink data-icon="inline-start" aria-hidden />
                Open PDF
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </Button>
          </div>
        )}
      </div>

      {doc?.status === "rejected" && doc.rejectionReason ? (
        <p className="rounded-lg bg-primary/5 px-3 py-2.5 text-sm">
          <span className="font-semibold">Rejected: </span>
          {doc.rejectionReason}
        </p>
      ) : null}

      {doc ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="mr-auto text-xs text-muted-foreground">
            Links to documents expire after 5 minutes. Reload the page if a file
            stops opening.
          </p>
          <ReasonDialog
            trigger={
              <Button
                type="button"
                variant="outline"
                disabled={pending || doc.status === "rejected"}
                className="font-semibold text-primary"
              >
                <IconX data-icon="inline-start" aria-hidden />
                Reject
              </Button>
            }
            title={`Reject ${item.label}?`}
            description="The rider is asked to upload this document again."
            confirmLabel="Reject document"
            destructive
            reasonHint="The rider sees this reason in the app."
            successMessage={`${item.label} rejected`}
            onConfirm={(reason) =>
              verifyRiderDocument({
                document_id: doc.id,
                status: "rejected",
                reason,
              })
            }
          />
          <Button
            type="button"
            className="bg-success text-white hover:bg-success/90"
            disabled={pending || doc.status === "verified"}
            onClick={verify}
          >
            <IconCheck data-icon="inline-start" aria-hidden />
            {doc.status === "verified"
              ? "Verified"
              : pending
                ? "Saving…"
                : "Verify"}
          </Button>
        </div>
      ) : null}
    </section>
  )
}

function Placeholder({
  icon: PlaceholderIcon,
  title,
  text,
}: {
  icon: typeof IconFileOff
  title: string
  text: string
}) {
  return (
    <div className="grid max-w-sm justify-items-center gap-2 p-6 text-center">
      <PlaceholderIcon className="size-9 text-muted-foreground" aria-hidden />
      <p className="font-semibold">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  )
}
