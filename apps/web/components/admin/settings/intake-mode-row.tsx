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

import { TonePill } from "../tone-pill"

const CONFIRM_WORD = "CHANGE"

/** Which booking system takes new requests. Needs a typed confirmation. */
export function IntakeModeRow({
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
  const ready = mode !== current && word.trim().toUpperCase() === CONFIRM_WORD
  const target = INTAKE_OPTIONS.find((o) => o.value === mode)!

  function close(next: boolean) {
    if (pending) return
    setOpen(next)
    setPicked(null)
    setWord("")
    setFailure(null)
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!ready || pending) return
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
    <div className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="text-sm font-medium">Booking mode</span>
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
          {intakeLabel(current)}
        </TonePill>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        Change
      </Button>

      <AlertDialog open={open} onOpenChange={close}>
        <AlertDialogContent>
          <form onSubmit={save} noValidate className="grid gap-4">
            <AlertDialogHeader>
              <AlertDialogTitle>Change booking mode</AlertDialogTitle>
              <AlertDialogDescription>
                This applies to every city right away.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <RadioGroup
              aria-label="Booking mode"
              value={mode}
              disabled={pending}
              onValueChange={(value) => setPicked(value as IntakeMode)}
              className="gap-2"
            >
              {INTAKE_OPTIONS.map((option) => (
                <FieldLabel
                  key={option.value}
                  htmlFor={`intake-${option.value}`}
                >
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
              <Button type="submit" disabled={pending || !ready}>
                {pending ? "Saving…" : "Change mode"}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
