"use client"

import * as React from "react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/field"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { Textarea } from "@workspace/ui/components/textarea"

import { updateComplaint } from "@/lib/admin/complaints-actions"
import {
  needsNotes,
  type ComplaintAction,
  type ComplaintRow,
} from "@/lib/admin/complaints-meta"

const TEXT: Record<
  ComplaintAction,
  { title: string; description: string; submit: string; done: string }
> = {
  in_review: {
    title: "Review this complaint",
    description: "Choose who handles it. You can add an update for the person.",
    submit: "Save",
    done: "Complaint updated",
  },
  resolved: {
    title: "Resolve this complaint?",
    description: "This is final. The person who complained is notified.",
    submit: "Resolve",
    done: "Complaint resolved",
  },
  dismissed: {
    title: "Dismiss this complaint?",
    description: "This is final. The person who complained is notified.",
    submit: "Dismiss",
    done: "Complaint dismissed",
  },
}

/** Changes a complaint's status, with the owner and the answer to the person. */
export function ComplaintDialog({
  complaint,
  action,
  owners,
  trigger,
}: {
  complaint: ComplaintRow
  action: ComplaintAction
  owners: { id: string; name: string }[]
  trigger: React.ReactNode
}) {
  const id = React.useId()
  const text = TEXT[action]
  const [open, setOpen] = React.useState(false)
  const [notes, setNotes] = React.useState("")
  const [owner, setOwner] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  // An owner who is no longer an active admin still has to be shown.
  const options =
    complaint.owner && !owners.some((o) => o.id === complaint.owner!.id)
      ? [complaint.owner, ...owners]
      : owners

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (needsNotes(action) && notes.trim().length < 3) {
      setError("Please write an answer (at least 3 characters).")
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await updateComplaint({
        complaint_id: complaint.id,
        status: action,
        resolution_notes: notes.trim() || undefined,
        // Send the owner only when it changed.
        assigned_to:
          owner && owner !== complaint.owner?.id ? owner : undefined,
      })
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success(text.done)
      setOpen(false)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        if (next) {
          setNotes(complaint.notes ?? "")
          setOwner(complaint.owner?.id ?? "")
        }
        setError(null)
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form noValidate onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>{text.title}</DialogTitle>
            <DialogDescription>{text.description}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={`${id}-owner`}>Handled by</FieldLabel>
            <NativeSelect
              id={`${id}-owner`}
              value={owner}
              onChange={(e) => setOwner(e.target.value)}
            >
              {complaint.owner ? null : (
                <NativeSelectOption value="">Not assigned</NativeSelectOption>
              )}
              {options.map((o) => (
                <NativeSelectOption key={o.id} value={o.id}>
                  {o.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={`${id}-notes`}>
              {needsNotes(action) ? "Answer" : "Update (optional)"}
            </FieldLabel>
            <Textarea
              id={`${id}-notes`}
              value={notes}
              maxLength={1000}
              rows={4}
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-hint`}
              onChange={(e) => setNotes(e.target.value)}
            />
            <FieldDescription id={`${id}-hint`}>
              The person who complained can read this in the app. Do not write
              private details here.
            </FieldDescription>
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Back
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : text.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
