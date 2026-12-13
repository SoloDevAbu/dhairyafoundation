import { IconCheck, IconX } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import {
  OPEN_STATUSES,
  type ApplicationStatus,
  type DonorApplication,
} from "@/lib/admin-donor-applications-content"

import { ApplicationStatusBadge } from "./application-status-badge"

type ApplicationReviewPanelProps = {
  application: DonorApplication
  onNotesChange: (notes: string) => void
  onDecide: (status: ApplicationStatus) => void
}

function Field({
  label,
  value,
  mono,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="grid gap-1.5">
      <dt className="text-sm font-semibold">{label}</dt>
      <dd
        className={cn(
          "flex h-11 items-center rounded-lg border bg-card px-3.5 text-sm",
          mono && "font-mono"
        )}
      >
        {value}
      </dd>
    </div>
  )
}

export function ApplicationReviewPanel({
  application: app,
  onNotesChange,
  onDecide,
}: ApplicationReviewPanelProps) {
  const notesId = `notes-${app.id}`
  const decided = !OPEN_STATUSES.includes(app.status)
  // A pending application is "Under Review" once a verifier opens it.
  const shownStatus = app.status === "pending" ? "under_review" : app.status

  return (
    <section
      aria-labelledby="review-heading"
      className="grid gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
    >
      <header className="flex items-start justify-between gap-3 border-b pb-4">
        <div className="grid gap-1">
          <p className="font-mono text-sm font-semibold text-primary">
            #{app.id}
          </p>
          <h2 id="review-heading" className="text-2xl font-semibold">
            {app.name}
          </h2>
          <p className="font-mono text-xs text-muted-foreground">{app.phone}</p>
        </div>
        <ApplicationStatusBadge status={shownStatus} />
      </header>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
        <Field label="Blood Group" value={app.bloodGroup} mono />
        <Field label="Weight (kg)" value={String(app.weightKg)} />
        <Field label="City" value={app.city} />
        <Field label="Haemoglobin" value={`${app.haemoglobin} g/dL`} mono />
      </dl>

      <div className="grid gap-3 rounded-xl bg-secondary/70 p-4">
        <h3 className="text-sm font-semibold">Eligibility Screening Answers</h3>
        <ul className="grid gap-2.5">
          {app.screening.map((s) => (
            <li
              key={s.question}
              className="flex items-center justify-between gap-3 text-sm"
            >
              <span>{s.question}</span>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 text-xs font-semibold",
                  s.passed ? "text-success" : "text-primary"
                )}
              >
                {s.passed ? "Yes" : "No"}
                {s.passed ? (
                  <IconCheck className="size-4" aria-hidden />
                ) : (
                  <IconX className="size-4" aria-hidden />
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={notesId} className="font-semibold">
          Verifier Notes
        </Label>
        <Textarea
          id={notesId}
          rows={3}
          placeholder="Add internal medical verification notes…"
          value={app.notes}
          onChange={(e) => onNotesChange(e.target.value)}
          className="bg-card"
        />
      </div>

      <div className="grid grid-cols-[1.3fr_1.3fr_1fr] gap-2.5">
        <Button
          type="button"
          size="lg"
          className="h-11 bg-success text-white hover:bg-success/90"
          disabled={app.status === "approved"}
          onClick={() => onDecide("approved")}
        >
          Approve
        </Button>
        <Button
          type="button"
          size="lg"
          className="h-11 bg-warning/15 text-warning hover:bg-warning/25"
          disabled={app.status === "info_needed"}
          onClick={() => onDecide("info_needed")}
        >
          Request Info
        </Button>
        <Button
          type="button"
          size="lg"
          variant="destructive"
          className="h-11"
          disabled={app.status === "rejected"}
          onClick={() => onDecide("rejected")}
        >
          Reject
        </Button>
      </div>
      {decided ? (
        <p className="-mt-2 text-xs text-muted-foreground">
          A decision is recorded. Choosing another action will change it.
        </p>
      ) : null}
    </section>
  )
}
