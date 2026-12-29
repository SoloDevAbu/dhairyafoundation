"use client"

import * as React from "react"
import { toast } from "sonner"

import type { IntakeMode } from "@workspace/shared"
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
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"

import { saveServiceSettings } from "@/lib/admin/settings-actions"
import { INTAKE_OPTIONS, intakeLabel } from "@/lib/admin/settings-meta"

import { DashboardCard } from "../dashboard-card"
import { TonePill } from "../tone-pill"

const CONFIRM_WORD = "CHANGE"

/** Which booking system takes new requests. Needs a typed confirmation. */
export function IntakeModeCard({
  current,
  openLegacyBookings,
}: {
  current: IntakeMode
  /** Old-system bookings still open; null when unknown. */
  openLegacyBookings: number | null
}) {
  const [picked, setPicked] = React.useState<IntakeMode | null>(null)
  const [open, setOpen] = React.useState(false)
  const [word, setWord] = React.useState("")
  const [failure, setFailure] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()
  const mode = picked ?? current
  const target = INTAKE_OPTIONS.find((o) => o.value === mode)!

  function close(next: boolean) {
    if (pending) return
    setOpen(next)
    setWord("")
    setFailure(null)
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (word.trim().toUpperCase() !== CONFIRM_WORD || pending) return
    setFailure(null)
    start(async () => {
      const result = await saveServiceSettings({ intake_mode: mode })
      if ("error" in result) {
        setFailure(result.error)
        return
      }
      toast.success(`Ambulance booking: ${target.label}`)
      setPicked(null)
      setWord("")
      setOpen(false)
    })
  }

  return (
    <DashboardCard
      title="Ambulance Booking Mode"
      description="Which system takes new ambulance requests, in every city."
      action={
        <TonePill
          size="sm"
          tone={
            current === "v2"
              ? "success"
              : current === "paused"
                ? "warning"
                : "neutral"
          }
        >
          Now: {intakeLabel(current)}
        </TonePill>
      }
    >
      <div className="grid gap-5">
        <RadioGroup
          aria-label="Ambulance booking mode"
          value={mode}
          disabled={pending}
          onValueChange={(value) => setPicked(value as IntakeMode)}
          className="gap-3 lg:grid-cols-3"
        >
          {INTAKE_OPTIONS.map((option) => (
            <FieldLabel key={option.value} htmlFor={`intake-${option.value}`}>
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldTitle>{option.label}</FieldTitle>
                  <FieldDescription>{option.description}</FieldDescription>
                </FieldContent>
                <RadioGroupItem
                  id={`intake-${option.value}`}
                  value={option.value}
                />
              </Field>
            </FieldLabel>
          ))}
        </RadioGroup>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {openLegacyBookings === null
              ? "Open bookings in the old system could not be counted."
              : `Open bookings in the old system: ${openLegacyBookings}`}
          </p>
          <Button
            type="button"
            disabled={mode === current || pending}
            onClick={() => setOpen(true)}
          >
            Change mode
          </Button>
        </div>
      </div>

      <AlertDialog open={open} onOpenChange={close}>
        <AlertDialogContent>
          <form onSubmit={save} noValidate className="grid gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Change to {target.label}?</AlertDialogTitle>
              <AlertDialogDescription>
                {target.description} This applies to everyone right away.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {openLegacyBookings && mode !== "legacy" ? (
              <p className="rounded-lg bg-warning/10 p-3 text-sm">
                {openLegacyBookings} old booking
                {openLegacyBookings === 1 ? " is" : "s are"} still open. Check
                them in Bookings first.
              </p>
            ) : null}
            <Field>
              <FieldLabel htmlFor="intake-confirm">
                Type {CONFIRM_WORD} to confirm
              </FieldLabel>
              <Input
                id="intake-confirm"
                autoComplete="off"
                autoCapitalize="characters"
                value={word}
                onChange={(event) => setWord(event.target.value)}
              />
              {failure ? <FieldError>{failure}</FieldError> : null}
            </Field>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={pending}>
                Cancel
              </AlertDialogCancel>
              <Button
                type="submit"
                disabled={pending || word.trim().toUpperCase() !== CONFIRM_WORD}
              >
                {pending ? "Saving…" : "Change mode"}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardCard>
  )
}
