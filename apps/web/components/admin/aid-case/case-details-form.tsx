"use client"

import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import type { AidCase } from "@/lib/admin-aid-case-content"

import { DashboardCard } from "../dashboard-card"

const FIELD = "h-10 border-primary/15 bg-secondary/50"

const toRupees = (n: number) => n.toLocaleString("en-IN")

type FieldDef = {
  name: string
  label: string
  value: string
  mono?: boolean
  inputMode?: "numeric" | "tel"
}

export function CaseDetailsForm({ aidCase }: { aidCase: AidCase }) {
  const fields: FieldDef[] = [
    { name: "patient", label: "Patient Name", value: aidCase.patient },
    { name: "ageGender", label: "Age / Gender", value: aidCase.ageGender },
    {
      name: "attendant",
      label: "Attendant & Relation",
      value: aidCase.attendant,
    },
    {
      name: "phone",
      label: "Primary Phone",
      value: aidCase.primaryPhone,
      mono: true,
      inputMode: "tel",
    },
    { name: "hospital", label: "Hospital", value: aidCase.hospitalFull },
    { name: "doctor", label: "Treating Doctor", value: aidCase.doctor },
    {
      name: "estimate",
      label: "Total Hospital Estimate (₹)",
      value: toRupees(aidCase.hospitalEstimate),
      mono: true,
      inputMode: "numeric",
    },
    {
      name: "requested",
      label: "Aid Requested from dhairyafoundation (₹)",
      value: toRupees(aidCase.amountRequested),
      mono: true,
      inputMode: "numeric",
    },
  ]

  const formId = `case-${aidCase.id}`

  return (
    <DashboardCard
      title="Editable Case Details"
      action={
        <Button type="submit" form={formId} size="sm">
          Save Changes
        </Button>
      }
    >
      <form
        id={formId}
        className="grid gap-x-4 gap-y-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          // TODO(data): persist edits to Supabase with an audit-log entry.
          toast.success("Case details saved", {
            description: `${aidCase.id} updated.`,
          })
        }}
      >
        {fields.map((f) => (
          <div key={f.name} className="grid gap-1.5">
            <Label
              htmlFor={`${formId}-${f.name}`}
              className="text-xs font-semibold"
            >
              {f.label}
            </Label>
            <Input
              id={`${formId}-${f.name}`}
              name={f.name}
              defaultValue={f.value}
              inputMode={f.inputMode}
              className={cn(FIELD, f.mono && "font-mono")}
            />
          </div>
        ))}
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${formId}-notes`} className="text-xs font-semibold">
            Monthly Family Income &amp; Notes
          </Label>
          <Textarea
            id={`${formId}-notes`}
            name="notes"
            rows={2}
            defaultValue={aidCase.incomeNotes}
            className="border-primary/15 bg-secondary/50"
          />
        </div>
      </form>
    </DashboardCard>
  )
}
