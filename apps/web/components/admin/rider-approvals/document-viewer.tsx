"use client"

import * as React from "react"
import { IconColumns, IconFileText, IconZoomIn } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import {
  verifiedCount,
  type RiderApplication,
  type RiderApplicationDoc,
} from "@/lib/admin-rider-approvals-content"

import { RiderAvatar } from "../riders/rider-avatar"

const ZOOM_STEPS = [1, 1.25, 1.5]

export function DocumentViewer({
  application: app,
  doc,
  onApproveDoc,
  onAskReupload,
  onNotesChange,
  onDecide,
}: {
  application: RiderApplication
  doc: RiderApplicationDoc
  onApproveDoc: () => void
  onAskReupload: (reason: string) => void
  onNotesChange: (notes: string) => void
  onDecide: (decision: "approved" | "rejected") => void
}) {
  const [zoom, setZoom] = React.useState(0)
  const [compare, setCompare] = React.useState(true)
  const [reason, setReason] = React.useState(doc.reuploadReason ?? "")
  const reasonId = `reupload-${app.id}-${doc.key}`
  const notesId = `notes-${app.id}`

  const allVerified = verifiedCount(app) === app.docs.length
  const submitted = Boolean(doc.file)

  return (
    <section
      aria-labelledby="viewer-heading"
      className="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
        <div className="grid gap-0.5">
          <h2 id="viewer-heading" className="text-lg font-semibold">
            Document Viewer: {doc.label}
          </h2>
          <p className="text-sm text-muted-foreground">
            Side-by-side compare against Driving License &amp; profile
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Zoom (${Math.round(ZOOM_STEPS[zoom]! * 100)}%)`}
            onClick={() => setZoom((z) => (z + 1) % ZOOM_STEPS.length)}
          >
            <IconZoomIn data-icon="inline-start" aria-hidden />
            Zoom {Math.round(ZOOM_STEPS[zoom]! * 100)}%
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={compare}
            onClick={() => setCompare((c) => !c)}
          >
            <IconColumns data-icon="inline-start" aria-hidden />
            Side-by-Side
          </Button>
        </div>
      </header>

      <div className={cn("grid gap-4", compare && "@container lg:grid-cols-2")}>
        <div className="grid content-start gap-3 rounded-xl bg-secondary/50 p-3 ring-1 ring-primary/10">
          <h3 className="text-xs font-semibold">{doc.label} (PDF/JPG)</h3>
          {/* TODO(data): render the uploaded file from a signed storage URL. */}
          <div className="grid h-40 place-items-center overflow-hidden rounded-lg border border-dashed border-primary/30 bg-card">
            <div
              className="grid justify-items-center gap-2 transition-transform"
              style={{ transform: `scale(${ZOOM_STEPS[zoom]})` }}
            >
              <IconFileText className="size-7 text-primary" aria-hidden />
              <span className="font-mono text-xs">
                {doc.file ??
                  (doc.key === "fee"
                    ? "Fee not paid yet"
                    : "Not submitted yet")}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              className="bg-success text-white hover:bg-success/90"
              disabled={!submitted || doc.status === "verified"}
              onClick={onApproveDoc}
            >
              {doc.status === "verified" ? "Approved" : "Approve Doc"}
            </Button>
            <Button
              type="button"
              className="bg-warning/15 text-warning hover:bg-warning/25"
              disabled={doc.status === "reupload"}
              onClick={() => onAskReupload(reason)}
            >
              Ask Re-upload
            </Button>
          </div>
        </div>

        {compare ? (
          <div className="grid content-start gap-3 rounded-xl bg-secondary/50 p-3 ring-1 ring-primary/10">
            <h3 className="text-xs font-semibold">
              Compare: Driving License &amp; Profile
            </h3>
            <div className="flex h-40 items-center gap-4 rounded-lg bg-card p-4 ring-1 ring-border">
              <RiderAvatar name={app.name} className="size-16 rounded-lg" />
              <div className="grid gap-0.5">
                <span className="font-semibold">{app.name}</span>
                <span className="font-mono text-xs">
                  DL: {app.licenceNumber}
                </span>
                <span className="font-mono text-xs">
                  Valid till: {app.licenceValidTill}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  RC: {app.vehicleRegistration}
                </span>
              </div>
            </div>
            <Label htmlFor={reasonId} className="sr-only">
              Re-upload reason
            </Label>
            <Input
              id={reasonId}
              placeholder="Re-upload reason (if rejecting document)…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-10 bg-card"
            />
          </div>
        ) : null}
      </div>

      <div className="grid gap-2 border-t pt-4">
        <Label htmlFor={notesId} className="text-xs font-semibold">
          Final Verification Notes
        </Label>
        <Textarea
          id={notesId}
          rows={3}
          placeholder={`Confirm all ${app.docs.length} documents and Razorpay registration fee verified…`}
          value={app.notes}
          onChange={(e) => onNotesChange(e.target.value)}
          className="bg-secondary/40"
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {!allVerified && !app.decision ? (
          <p className="mr-auto text-xs text-muted-foreground">
            Verify all {app.docs.length} documents to enable final approval.
          </p>
        ) : null}
        <Button
          type="button"
          size="lg"
          variant="destructive"
          disabled={app.decision === "rejected"}
          onClick={() => onDecide("rejected")}
        >
          Reject Rider
        </Button>
        <Button
          type="button"
          size="lg"
          className="bg-success text-white hover:bg-success/90"
          disabled={!allVerified || app.decision === "approved"}
          onClick={() => onDecide("approved")}
        >
          Approve Rider (Final)
        </Button>
      </div>
    </section>
  )
}
