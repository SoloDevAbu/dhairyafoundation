"use client"

import * as React from "react"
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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Textarea } from "@workspace/ui/components/textarea"

/** Shortest reason the backend accepts when one is required. */
const MIN_REASON = 3

type Result = { ok: true } | { error: string }

/**
 * A button that opens a confirm dialog with a reason box, then runs a server
 * action. Shows the backend's error inside the dialog and a toast on success.
 */
export function ReasonDialog({
  trigger,
  title,
  description,
  confirmLabel,
  destructive = false,
  reason = "required",
  reasonHint,
  successMessage,
  onConfirm,
}: {
  /** The button that opens the dialog (rendered as-is). */
  trigger: React.ReactElement<{ onClick?: React.MouseEventHandler }>
  title: string
  description: React.ReactNode
  confirmLabel: string
  destructive?: boolean
  reason?: "required" | "optional" | "none"
  /** Who sees the reason, e.g. "The rider sees this in the app." */
  reasonHint?: string
  successMessage: string
  onConfirm: (reason: string) => Promise<Result>
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [text, setText] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  const blocked = reason === "required" && text.trim().length < MIN_REASON

  function confirm() {
    setError(null)
    startTransition(async () => {
      const result = await onConfirm(text.trim())
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success(successMessage)
      setOpen(false)
      setText("")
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
      {React.cloneElement(trigger, { onClick: () => setOpen(true) })}
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>

        {reason !== "none" ? (
          <Field>
            <FieldLabel htmlFor={id}>
              Reason{reason === "optional" ? " (optional)" : ""}
            </FieldLabel>
            <Textarea
              id={id}
              value={text}
              maxLength={500}
              onChange={(event) => setText(event.target.value)}
              aria-invalid={error ? true : undefined}
            />
            {reasonHint ? (
              <FieldDescription>{reasonHint}</FieldDescription>
            ) : null}
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
        ) : error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={pending || blocked}
            onClick={confirm}
          >
            {pending ? "Saving…" : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
