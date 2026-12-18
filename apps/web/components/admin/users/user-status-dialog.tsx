"use client"

import * as React from "react"
import type { AccountStatus } from "@workspace/shared"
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

import { updateAccountStatus } from "@/lib/admin/users-actions"

const COPY: Record<
  AccountStatus,
  { button: string; title: string; description: string; done: string }
> = {
  suspended: {
    button: "Suspend",
    title: "Suspend this account?",
    description:
      "They are signed out on their next request and cannot book or sign in until reactivated.",
    done: "suspended",
  },
  deactivated: {
    button: "Deactivate",
    title: "Deactivate this account?",
    description:
      "Use this when the user asked to close their account. You can reactivate it later.",
    done: "deactivated",
  },
  active: {
    button: "Reactivate",
    title: "Reactivate this account?",
    description: "They can sign in and use the services again.",
    done: "reactivated",
  },
}

/** One status change (suspend / deactivate / reactivate) with its reason. */
export function UserStatusDialog({
  userId,
  name,
  target,
  disabled,
}: {
  userId: string
  name: string
  target: AccountStatus
  disabled?: boolean
}) {
  const [open, setOpen] = React.useState(false)
  const [reason, setReason] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()
  const copy = COPY[target]
  const needsReason = target !== "active"

  function confirm() {
    setError(null)
    startTransition(async () => {
      const result = await updateAccountStatus({
        target_user_id: userId,
        status: target,
        reason: reason.trim() || undefined,
      })
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success(`${name || "Account"} ${copy.done}`)
      setOpen(false)
      setReason("")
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
      <Button
        type="button"
        size="sm"
        disabled={disabled}
        variant={target === "active" ? "secondary" : "outline"}
        className={
          target === "active"
            ? "bg-success/10 font-semibold text-success hover:bg-success/20"
            : "font-semibold text-primary"
        }
        onClick={() => setOpen(true)}
      >
        {copy.button}
      </Button>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="font-semibold text-foreground">
              {name || "This user"}
            </span>
            : {copy.description}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <Field>
          <FieldLabel htmlFor={`reason-${userId}`}>
            Reason{needsReason ? "" : " (optional)"}
          </FieldLabel>
          <Textarea
            id={`reason-${userId}`}
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={error ? true : undefined}
          />
          <FieldDescription>
            Saved in the audit log{needsReason ? " and shown to the user" : ""}.
          </FieldDescription>
          {error ? <FieldError>{error}</FieldError> : null}
        </Field>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant={target === "active" ? "default" : "destructive"}
            disabled={pending || (needsReason && reason.trim().length < 3)}
            onClick={confirm}
          >
            {pending ? "Saving…" : copy.button}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
