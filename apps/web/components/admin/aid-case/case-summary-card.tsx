"use client"

import * as React from "react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Field, FieldLabel } from "@workspace/ui/components/field"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

import {
  closeAidCase,
  startAidVerification,
  type AidActionResult,
} from "@/lib/admin/aid-actions"
import {
  AID_URGENCIES,
  URGENCY_META,
  type AidCase,
  type AidUrgency,
} from "@/lib/admin/aid-meta"

import { DashboardCard } from "../dashboard-card"

export function CaseSummaryCard({ aidCase: c }: { aidCase: AidCase }) {
  const [pending, start] = React.useTransition()
  const [urgency, setUrgency] = React.useState<AidUrgency>(c.urgency)

  const rows = [
    {
      label: "Submitted",
      value: new Date(c.submittedOn).toLocaleDateString("en-IN", {
        dateStyle: "medium",
        timeZone: "Asia/Kolkata",
      }),
    },
    { label: "Verification started by", value: c.verifier ?? "Not started" },
    {
      label: "Payment rule",
      value: "Paid directly to hospital",
      success: true,
    },
  ]

  const run = (action: () => Promise<AidActionResult>, done: string) =>
    start(async () => {
      const result = await action()
      if ("error" in result) toast.error(result.error)
      else toast.success(done)
    })
  const target = { id: c.id, reference: c.reference }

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
        </dl>
        {c.status === "new" ? (
          <div className="grid gap-3 border-t pt-4">
            <Field>
              <FieldLabel htmlFor="aid-urgency">Urgency</FieldLabel>
              <NativeSelect
                id="aid-urgency"
                className="w-full"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as AidUrgency)}
              >
                {AID_URGENCIES.map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    {URGENCY_META[value].label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Button
              type="button"
              className="w-fit"
              disabled={pending}
              onClick={() =>
                run(
                  () => startAidVerification({ ...target, urgency }),
                  "Verification started"
                )
              }
            >
              Start verification
            </Button>
          </div>
        ) : null}
        {c.status === "paid" ? (
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            disabled={pending}
            onClick={() => run(() => closeAidCase(target), "Case closed")}
          >
            Close case
          </Button>
        ) : null}
      </div>
    </DashboardCard>
  )
}
