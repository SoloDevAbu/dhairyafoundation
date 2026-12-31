"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconX,
} from "@tabler/icons-react"

import type { RiderDocumentType } from "@workspace/shared"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@workspace/ui/components/avatar"
import { Button } from "@workspace/ui/components/button"

import {
  APPLICATION_SOURCE_LABELS,
  checklistProgress,
  documentChecklist,
  formatDateTime,
  formatDay,
  formatPhone,
  RIDER_STATUS_META,
  vehicleTypeLabel,
} from "@/lib/admin/rider-meta"
import type { RiderApplicationDetail } from "@/lib/admin/riders"
import { reviewRiderApplication } from "@/lib/admin/riders-actions"
import { initials } from "@/lib/profile-content"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"
import { ApprovalStepper } from "./approval-stepper"
import { DocumentViewer } from "./document-viewer"
import { VerificationChecklist } from "./verification-checklist"

/** Review page for one rider application. */
export function ApplicationReview({
  application: app,
}: {
  application: RiderApplicationDetail
}) {
  const items = documentChecklist(app.documents)
  const progress = checklistProgress(items)
  const status = RIDER_STATUS_META[app.status]
  const photo = items.find((i) => i.type === "profile_photo")?.document

  // Open the first document that still needs a look.
  const [selected, setSelected] = React.useState<RiderDocumentType>(
    () =>
      (
        items.find((i) => i.status === "pending") ??
        items.find((i) => i.status !== "verified") ??
        items[0]!
      ).type
  )
  const active = items.find((i) => i.type === selected) ?? items[0]!

  return (
    <>
      <header className="grid gap-5 border-b pb-6">
        <div>
          <Button variant="outline" asChild>
            <Link href="/admin/rider-approvals">
              <IconArrowLeft data-icon="inline-start" aria-hidden />
              All Applications
            </Link>
          </Button>
        </div>
        <div className="flex min-w-0 items-center gap-4">
          <Avatar className="size-16">
            {photo?.url && photo.mimeType.startsWith("image/") ? (
              <AvatarImage src={photo.url} alt="" />
            ) : null}
            <AvatarFallback className="bg-primary-container text-lg font-semibold text-primary">
              {initials(app.name)}
            </AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 gap-1.5">
            <h1 className="truncate text-2xl font-bold tracking-tight">
              {app.name}
            </h1>
            <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              <TonePill size="sm" tone={status.tone}>
                {status.label}
              </TonePill>
              <span>
                Applied {formatDay(app.createdAt)} via{" "}
                {APPLICATION_SOURCE_LABELS[app.source] ?? app.source}
              </span>
            </div>
          </div>
        </div>
      </header>

      <ApprovalStepper
        name={app.name}
        status={app.status}
        uploaded={progress.uploaded}
        verified={progress.verified}
        total={progress.total}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="grid gap-5">
          <ApplicantCard app={app} />
          <VerificationChecklist
            items={items}
            selected={active.type}
            onSelect={setSelected}
          />
        </div>
        <div className="grid gap-5">
          <DocumentViewer
            key={active.document?.id ?? active.type}
            item={active}
            riderName={app.name}
          />
          <DecisionCard
            app={app}
            verified={progress.verified}
            total={progress.total}
          />
        </div>
      </div>
    </>
  )
}

function ApplicantCard({ app }: { app: RiderApplicationDetail }) {
  const rows: [string, React.ReactNode][] = [
    ["Mobile", <span className="font-mono">{formatPhone(app.phone)}</span>],
    ["Email", app.email ?? "—"],
    ["Area", app.cityArea],
    ["Vehicle", <span className="font-mono">{app.vehicleNumber}</span>],
    ["Vehicle type", vehicleTypeLabel(app.vehicleType)],
    ["Model", app.rider?.vehicleModel ?? "—"],
    ["Driving license", <span className="font-mono">{app.licenseNumber}</span>],
    [
      "Experience",
      app.experienceYears === null
        ? "—"
        : `${app.experienceYears} year${app.experienceYears === 1 ? "" : "s"}`,
    ],
    [
      "Emergency contact",
      <span className="font-mono">
        {formatPhone(app.rider?.emergencyContactPhone)}
      </span>,
    ],
  ]

  return (
    <section
      aria-labelledby="applicant-heading"
      className="grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <h2 id="applicant-heading" className="border-b pb-3 font-semibold">
        Applicant
      </h2>
      <dl className="grid gap-2.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[8.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {app.notes ? (
        <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-sm">
          <span className="font-semibold">Note from applicant: </span>
          {app.notes}
        </p>
      ) : null}
    </section>
  )
}

function DecisionCard({
  app,
  verified,
  total,
}: {
  app: RiderApplicationDetail
  verified: number
  total: number
}) {
  if (app.status !== "pending") {
    const status = RIDER_STATUS_META[app.status]
    return (
      <section
        aria-labelledby="decision-heading"
        className="grid gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="decision-heading" className="font-semibold">
            Decision
          </h2>
          <TonePill size="sm" tone={status.tone}>
            {status.label}
          </TonePill>
        </div>
        <p className="text-sm text-muted-foreground">
          {app.reviewedAt
            ? `Reviewed ${formatDateTime(app.reviewedAt)}${
                app.reviewedBy ? ` by ${app.reviewedBy}` : ""
              }.`
            : "This application has been decided."}
        </p>
        {app.rejectionReason ? (
          <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-sm">
            <span className="font-semibold">Reason: </span>
            {app.rejectionReason}
          </p>
        ) : null}
        {app.status === "approved" && app.rider ? (
          <div>
            <Button asChild variant="outline">
              <Link href={`/admin/riders/${app.rider.id}`}>
                Open rider profile
                <IconArrowRight data-icon="inline-end" aria-hidden />
              </Link>
            </Button>
          </div>
        ) : null}
      </section>
    )
  }

  const noAccount = !app.userId
  const accountBlocked = app.accountStatus && app.accountStatus !== "active"

  return (
    <section
      aria-labelledby="decision-heading"
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <h2 id="decision-heading" className="font-semibold">
        Final decision
      </h2>

      {noAccount ? (
        <Notice>
          This application has no app account, so it cannot be approved. Ask the
          person to apply from the Dhairya ambulance app.
        </Notice>
      ) : accountBlocked ? (
        <Notice>
          This person&apos;s account is {app.accountStatus}. Reactivate it on
          the Users page before approving.
        </Notice>
      ) : verified < total ? (
        <Notice>
          {verified} of {total} documents are verified. You can still approve,
          but check every document first.
        </Notice>
      ) : (
        <p className="text-sm text-muted-foreground">
          All {total} documents are verified.
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <ReasonDialog
          trigger={
            <Button type="button" size="lg" variant="destructive">
              <IconX data-icon="inline-start" aria-hidden />
              Reject Rider
            </Button>
          }
          title={`Reject ${app.name}?`}
          description="They cannot take bookings. They can apply again from the app."
          confirmLabel="Reject"
          destructive
          reasonHint="Saved in the audit log and shown to the applicant."
          successMessage={`${app.name} rejected`}
          onConfirm={(reason) =>
            reviewRiderApplication({
              application_id: app.id,
              decision: "rejected",
              reason,
            })
          }
        />
        <ReasonDialog
          trigger={
            <Button
              type="button"
              size="lg"
              disabled={noAccount || Boolean(accountBlocked)}
              className="bg-success text-white hover:bg-success/90"
            >
              <IconCheck data-icon="inline-start" aria-hidden />
              Approve Rider
            </Button>
          }
          title={`Approve ${app.name} as a rider?`}
          description="They can go online in the app and receive ambulance bookings."
          confirmLabel="Approve"
          reason="optional"
          reasonHint="Saved in the audit log."
          successMessage={`${app.name} approved`}
          onConfirm={(reason) =>
            reviewRiderApplication({
              application_id: app.id,
              decision: "approved",
              reason: reason || undefined,
            })
          }
        />
      </div>
    </section>
  )
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2.5 text-sm text-foreground">
      <IconAlertTriangle
        className="mt-0.5 size-4 shrink-0 text-warning"
        aria-hidden
      />
      {children}
    </p>
  )
}
