"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconArrowLeft,
  IconBell,
  IconBellRinging,
  IconCheck,
  IconLock,
  IconPhone,
  IconPlayerPlay,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"

import type { BloodRequestStatus } from "@workspace/shared"
import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Field, FieldLabel } from "@workspace/ui/components/field"
import { Textarea } from "@workspace/ui/components/textarea"

import type { BloodRequestDetail } from "@/lib/admin/blood"
import {
  broadcastBloodRequest,
  updateBloodRequest,
  type BroadcastSummary,
} from "@/lib/admin/blood-actions"
import { formatDateTime, formatPhone, timeAgo } from "@/lib/admin/rider-meta"
import {
  BLOOD_REQUEST_STATUS_META,
  formatBloodGroup,
  isEmergencyRequest,
  URGENCY_LABELS,
  URGENCY_TONES,
} from "@/lib/blood-meta"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"

const CARD = "grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"

/** Admin view of one blood request: details, status and donor alert. */
export function RequestDetail({
  request: r,
  children,
}: {
  request: BloodRequestDetail
  /** Right column, e.g. the matching donors list. */
  children?: React.ReactNode
}) {
  const status = BLOOD_REQUEST_STATUS_META[r.status]

  return (
    <>
      <header className="grid gap-5 border-b pb-6">
        <div>
          <Button variant="outline" asChild>
            <Link href="/admin/blood-requests">
              <IconArrowLeft data-icon="inline-start" aria-hidden />
              All Requests
            </Link>
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <span
              aria-label={`Blood group ${formatBloodGroup(r.bloodGroup)}`}
              className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary text-2xl font-bold text-primary-foreground"
            >
              {formatBloodGroup(r.bloodGroup)}
            </span>
            <div className="grid min-w-0 gap-1.5">
              <h1 className="truncate text-2xl font-bold tracking-tight">
                {r.patientName}
              </h1>
              <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                <TonePill size="sm" tone={status.tone}>
                  {status.label}
                </TonePill>
                <TonePill size="sm" tone={URGENCY_TONES[r.urgency]}>
                  {URGENCY_LABELS[r.urgency]}
                </TonePill>
                <span title={formatDateTime(r.createdAt)}>
                  Received {timeAgo(r.createdAt)}
                </span>
              </div>
            </div>
          </div>
          <Button asChild>
            <a href={`tel:${r.requesterPhone}`}>
              <IconPhone data-icon="inline-start" aria-hidden />
              Call {r.requesterName.split(" ")[0]}
            </a>
          </Button>
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="grid gap-5">
          <RequestInfoCard request={r} />
          <StatusCard request={r} />
          <AlertCard request={r} />
        </div>
        <div className="grid gap-5">{children}</div>
      </div>
    </>
  )
}

function RequestInfoCard({ request: r }: { request: BloodRequestDetail }) {
  const rows: [string, React.ReactNode][] = [
    [
      "Blood needed",
      `${r.units} unit${r.units === 1 ? "" : "s"} of ${formatBloodGroup(r.bloodGroup)}`,
    ],
    ["Hospital", r.hospitalName],
    ["Address", r.hospitalAddress],
    ["Needed by", r.neededBy ? formatDateTime(r.neededBy) : "Not given"],
    ["Contact", r.requesterName],
    [
      "Phone",
      <span className="font-mono">{formatPhone(r.requesterPhone)}</span>,
    ],
    ["Sent from", r.fromAccount ? "Signed-in account" : "Website (guest)"],
    ["Received", formatDateTime(r.createdAt)],
  ]
  return (
    <section aria-labelledby="request-heading" className={CARD}>
      <h2 id="request-heading" className="border-b pb-3 font-semibold">
        Request
      </h2>
      <dl className="grid gap-2.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[7.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** Next statuses an admin can choose from the current one. */
const NEXT_STATUSES: Record<BloodRequestStatus, BloodRequestStatus[]> = {
  open: ["in_progress", "fulfilled", "cancelled"],
  in_progress: ["fulfilled", "cancelled", "open"],
  fulfilled: [],
  cancelled: [],
  expired: [],
}

const STATUS_ACTIONS: Record<
  BloodRequestStatus,
  { label: string; icon: typeof IconCheck; success: string }
> = {
  open: { label: "Reopen", icon: IconPlayerPlay, success: "Request reopened" },
  in_progress: {
    label: "Start working",
    icon: IconPlayerPlay,
    success: "Marked in progress",
  },
  fulfilled: {
    label: "Mark fulfilled",
    icon: IconCheck,
    success: "Marked fulfilled",
  },
  cancelled: { label: "Cancel", icon: IconX, success: "Request cancelled" },
  expired: { label: "Expire", icon: IconX, success: "Request expired" },
}

function StatusCard({ request: r }: { request: BloodRequestDetail }) {
  const [notes, setNotes] = React.useState(r.adminNotes ?? "")
  const [saving, startTransition] = React.useTransition()
  const terminal = BLOOD_REQUEST_STATUS_META[r.status].terminal
  const notesChanged = notes.trim() !== (r.adminNotes ?? "").trim()

  function saveNotes() {
    startTransition(async () => {
      const result = await updateBloodRequest({
        request_id: r.id,
        status: r.status,
        admin_notes: notes,
      })
      if ("error" in result) toast.error(result.error)
      else toast.success("Notes saved")
    })
  }

  return (
    <section aria-labelledby="status-heading" className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <h2 id="status-heading" className="font-semibold">
          Status &amp; notes
        </h2>
        {r.handledBy ? (
          <span className="text-xs text-muted-foreground">
            Last handled by {r.handledBy} · {timeAgo(r.updatedAt)}
          </span>
        ) : null}
      </div>

      {terminal ? (
        <p className="flex items-center gap-2 rounded-lg bg-secondary/70 px-3 py-2.5 text-sm">
          <IconLock className="size-4 shrink-0" aria-hidden />
          This request is{" "}
          {BLOOD_REQUEST_STATUS_META[r.status].label.toLowerCase()} and can no
          longer change.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {NEXT_STATUSES[r.status].map((next) => {
            const action = STATUS_ACTIONS[next]
            const Icon = action.icon
            const final = BLOOD_REQUEST_STATUS_META[next].terminal
            return (
              <ReasonDialog
                key={next}
                trigger={
                  <Button
                    variant={
                      next === "fulfilled"
                        ? "default"
                        : next === "cancelled"
                          ? "outline"
                          : "secondary"
                    }
                  >
                    <Icon data-icon="inline-start" aria-hidden />
                    {action.label}
                  </Button>
                }
                title={`${action.label}?`}
                description={
                  final
                    ? "This is final: the request cannot be reopened afterwards."
                    : `The request moves to "${BLOOD_REQUEST_STATUS_META[next].label}".`
                }
                confirmLabel={action.label}
                destructive={next === "cancelled"}
                reason={next === "cancelled" ? "required" : "optional"}
                reasonHint="Saved as the admin note on this request."
                successMessage={action.success}
                onConfirm={(reason) =>
                  updateBloodRequest({
                    request_id: r.id,
                    status: next,
                    admin_notes: reason || null,
                  })
                }
              />
            )
          })}
        </div>
      )}

      <Field>
        <FieldLabel htmlFor="admin-notes">Admin notes</FieldLabel>
        <Textarea
          id="admin-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Calls made, donors found, hospital updates…"
          disabled={terminal}
        />
      </Field>
      {terminal ? null : (
        <div>
          <Button
            variant="outline"
            onClick={saveNotes}
            disabled={!notesChanged || saving}
          >
            {saving ? "Saving…" : "Save notes"}
          </Button>
        </div>
      )}
    </section>
  )
}

function AlertCard({ request: r }: { request: BloodRequestDetail }) {
  const [includeAppUsers, setIncludeAppUsers] = React.useState(true)
  const [summary, setSummary] = React.useState<BroadcastSummary | null>(null)
  const sent = Boolean(r.broadcastAt)
  const canSend = r.status === "open" || r.status === "in_progress"
  const emergency = isEmergencyRequest(r.urgency, r.neededBy)

  async function send(force: boolean, reason: string) {
    const result = await broadcastBloodRequest({
      request_id: r.id,
      force_rebroadcast: force,
      include_general_app_users: includeAppUsers,
      reason: reason || null,
    })
    if ("error" in result) return { error: result.error }
    setSummary(result.summary)
    return { ok: true as const }
  }

  return (
    <section aria-labelledby="alert-heading" className={CARD}>
      <h2
        id="alert-heading"
        className="flex items-center gap-2 border-b pb-3 font-semibold"
      >
        <IconBellRinging className="size-5 text-primary" aria-hidden />
        Emergency donor alert
      </h2>

      {sent ? (
        <p className="text-sm">
          <span className="font-semibold">
            {r.notifiedCount} {r.notifiedCount === 1 ? "person" : "people"}
          </span>{" "}
          alerted by push and SMS · {formatDateTime(r.broadcastAt)}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          {emergency
            ? "No alert was sent yet (auto-alerts may be switched off)."
            : "Planned requests are not alerted automatically."}{" "}
          Sending alerts matching, available donors past the 90-day gap.
        </p>
      )}

      {summary ? (
        <dl className="grid grid-cols-2 gap-2 rounded-lg bg-secondary/70 p-3 text-sm sm:grid-cols-4">
          {(
            [
              ["Notified", summary.notified_users_count],
              ["Push sent", summary.fcm_sent_count],
              ["SMS sent", summary.sms_sent_count],
              ["Failed", summary.failed_count],
            ] as const
          ).map(([label, value]) => (
            <div key={label} className="grid">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {canSend ? (
        <>
          <Field orientation="horizontal">
            <Checkbox
              id="include-app-users"
              checked={includeAppUsers}
              onCheckedChange={(v) => setIncludeAppUsers(v === true)}
            />
            <FieldLabel htmlFor="include-app-users" className="font-normal">
              Also alert app users who have not registered as donors
            </FieldLabel>
          </Field>
          <div>
            {sent ? (
              <ReasonDialog
                trigger={
                  <Button variant="outline">
                    <IconBell data-icon="inline-start" aria-hidden />
                    Resend alert
                  </Button>
                }
                title="Resend the emergency alert?"
                description="Everyone who matches gets another push notification and SMS. Only resend when the need has changed or no donor has come forward."
                confirmLabel="Resend alert"
                reason="required"
                reasonHint="Kept in the audit log."
                successMessage="Alert sent again"
                onConfirm={(reason) => send(true, reason)}
              />
            ) : (
              <ReasonDialog
                trigger={
                  <Button>
                    <IconBellRinging data-icon="inline-start" aria-hidden />
                    Send alert to donors
                  </Button>
                }
                title="Send the emergency alert?"
                description={`Matching ${formatBloodGroup(r.bloodGroup)} donors get a push notification and an SMS with the hospital name.`}
                confirmLabel="Send alert"
                reason="none"
                successMessage="Alert sent"
                onConfirm={() => send(false, "")}
              />
            )}
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Alerts can only be sent for open or in-progress requests.
        </p>
      )}
    </section>
  )
}
