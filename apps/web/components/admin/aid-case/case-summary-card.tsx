"use client"

import * as React from "react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Textarea } from "@workspace/ui/components/textarea"

import { updateAidStatus } from "@/lib/admin/aid-actions"
import { isFinal, type AidCase } from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"

export function CaseSummaryCard({ aidCase: c }: { aidCase: AidCase }) {
  const [pending, start] = React.useTransition()
  const [error, setError] = React.useState<string | null>(null)

  const rows = [
    { label: "Source", value: c.source },
    {
      label: "Submitted",
      value: new Date(c.submittedOn).toLocaleDateString("en-IN", {
        dateStyle: "medium",
        timeZone: "Asia/Kolkata",
      }),
    },
    { label: "Assigned verifier", value: c.verifier ?? "Unassigned" },
    {
      label: "Payment rule",
      value: "Paid directly to hospital",
      success: true,
    },
  ]

  function close(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const notes = String(new FormData(event.currentTarget).get("notes") ?? "")
    if (notes.trim().length < 3) {
      setError("Write why the case is being closed.")
      return
    }
    setError(null)
    start(async () => {
      const result = await updateAidStatus({
        id: c.id,
        reference: c.reference,
        status: "closed",
        notes,
      })
      if ("error" in result) setError(result.error)
      else toast.success("Case closed")
    })
  }

  return (
    <DashboardCard title="Assignment & Quick Summary">
      <div className="grid gap-5">
        <dl className="grid gap-3 text-sm">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-4"
            >
              <dt className="text-muted-foreground">{r.label}</dt>
              <dd
                className={r.success ? "text-right text-success" : "text-right"}
              >
                {r.value}
              </dd>
            </div>
          ))}
          {c.adminNotes ? (
            <div className="grid gap-1 border-t pt-3">
              <dt className="text-muted-foreground">Admin notes</dt>
              <dd>{c.adminNotes}</dd>
            </div>
          ) : null}
        </dl>
        {isFinal(c.status) ? null : (
          <form
            onSubmit={close}
            className="grid gap-3 border-t pt-4"
            noValidate
          >
            <Field>
              <FieldLabel htmlFor="close-notes">Close this case</FieldLabel>
              <Textarea
                id="close-notes"
                name="notes"
                rows={2}
                maxLength={1000}
                placeholder="e.g. Patient discharged; hospital confirmed no dues"
              />
            </Field>
            {error ? <FieldError>{error}</FieldError> : null}
            <Button
              type="submit"
              variant="outline"
              className="w-fit"
              disabled={pending}
            >
              Close case
            </Button>
          </form>
        )}
      </div>
    </DashboardCard>
  )
}
