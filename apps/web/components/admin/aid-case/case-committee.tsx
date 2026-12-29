"use client"

import * as React from "react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { Textarea } from "@workspace/ui/components/textarea"

import { recordAidDecision, sendAidToCommittee } from "@/lib/admin/aid-actions"
import { AID_STATUS_META, type AidCase } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"
import { formatValue } from "../format"

type Decision = "approved" | "partially_approved" | "rejected"

export function CaseCommittee({
  aidCase: c,
  readyForCommittee,
}: {
  aidCase: AidCase
  /** Every check ticked and every current document verified. */
  readyForCommittee: boolean
}) {
  const [pending, start] = React.useTransition()
  const [decision, setDecision] = React.useState<Decision>("approved")
  const [error, setError] = React.useState<string | null>(null)

  const decided =
    ["approved", "partially_approved", "rejected", "paid"].includes(c.status) ||
    (c.status === "closed" && c.decidedAt !== null)

  if (decided) {
    return (
      <DashboardCard title="Committee Decision">
        <dl className="grid gap-3 text-sm">
          <Row
            label="Decision"
            value={
              c.approvedAmount
                ? c.approvedAmount === c.amountRequested
                  ? "Approved"
                  : "Partially approved"
                : "Rejected"
            }
          />
          {c.approvedAmount ? (
            <Row
              label="Sanctioned amount"
              value={formatValue(c.approvedAmount, "inr")}
            />
          ) : null}
          {c.decisionNotes ? (
            <Row label="Notes" value={c.decisionNotes} />
          ) : null}
          {c.decidedAt ? (
            <Row
              label="Decided on"
              value={new Date(c.decidedAt).toLocaleDateString("en-IN", {
                dateStyle: "medium",
                timeZone: "Asia/Kolkata",
              })}
            />
          ) : null}
        </dl>
      </DashboardCard>
    )
  }

  if (c.status !== "committee_review") {
    return (
      <DashboardCard
        title="Committee Decision"
        description={
          c.status === "closed"
            ? "This case was closed before a decision."
            : readyForCommittee
              ? "Verification is complete. Send the case to the committee."
              : "Verify every document and complete the checklist first."
        }
      >
        {c.status === "closed" ? null : (
          <Button
            type="button"
            className="w-fit"
            disabled={pending || !readyForCommittee}
            onClick={() =>
              start(async () => {
                const result = await sendAidToCommittee({
                  id: c.id,
                  reference: c.reference,
                })
                if ("error" in result) toast.error(result.error)
                else toast.success("Sent to committee review")
              })
            }
          >
            Route to Committee
          </Button>
        )}
      </DashboardCard>
    )
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const amount = decision === "rejected" ? null : Number(data.get("amount"))
    const notes = String(data.get("notes") ?? "")
    if (decision === "rejected" && notes.trim().length < 3) {
      setError("Give the reason for rejecting.")
      return
    }
    if (
      decision !== "rejected" &&
      (!amount || !Number.isInteger(amount) || amount <= 0)
    ) {
      setError("Enter the sanctioned amount in whole rupees.")
      return
    }
    setError(null)
    start(async () => {
      const result = await recordAidDecision({
        id: c.id,
        reference: c.reference,
        decision,
        amount,
        notes,
      })
      if ("error" in result) setError(result.error)
      else
        toast.success(`Decision recorded: ${AID_STATUS_META[decision].label}`)
    })
  }

  return (
    <DashboardCard
      title="Committee Decision"
      description={`Requested ${formatValue(c.amountRequested, "inr")} of a ${formatValue(c.hospitalEstimate, "inr")} estimate.`}
    >
      <form onSubmit={submit} className="grid max-w-md gap-4" noValidate>
        <Field>
          <FieldLabel htmlFor="aid-decision">Decision</FieldLabel>
          <NativeSelect
            id="aid-decision"
            value={decision}
            onChange={(e) => setDecision(e.target.value as Decision)}
            className="w-full"
          >
            <NativeSelectOption value="approved">
              Approve full amount
            </NativeSelectOption>
            <NativeSelectOption value="partially_approved">
              Approve part of the amount
            </NativeSelectOption>
            <NativeSelectOption value="rejected">Reject</NativeSelectOption>
          </NativeSelect>
        </Field>
        {decision !== "rejected" ? (
          <Field>
            <FieldLabel htmlFor="aid-amount">Sanctioned amount (₹)</FieldLabel>
            <Input
              key={decision}
              id="aid-amount"
              name="amount"
              type="number"
              inputMode="numeric"
              min={1}
              max={c.amountRequested}
              defaultValue={decision === "approved" ? c.amountRequested : ""}
              readOnly={decision === "approved"}
              className="font-mono"
            />
            <FieldDescription>
              {decision === "approved"
                ? "The full amount requested."
                : `Less than ${formatValue(c.amountRequested, "inr")}.`}
            </FieldDescription>
          </Field>
        ) : null}
        <Field>
          <FieldLabel htmlFor="aid-notes">
            {decision === "rejected" ? "Reason" : "Committee notes (optional)"}
          </FieldLabel>
          <Textarea id="aid-notes" name="notes" rows={3} maxLength={1000} />
        </Field>
        {error ? <FieldError>{error}</FieldError> : null}
        <Button type="submit" className="w-fit" disabled={pending}>
          Record decision
        </Button>
      </form>
    </DashboardCard>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b pb-3 last:border-0 last:pb-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  )
}
