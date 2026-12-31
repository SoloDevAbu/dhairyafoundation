"use client"

import * as React from "react"
import { IconMail, IconPhone } from "@tabler/icons-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"

import {
  reviewVolunteer,
  saveVolunteerNotes,
} from "@/lib/admin/volunteers-actions"
import {
  VOLUNTEER_NOTES_MAX,
  VOLUNTEER_STATUS_META,
  volunteerDate,
  type VolunteerApplication,
  type VolunteerDecision,
} from "@/lib/admin/volunteers-meta"
import {
  VOLUNTEER_AVAILABILITY_LABELS,
  VOLUNTEER_INTEREST_LABELS,
} from "@/lib/volunteer-content"

import { TonePill } from "../tone-pill"

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value}</dd>
    </div>
  )
}

export function VolunteerReviewPanel({
  volunteer: v,
}: {
  volunteer: VolunteerApplication
}) {
  const notesId = `notes-${v.id}`
  const meta = VOLUNTEER_STATUS_META[v.status]
  const savedNotes = v.admin_notes ?? ""
  const [notes, setNotes] = React.useState(savedNotes)
  const [decision, setDecision] = React.useState<VolunteerDecision | null>(null)
  const [pending, start] = React.useTransition()

  const saveNotes = () =>
    start(async () => {
      const result = await saveVolunteerNotes(v.id, notes)
      if ("error" in result) toast.error(result.error)
      else toast.success("Notes saved", { description: v.full_name })
    })

  const decide = (next: VolunteerDecision) =>
    start(async () => {
      const result = await reviewVolunteer(v.id, next, notes)
      if ("error" in result) {
        toast.error(result.error)
        return
      }
      toast.success(`${v.full_name}: ${VOLUNTEER_STATUS_META[next].label}`)
      setDecision(null)
    })

  return (
    <section
      aria-labelledby="volunteer-heading"
      className="grid gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
    >
      <header className="flex items-start justify-between gap-3 border-b pb-4">
        <div className="grid gap-1">
          <p className="font-mono text-sm font-semibold text-primary">
            {v.reference}
          </p>
          <h2 id="volunteer-heading" className="text-2xl font-semibold">
            {v.full_name}
          </h2>
          <p className="text-xs text-muted-foreground">
            Applied {volunteerDate(v.created_at)}
          </p>
        </div>
        <TonePill tone={meta.tone}>{meta.label}</TonePill>
      </header>

      <div className="grid gap-2 text-sm">
        <a
          href={`mailto:${v.email}`}
          className="inline-flex items-center gap-2 hover:text-primary"
        >
          <IconMail className="size-4 text-muted-foreground" aria-hidden />
          {v.email}
        </a>
        <a
          href={`tel:${v.phone.replace(/\s/g, "")}`}
          className="inline-flex items-center gap-2 font-mono hover:text-primary"
        >
          <IconPhone className="size-4 text-muted-foreground" aria-hidden />
          {v.phone}
        </a>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Detail label="City / Area" value={v.city} />
        <Detail label="Date of Birth" value={volunteerDate(v.date_of_birth)} />
        <Detail label="Occupation" value={v.occupation || "—"} />
        <Detail
          label="Availability"
          value={VOLUNTEER_AVAILABILITY_LABELS[v.availability]}
        />
      </dl>

      <div className="grid gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Wants to help with
        </h3>
        <ul className="flex flex-wrap gap-1.5">
          {v.interests.map((i) => (
            <li
              key={i}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium"
            >
              {VOLUNTEER_INTEREST_LABELS[i]}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-2 rounded-xl bg-secondary/70 p-4">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Why they want to volunteer
        </h3>
        <p className="text-sm break-words whitespace-pre-wrap">
          {v.motivation}
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={notesId} className="font-semibold">
          Coordinator Notes
        </Label>
        <Textarea
          id={notesId}
          rows={3}
          placeholder="Add notes from your call with the volunteer…"
          maxLength={VOLUNTEER_NOTES_MAX}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className="bg-card"
        />
        <Button
          type="button"
          variant="outline"
          className="w-fit"
          disabled={pending || notes.trim() === savedNotes}
          onClick={saveNotes}
        >
          Save Notes
        </Button>
      </div>

      {v.status === "pending" ? (
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            size="lg"
            className="h-11 bg-success text-white hover:bg-success/90"
            disabled={pending}
            onClick={() => setDecision("approved")}
          >
            Approve
          </Button>
          <Button
            type="button"
            size="lg"
            variant="destructive"
            className="h-11"
            disabled={pending}
            onClick={() => setDecision("rejected")}
          >
            Reject
          </Button>
        </div>
      ) : (
        <p className="rounded-xl border p-4 text-sm text-muted-foreground">
          {meta.label}
          {v.reviewed_at ? ` on ${volunteerDate(v.reviewed_at)}` : ""}. This
          decision is final.
        </p>
      )}

      <AlertDialog
        open={decision !== null}
        onOpenChange={(open) => {
          if (!open && !pending) setDecision(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {decision === "rejected" ? "Reject" : "Approve"} {v.full_name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This decision cannot be changed later.
              {decision === "rejected"
                ? " They can apply again with a new form."
                : ""}{" "}
              No message is sent automatically, so please call or email them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={decision === "rejected" ? "destructive" : "default"}
              disabled={pending}
              onClick={(event) => {
                // Stay open until the server has saved it.
                event.preventDefault()
                if (decision) decide(decision)
              }}
            >
              {pending
                ? "Saving…"
                : decision === "rejected"
                  ? "Reject"
                  : "Approve"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
