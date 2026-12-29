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

import { saveFacility } from "@/lib/admin/coverage-actions"
import { type FacilityRow, toCode } from "@/lib/admin/coverage-meta"
import { createIdempotencyKey } from "@/lib/api/idempotency"

/** Adds a facility to the catalogue, or renames an existing one. */
export function FacilityFormDialog({
  facility,
  trigger,
}: {
  facility?: FacilityRow
  trigger: React.ReactNode
}) {
  const id = React.useId()
  const [open, setOpen] = React.useState(false)
  const [label, setLabel] = React.useState(facility?.label ?? "")
  const [error, setError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const name = label.trim()
    const code = toCode(name, "_")
    if (name.length < 2 || code.length < 2) {
      setError("Enter the facility name in English letters.")
      return
    }
    startTransition(async () => {
      const result = await saveFacility({
        ...(facility ? { facility_id: facility.id } : { code }),
        label: name,
        idempotency_key: createIdempotencyKey(),
      })
      if ("error" in result) {
        setError(result.error)
        return
      }
      toast.success(facility ? `${name} updated` : `${name} added`)
      if (!facility) setLabel("")
      setOpen(false)
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setOpen(next)
        setError(null)
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle>
              {facility ? `Rename ${facility.label}` : "Add facility"}
            </DialogTitle>
            <DialogDescription>
              Drivers can declare it. Users see it only after you verify it on
              that ambulance.
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={error ? true : undefined}>
            <FieldLabel htmlFor={id}>Name</FieldLabel>
            <Input
              id={id}
              value={label}
              maxLength={100}
              aria-invalid={error ? true : undefined}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Neonatal incubator"
            />
            {error ? <FieldError>{error}</FieldError> : null}
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : facility ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
