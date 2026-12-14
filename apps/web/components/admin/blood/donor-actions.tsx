"use client"

import * as React from "react"
import {
  IconCalendarPlus,
  IconCheck,
  IconPlayerPause,
  IconPlayerPlay,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"

import type { DonorRow } from "@/lib/admin/blood"
import { updateBloodDonor } from "@/lib/admin/blood-actions"

import { ReasonDialog } from "../reason-dialog"

/** Keep the donor's own notes and add the admin's note after them. */
const withNote = (existing: string | null, note: string) =>
  [existing, note].filter(Boolean).join(" | ").slice(0, 1000)

/**
 * Row actions for a donor. `queue` shows the verification decision
 * (Verify / Not suitable); `list` shows availability and donation actions.
 */
export function DonorActions({
  donor,
  mode,
}: {
  donor: DonorRow
  mode: "queue" | "list"
}) {
  const [pending, startTransition] = React.useTransition()

  function run(
    input: Omit<Parameters<typeof updateBloodDonor>[0], "donor_id">,
    success: string
  ) {
    startTransition(async () => {
      const result = await updateBloodDonor({ donor_id: donor.id, ...input })
      if ("error" in result) toast.error(result.error)
      else toast.success(success)
    })
  }

  if (mode === "queue") {
    return (
      <div className="flex flex-wrap justify-end gap-2">
        <ReasonDialog
          trigger={
            <Button size="sm" variant="outline" disabled={pending}>
              <IconX data-icon="inline-start" aria-hidden />
              Not suitable
            </Button>
          }
          title={`Mark ${donor.name} as not suitable?`}
          description="The donor is paused and gets no emergency alerts. You can resume them later from the Donors list."
          confirmLabel="Mark not suitable"
          destructive
          reason="required"
          reasonHint="Added to the donor's notes for other admins."
          successMessage="Donor paused"
          onConfirm={(reason) =>
            updateBloodDonor({
              donor_id: donor.id,
              is_available: false,
              notes: withNote(donor.notes, `Not suitable: ${reason}`),
            })
          }
        />
        <Button
          size="sm"
          disabled={pending}
          onClick={() => run({ is_verified: true }, `${donor.name} verified`)}
        >
          <IconCheck data-icon="inline-start" aria-hidden />
          Verify
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-wrap justify-end gap-2">
      {!donor.isVerified ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => run({ is_verified: true }, `${donor.name} verified`)}
        >
          <IconCheck data-icon="inline-start" aria-hidden />
          Verify
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          run(
            { is_available: !donor.isAvailable },
            donor.isAvailable ? "Donor paused" : "Donor available again"
          )
        }
      >
        {donor.isAvailable ? (
          <IconPlayerPause data-icon="inline-start" aria-hidden />
        ) : (
          <IconPlayerPlay data-icon="inline-start" aria-hidden />
        )}
        {donor.isAvailable ? "Pause" : "Resume"}
      </Button>
      <RecordDonationDialog donor={donor} />
    </div>
  )
}

/** Records the date a donor last gave blood (starts the 90-day gap). */
function RecordDonationDialog({ donor }: { donor: DonorRow }) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [date, setDate] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const [today, setToday] = React.useState("")
  React.useEffect(() => {
    const now = new Date()
    const pad = (n: number) => String(n).padStart(2, "0")
    setToday(
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    )
  }, [])

  function save() {
    setError(null)
    startTransition(async () => {
      const result = await updateBloodDonor({
        donor_id: donor.id,
        last_donated_on: date,
      })
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success("Donation recorded")
      setOpen(false)
      setDate("")
    })
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        if (!next) setError(null)
      }}
    >
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <IconCalendarPlus data-icon="inline-start" aria-hidden />
        Record donation
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Record a donation</AlertDialogTitle>
          <AlertDialogDescription>
            {donor.name} will not get emergency alerts for 90 days after this
            date.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor={id}>Donation date</FieldLabel>
          <Input
            id={id}
            type="date"
            value={date}
            max={today || undefined}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={error ? true : undefined}
          />
          {error ? <FieldError>{error}</FieldError> : null}
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button disabled={!date || pending} onClick={save}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
