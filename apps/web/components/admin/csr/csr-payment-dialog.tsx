"use client"

import * as React from "react"
import { IconBuildingBank } from "@tabler/icons-react"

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
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"

import { type CsrPayment, isUtr, parseRupees } from "@/lib/csr-requests"

/** Today in India as yyyy-mm-dd. */
const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })

type Errors = Partial<Record<keyof CsrPayment, string>>

/** Records the company's bank transfer: amount, date and UTR. */
export function CsrPaymentDialog({
  proposedInr,
  onSave,
}: {
  proposedInr: number
  onSave: (payment: CsrPayment) => void
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [errors, setErrors] = React.useState<Errors>({})

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const amountInr = parseRupees(String(data.get("amount") ?? ""))
    const receivedOn = String(data.get("received_on") ?? "")
    const bankReference = String(data.get("bank_reference") ?? "")
      .toUpperCase()
      .replace(/\s/g, "")

    const next: Errors = {}
    if (!amountInr) next.amountInr = "Enter the amount in whole rupees."
    if (!receivedOn) next.receivedOn = "Choose the date."
    else if (receivedOn > today())
      next.receivedOn = "The date cannot be in the future."
    if (!isUtr(bankReference))
      next.bankReference = "Enter the 12 to 22 letters or digits of the UTR."
    setErrors(next)
    if (!amountInr || Object.keys(next).length > 0) return

    onSave({ amountInr, receivedOn, bankReference })
    setOpen(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setErrors({})
        setOpen(value)
      }}
    >
      <DialogTrigger asChild>
        <Button className="justify-start">
          <IconBuildingBank aria-hidden /> Record donation
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form noValidate onSubmit={handleSubmit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>Record the donation</DialogTitle>
            <DialogDescription>
              Do this only after the money shows in the foundation&apos;s bank
              statement.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <Field data-invalid={!!errors.amountInr}>
              <FieldLabel htmlFor={`${id}-amount`}>
                Amount received (₹)
              </FieldLabel>
              <Input
                id={`${id}-amount`}
                name="amount"
                inputMode="numeric"
                className="font-mono"
                defaultValue={proposedInr}
                aria-invalid={!!errors.amountInr}
              />
              <FieldError>{errors.amountInr}</FieldError>
            </Field>
            <Field data-invalid={!!errors.receivedOn}>
              <FieldLabel htmlFor={`${id}-date`}>Received on</FieldLabel>
              <Input
                id={`${id}-date`}
                name="received_on"
                type="date"
                max={today()}
                defaultValue={today()}
                aria-invalid={!!errors.receivedOn}
              />
              <FieldError>{errors.receivedOn}</FieldError>
            </Field>
            <Field data-invalid={!!errors.bankReference}>
              <FieldLabel htmlFor={`${id}-utr`}>
                Bank reference (UTR)
              </FieldLabel>
              <Input
                id={`${id}-utr`}
                name="bank_reference"
                autoComplete="off"
                className="font-mono uppercase"
                aria-invalid={!!errors.bankReference}
              />
              <FieldDescription>From the bank statement.</FieldDescription>
              <FieldError>{errors.bankReference}</FieldError>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
