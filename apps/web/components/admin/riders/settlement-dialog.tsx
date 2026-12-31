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
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Textarea } from "@workspace/ui/components/textarea"

import { formatPaise } from "@/lib/admin/rider-meta"
import { recordSettlement } from "@/lib/admin/riders-actions"
import { rupeesToPaise } from "@/lib/money"

/** Records dues a driver paid in cash: enter the amount, check it, save. */
export function SettlementDialog({
  riderId,
  riderName,
  duePaise,
}: {
  riderId: string
  riderName: string
  duePaise: number
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [amount, setAmount] = React.useState("")
  const [notes, setNotes] = React.useState("")
  /** The amount being confirmed, or null while typing. */
  const [checking, setChecking] = React.useState<number | null>(null)
  const [errors, setErrors] = React.useState<{
    amount?: string
    notes?: string
    form?: string
  }>({})
  const [pending, startTransition] = React.useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const paise = rupeesToPaise(amount)
    const next = {
      amount: paise === null ? "Enter the amount in rupees." : undefined,
      notes:
        notes.trim().length < 3
          ? "Write how it was paid (at least 3 characters)."
          : undefined,
    }
    setErrors(next)
    if (paise === null || next.notes) return
    if (checking === null) {
      setChecking(paise)
      return
    }
    startTransition(async () => {
      const result = await recordSettlement({
        rider_id: riderId,
        amount_paise: checking,
        notes: notes.trim(),
      })
      if ("error" in result) {
        setErrors({ form: result.error })
        setChecking(null)
        return
      }
      toast.success(`${formatPaise(checking)} recorded`)
      setOpen(false)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        if (next) {
          setAmount("")
          setNotes("")
        }
        setChecking(null)
        setErrors({})
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" disabled={duePaise <= 0}>
          Record cash settlement
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form noValidate onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>
              {checking === null
                ? "Record cash settlement"
                : `Record ${formatPaise(checking)}?`}
            </DialogTitle>
            <DialogDescription>
              {checking === null
                ? `${riderName} owes ${formatPaise(duePaise)}. Record only money you have received.`
                : checking >= duePaise
                  ? `This clears all dues, so ${riderName} is no longer blocked for dues. It cannot be undone here.`
                  : `${formatPaise(duePaise - checking)} will still be due. A block for dues ends only when dues reach zero. It cannot be undone here.`}
            </DialogDescription>
          </DialogHeader>
          {checking === null ? (
            <>
              <Field data-invalid={errors.amount ? true : undefined}>
                <FieldLabel htmlFor={`${id}-amount`}>
                  Amount received (₹)
                </FieldLabel>
                <Input
                  id={`${id}-amount`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  aria-invalid={errors.amount ? true : undefined}
                  onChange={(e) => setAmount(e.target.value)}
                />
                {errors.amount ? (
                  <FieldError>{errors.amount}</FieldError>
                ) : null}
              </Field>
              <Field data-invalid={errors.notes ? true : undefined}>
                <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
                <Textarea
                  id={`${id}-notes`}
                  value={notes}
                  maxLength={500}
                  placeholder="Cash paid at the office, receipt book no. 12"
                  aria-invalid={errors.notes ? true : undefined}
                  onChange={(e) => setNotes(e.target.value)}
                />
                {errors.notes ? <FieldError>{errors.notes}</FieldError> : null}
              </Field>
            </>
          ) : (
            <p className="rounded-lg bg-secondary/60 p-3 text-sm break-words">
              {notes}
            </p>
          )}
          {errors.form ? <FieldError>{errors.form}</FieldError> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() =>
                checking === null ? setOpen(false) : setChecking(null)
              }
            >
              Back
            </Button>
            <Button type="submit" disabled={pending}>
              {pending
                ? "Saving…"
                : checking === null
                  ? "Continue"
                  : "Yes, record it"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
