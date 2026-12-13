"use client"

import * as React from "react"
import { toast } from "sonner"

import {
  TOTAL_PENDING_RIDER_APPROVALS,
  type RiderApplication,
  type RiderApplicationDoc,
  type RiderDecision,
} from "@/lib/admin-rider-approvals-content"

import { SectionHeader } from "../section-header"
import { TonePill } from "../tone-pill"
import { ApprovalStepper } from "./approval-stepper"
import { DocumentViewer } from "./document-viewer"
import { PendingQueue } from "./pending-queue"
import { VerificationChecklist } from "./verification-checklist"

/** Open the first document that still needs attention. */
const firstOpenDoc = (app: RiderApplication) =>
  (app.docs.find((d) => d.status !== "verified") ?? app.docs[0])!.key

export function RiderApprovalsWorkspace({
  initialApplications,
}: {
  initialApplications: RiderApplication[]
}) {
  // TODO(data): replace local state with Supabase mutations.
  const [apps, setApps] = React.useState(initialApplications)
  const [activeId, setActiveId] = React.useState(
    initialApplications[0]?.id ?? null
  )
  const [docKey, setDocKey] = React.useState(
    initialApplications[0] ? firstOpenDoc(initialApplications[0]) : ""
  )

  const active = apps.find((a) => a.id === activeId) ?? null
  const doc = active?.docs.find((d) => d.key === docKey) ?? active?.docs[0]
  const pendingCount =
    TOTAL_PENDING_RIDER_APPROVALS - apps.filter((a) => a.decision).length

  const updateApp = (id: string, patch: Partial<RiderApplication>) =>
    setApps((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)))

  const updateDoc = (patch: Partial<RiderApplicationDoc>) => {
    if (!active || !doc) return
    updateApp(active.id, {
      docs: active.docs.map((d) =>
        d.key === doc.key ? { ...d, ...patch } : d
      ),
    })
  }

  const openApp = (id: string) => {
    const app = apps.find((a) => a.id === id)
    if (!app) return
    setActiveId(id)
    setDocKey(firstOpenDoc(app))
  }

  const approveDoc = () => {
    if (!active || !doc) return
    updateDoc({ status: "verified", reuploadReason: undefined })
    toast.success(`${doc.label} verified`, { description: active.name })
    // Move on to the next document that still needs a look.
    const next = active.docs.find(
      (d) => d.key !== doc.key && d.status !== "verified"
    )
    if (next) setDocKey(next.key)
  }

  const askReupload = (reason: string) => {
    if (!active || !doc) return
    const trimmed = reason.trim()
    if (!trimmed) {
      toast.error("Add a re-upload reason first", {
        description: "The rider sees this reason in the app.",
      })
      return
    }
    updateDoc({ status: "reupload", reuploadReason: trimmed })
    toast.success(`Re-upload requested: ${doc.label}`, {
      description: `${active.name} will be notified.`,
    })
  }

  const decide = (decision: RiderDecision) => {
    if (!active) return
    updateApp(active.id, { decision })
    toast.success(
      `${active.name} ${decision === "approved" ? "approved" : "rejected"}`,
      {
        description:
          decision === "approved"
            ? "They can now go online and accept bookings."
            : "They will be notified with your notes.",
      }
    )
  }

  return (
    <>
      <SectionHeader
        as="page"
        title={`Rider Approval Workflow (${pendingCount} Pending)`}
        description="Verify each rider's documents and registration fee before they can take bookings."
        action={
          <TonePill tone="warning">Manual Verification Required</TonePill>
        }
      />

      {active && doc ? (
        <>
          <ApprovalStepper application={active} />
          <div className="@container">
            <div className="grid items-start gap-5 @4xl:grid-cols-[minmax(18rem,2fr)_minmax(0,3fr)]">
              <div className="grid gap-5">
                <PendingQueue
                  items={apps}
                  activeId={activeId}
                  onOpen={openApp}
                />
                <VerificationChecklist
                  docs={active.docs}
                  activeKey={doc.key}
                  onSelect={setDocKey}
                />
              </div>
              <DocumentViewer
                key={`${active.id}-${doc.key}`}
                application={active}
                doc={doc}
                onApproveDoc={approveDoc}
                onAskReupload={askReupload}
                onNotesChange={(notes) => updateApp(active.id, { notes })}
                onDecide={decide}
              />
            </div>
          </div>
        </>
      ) : (
        <p className="rounded-xl bg-card p-6 text-sm text-muted-foreground ring-1 ring-foreground/10">
          No rider applications are waiting for review.
        </p>
      )}
    </>
  )
}
