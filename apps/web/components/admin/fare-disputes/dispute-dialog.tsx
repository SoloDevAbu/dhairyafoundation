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
import { Textarea } from "@workspace/ui/components/textarea"

import { updateFareDispute } from "@/lib/admin/fare-disputes-actions"
import type { DisputeAction } from "@/lib/admin/fare-disputes-meta"

const TEXT: Record<
  DisputeAction,
  { title: string; description: string; submit: string; done: string }
> = {
  under_review: {
    title: "Review this fare",
    description: "Write what you are checking or what you found so far.",
    submit: "Save",
    done: "Dispute under review",
  },
  resolved: {
    title: "Resolve this dispute?",
    description:
      "This is final and cannot be reopened. It records your decision only: no fare is changed and no money is refunded.",
    submit: "Resolve",
    done: "Dispute resolved",
  },
}

/** Records a review note or the final decision on a fare dispute. */
export function DisputeDialog({
  bookingId,
  currentNotes,
  action,
  trigger,
}: {
  bookingId: string
  currentNotes: string | null
  action: DisputeAction
  trigger: React.ReactNode
}) {
  const id = React.useId()
  const text = TEXT[action]
  const [open, setOpen] = React.useState(false)
  const [notes, setNotes] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (notes.trim().length < 3) {
      setError("Please write notes (at least 3 characters).")
      return
    }
    setError(null)
    startTransition(async () => {
      const result = await updateFareDispute({
        booking_id: bookingId,
        status: action,
        notes: notes.trim(),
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
        if (next) setNotes(currentNotes ?? "")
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
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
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
              Saved on the booking, replacing the notes shown before. Do not
              write private details here.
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
