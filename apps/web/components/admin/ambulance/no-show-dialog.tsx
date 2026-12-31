"use client"

import * as React from "react"
import { toast } from "sonner"

import {
  NO_SHOW_CONTACT_CHANNELS,
  type NoShowContactChannel,
} from "@workspace/shared"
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
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { Textarea } from "@workspace/ui/components/textarea"

import { recordNoShow } from "@/lib/admin/ambulance-ops-actions"
import { createIdempotencyKey } from "@/lib/api/idempotency"

const CHANNEL_LABELS: Record<NoShowContactChannel, string> = {
  phone: "Phone call",
  sms: "SMS",
  in_app: "In the app",
  other: "Other",
}

/** Records a no-show with proof that somebody tried to reach the user. */
export function NoShowDialog({
  bookingId,
  trigger,
}: {
  bookingId: string
  trigger: React.ReactNode
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [channel, setChannel] = React.useState<NoShowContactChannel>("phone")
  const [outcome, setOutcome] = React.useState("")
  const [notes, setNotes] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await recordNoShow({
        booking_id: bookingId,
        evidence: { contact_attempts: [{ channel, outcome }], notes },
        idempotency_key: createIdempotencyKey(),
      })
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success("No-show recorded")
      setOpen(false)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        setError(null)
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>Record a no-show?</DialogTitle>
            <DialogDescription>
              The booking closes and both people are notified. Write how the
              user was contacted.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor={`${id}-channel`}>Contacted by</FieldLabel>
            <NativeSelect
              id={`${id}-channel`}
              value={channel}
              onChange={(e) =>
                setChannel(e.target.value as NoShowContactChannel)
              }
            >
              {NO_SHOW_CONTACT_CHANNELS.map((c) => (
                <NativeSelectOption key={c} value={c}>
                  {CHANNEL_LABELS[c]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-outcome`}>What happened</FieldLabel>
            <Input
              id={`${id}-outcome`}
              value={outcome}
              maxLength={200}
              placeholder="Called 3 times, no answer"
              onChange={(e) => setOutcome(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              value={notes}
              maxLength={1000}
              placeholder="Driver waited 20 minutes at the gate."
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
          {error ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Back
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={
                pending || outcome.trim().length < 2 || notes.trim().length < 5
              }
            >
              {pending ? "Saving…" : "Record no-show"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
