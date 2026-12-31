"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCheck,
  IconExternalLink,
  IconX,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@workspace/ui/components/toggle-group"

import {
  buildDecisions,
  initialChoices,
  ratePerKm,
  reviewProgress,
  type Choice,
  type DriverReview,
  type ReviewItem,
} from "@/lib/admin/driver-review-meta"
import {
  formatDateTime,
  formatDay,
  formatPhone,
  RIDER_STATUS_META,
} from "@/lib/admin/rider-meta"
import type { RiderApplicationDetail } from "@/lib/admin/riders"
import { reviewDriver } from "@/lib/admin/riders-actions"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"

const GROUPS: ReviewItem["group"][] = [
  "Documents",
  "Photos",
  "Ambulance",
  "Service city",
]

/**
 * Review of a V2 driver application. Each piece of evidence is approved or
 * rejected on its own; all choices are saved together with the decision.
 */
export function DriverReviewPage({
  application: app,
  review,
}: {
  application: RiderApplicationDetail
  review: DriverReview
}) {
  const [choices, setChoices] = React.useState(() =>
    initialChoices(review.items)
  )
  const status = RIDER_STATUS_META[app.status]
  const open = app.status === "pending"
  const progress = reviewProgress(review.items, choices)
  const accountBlocked =
    app.accountStatus !== null && app.accountStatus !== "active"

  const facts: [string, string][] = [
    ["Mobile", formatPhone(app.phone)],
    ["Email", app.email ?? "—"],
    ["Service city", review.cityLabel ?? "—"],
    ["Rate", review.ratePaisePerKm ? ratePerKm(review.ratePaisePerKm) : "—"],
    ["Registration", review.registrationNumber ?? "—"],
    ["Driving license", app.licenseNumber],
    [
      "Experience",
      app.experienceYears === null ? "—" : `${app.experienceYears} years`,
    ],
    ["Emergency contact", formatPhone(app.rider?.emergencyContactPhone)],
  ]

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
        <div className="grid gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight">{app.name}</h1>
          <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <TonePill size="sm" tone={status.tone}>
              {status.label}
            </TonePill>
            <span>Applied {formatDay(app.createdAt)}</span>
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid gap-5">
          {GROUPS.map((group) => (
            <section
              key={group}
              aria-label={group}
              className="grid gap-1 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5"
            >
              <h2 className="border-b pb-3 font-semibold">{group}</h2>
              <ul className="divide-y">
                {review.items
                  .filter((i) => i.group === group)
                  .map((item) => (
                    <ItemRow
                      key={item.key}
                      item={item}
                      choice={choices[item.key]!}
                      readOnly={!open}
                      onChange={(choice) =>
                        setChoices((c) => ({ ...c, [item.key]: choice }))
                      }
                    />
                  ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="grid gap-5 lg:sticky lg:top-20">
          <section
            aria-labelledby="applicant-heading"
            className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="applicant-heading" className="border-b pb-3 font-semibold">
              Applicant
            </h2>
            <dl className="grid gap-2.5 text-sm">
              {facts.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[8.5rem_1fr] gap-2">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 font-medium break-words">{value}</dd>
                </div>
              ))}
            </dl>
            {app.notes ? (
              <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-sm">
                <span className="font-semibold">Note: </span>
                {app.notes}
              </p>
            ) : null}
          </section>

          <section
            aria-labelledby="decision-heading"
            className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
          >
            <h2 id="decision-heading" className="font-semibold">
              Final decision
            </h2>
            {open ? (
              <>
                {accountBlocked || !review.cityActive ? (
                  <p className="flex items-start gap-2 rounded-lg bg-warning/10 px-3 py-2.5 text-sm">
                    <IconAlertTriangle
                      className="mt-0.5 size-4 shrink-0 text-warning"
                      aria-hidden
                    />
                    {accountBlocked
                      ? `This account is ${app.accountStatus}. Reactivate it on the Users page before approving.`
                      : `${review.cityLabel} is inactive. Activate it on the Service Cities page before approving.`}
                  </p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  {progress.approved} of {progress.total} items approved
                  {progress.rejected ? `, ${progress.rejected} rejected` : ""}.
                  Nothing is saved until you decide.
                </p>
                {progress.missingReason ? (
                  <p className="text-sm text-destructive">
                    Write a reason for each rejected item.
                  </p>
                ) : null}
                <div className="grid gap-2">
                  <ReasonDialog
                    trigger={
                      <Button
                        type="button"
                        size="lg"
                        disabled={
                          !progress.canApprove ||
                          accountBlocked ||
                          !review.cityActive
                        }
                        className="bg-success text-white hover:bg-success/90"
                      >
                        <IconCheck data-icon="inline-start" aria-hidden />
                        Approve Driver
                      </Button>
                    }
                    title={`Approve ${app.name}?`}
                    description="They can set working hours and switch requests on in the app."
                    confirmLabel="Approve"
                    reason="optional"
                    reasonHint="Saved in the audit log."
                    successMessage={`${app.name} approved`}
                    onConfirm={(reason) =>
                      reviewDriver({
                        application_id: app.id,
                        decisions: buildDecisions("approved", choices),
                        reason: reason || undefined,
                      })
                    }
                  />
                  <ReasonDialog
                    trigger={
                      <Button
                        type="button"
                        size="lg"
                        variant="destructive"
                        disabled={progress.missingReason}
                      >
                        <IconX data-icon="inline-start" aria-hidden />
                        Reject and send back
                      </Button>
                    }
                    title={`Send ${app.name}'s application back?`}
                    description="They can correct the rejected items and apply again."
                    confirmLabel="Reject"
                    destructive
                    reason={progress.rejected > 0 ? "optional" : "required"}
                    reasonHint="The driver sees this with the reason for each rejected item."
                    successMessage={`${app.name} rejected`}
                    onConfirm={(reason) =>
                      reviewDriver({
                        application_id: app.id,
                        decisions: buildDecisions("rejected", choices),
                        reason: reason || undefined,
                      })
                    }
                  />
                </div>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {status.label}
                  {app.reviewedAt ? ` ${formatDateTime(app.reviewedAt)}` : ""}
                  {app.reviewedBy ? ` by ${app.reviewedBy}` : ""}.
                </p>
                {app.rejectionReason ? (
                  <p className="rounded-lg bg-secondary/70 px-3 py-2.5 text-sm">
                    <span className="font-semibold">Reason: </span>
                    {app.rejectionReason}
                  </p>
                ) : null}
                {app.rider ? (
                  <Button asChild variant="outline">
                    <Link href={`/admin/riders/${app.rider.id}`}>
                      Open driver profile
                    </Link>
                  </Button>
                ) : null}
              </>
            )}
          </section>

          {review.history.length > 0 ? (
            <section
              aria-labelledby="history-heading"
              className="grid gap-3 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
            >
              <h2 id="history-heading" className="font-semibold">
                Review history
              </h2>
              <ul className="grid gap-3 text-sm">
                {review.history.map((h) => (
                  <li key={h.round} className="grid gap-0.5">
                    <span className="font-medium">
                      Round {h.round}:{" "}
                      {h.decision === "approved" ? "Approved" : "Rejected"}
                    </span>
                    {h.reason ? <span>{h.reason}</span> : null}
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(h.at)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </>
  )
}

function ItemRow({
  item,
  choice,
  readOnly,
  onChange,
}: {
  item: ReviewItem
  choice: Choice
  readOnly: boolean
  onChange: (choice: Choice) => void
}) {
  return (
    <li className="grid gap-3 py-3">
      <div className="flex flex-wrap items-center gap-3">
        {item.file?.url && item.file.isImage ? (
          <a
            href={item.file.url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0"
          >
            {/* Short-lived signed link: plain img, no image optimisation. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={item.file.url}
              alt={`Open ${item.label} full size`}
              className="size-20 rounded-lg object-cover ring-1 ring-border"
            />
          </a>
        ) : null}
        <div className="grid min-w-40 flex-1 gap-0.5">
          <p className="text-sm font-medium">{item.label}</p>
          {item.detail ? (
            <p className="text-xs text-muted-foreground">{item.detail}</p>
          ) : null}
          {item.file?.url ? (
            <a
              href={item.file.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              Open file <IconExternalLink className="size-3.5" aria-hidden />
            </a>
          ) : item.file ? (
            <p className="text-xs text-warning">File could not be opened.</p>
          ) : null}
        </div>
        {readOnly ? (
          <TonePill
            size="sm"
            tone={
              item.state === "approved"
                ? "success"
                : item.state === "rejected"
                  ? "primary"
                  : "neutral"
            }
          >
            {item.state === "approved"
              ? "Approved"
              : item.state === "rejected"
                ? "Rejected"
                : "Not reviewed"}
          </TonePill>
        ) : (
          <ToggleGroup
            type="single"
            variant="outline"
            aria-label={`Decision for ${item.label}`}
            value={choice.state === "pending" ? "" : choice.state}
            onValueChange={(value) =>
              onChange({
                ...choice,
                state: (value || "pending") as Choice["state"],
              })
            }
          >
            <ToggleGroupItem
              value="approved"
              className="data-[state=on]:bg-success/15 data-[state=on]:text-success"
            >
              <IconCheck aria-hidden /> Approve
            </ToggleGroupItem>
            <ToggleGroupItem
              value="rejected"
              className="data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
            >
              <IconX aria-hidden /> Reject
            </ToggleGroupItem>
          </ToggleGroup>
        )}
      </div>
      {choice.state === "rejected" ? (
        readOnly ? (
          item.reason ? (
            <p className="text-sm text-muted-foreground">
              Reason: {item.reason}
            </p>
          ) : null
        ) : (
          <Input
            value={choice.reason}
            maxLength={500}
            aria-label={`Reason for rejecting ${item.label}`}
            placeholder="Why? The driver sees this."
            onChange={(e) => onChange({ ...choice, reason: e.target.value })}
          />
        )
      ) : null}
    </li>
  )
}
