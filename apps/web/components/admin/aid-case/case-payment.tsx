"use client"

import * as React from "react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"

import { recordAidPayment } from "@/lib/admin/aid-actions"
import type { AidCase } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"
import { formatDate, formatValue } from "../format"

const todayIst = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })

export function CasePayment({ aidCase: c }: { aidCase: AidCase }) {
  const [pending, start] = React.useTransition()
  const [error, setError] = React.useState<string | null>(null)
  const canPay = c.status === "approved" || c.status === "partially_approved"

  const rows: [string, string][] = [
    ["Hospital estimate", formatValue(c.hospitalEstimate, "inr")],
    ["Aid requested", formatValue(c.amountRequested, "inr")],
    [
      "Sanctioned",
      c.approvedAmount ? formatValue(c.approvedAmount, "inr") : "Not yet",
    ],
    ["Payee", c.hospitalFull],
  ]
  if (c.paidAmount) {
    rows.push(
      ["Paid", formatValue(c.paidAmount, "inr")],
      ["Bank / UTR reference", c.paymentReference ?? ""],
      ["Paid on", c.paidOn ? formatDate(c.paidOn) : ""]
    )
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setError(null)
    start(async () => {
      const result = await recordAidPayment({
        id: c.id,
        reference: c.reference,
        amount: Number(data.get("amount")),
        bankReference: String(data.get("bankReference") ?? ""),
        paidOn: String(data.get("paidOn") ?? ""),
      })
      if ("error" in result) setError(result.error)
      else toast.success("Payment to hospital recorded")
    })
  }

  return (
    <DashboardCard
      title="Payment"
      description="Aid is always paid directly to the hospital, never to the family."
    >
      <div className="grid gap-5">
        <dl className="grid gap-3 text-sm">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="flex items-center justify-between gap-4 border-b pb-3 last:border-0 last:pb-0"
            >
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        {canPay ? (
          <form
            onSubmit={submit}
            className="grid max-w-md gap-4 border-t pt-5"
            noValidate
          >
            <Field>
              <FieldLabel htmlFor="pay-amount">
                Amount paid to hospital (₹)
              </FieldLabel>
              <Input
                id="pay-amount"
                name="amount"
                type="number"
                inputMode="numeric"
                min={1}
                max={c.approvedAmount ?? undefined}
                defaultValue={c.approvedAmount ?? ""}
                className="font-mono"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="pay-ref">Bank / UTR reference</FieldLabel>
              <Input
                id="pay-ref"
                name="bankReference"
                maxLength={80}
                className="font-mono"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="pay-date">Payment date</FieldLabel>
              <Input
                id="pay-date"
                name="paidOn"
                type="date"
                max={todayIst()}
                defaultValue={todayIst()}
              />
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
            <Button type="submit" className="w-fit" disabled={pending}>
              Record payment
            </Button>
          </form>
        ) : null}
      </div>
    </DashboardCard>
  )
}
