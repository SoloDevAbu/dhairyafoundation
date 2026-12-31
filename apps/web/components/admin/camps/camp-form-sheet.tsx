"use client"

import * as React from "react"

import {
  CAMP_KINDS,
  campFormSchema,
  type CampData,
  type CampKind,
} from "@workspace/shared/schemas"
import { Button } from "@workspace/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import { Switch } from "@workspace/ui/components/switch"
import { Textarea } from "@workspace/ui/components/textarea"

import { campDateLabel } from "@/lib/camps"

type FormValues = {
  kind: CampKind
  name: string
  date: string
  startTime: string
  endTime: string
  venue: string
  city: string
  partner: string
  slotsTotal: string
  description: string
  featured: boolean
  published: boolean
}

type Errors = Partial<Record<keyof FormValues, string>>

const KIND_LABEL: Record<CampKind, string> = {
  camp: "Blood Donation Camp",
  event: "Event / Drive",
}

const EMPTY: FormValues = {
  kind: "camp",
  name: "",
  date: "",
  startTime: "10:00",
  endTime: "16:00",
  venue: "",
  city: "Yavatmal",
  partner: "",
  slotsTotal: "100",
  description: "",
  featured: false,
  published: true,
}

const toValues = (c: CampData): FormValues => ({
  ...c,
  description: c.description ?? "",
  slotsTotal: String(c.slotsTotal),
})

export function CampFormSheet({
  open,
  onOpenChange,
  initial,
  onSave,
  pending,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The camp being edited; omit to create a new one. */
  initial?: CampData
  onSave: (data: CampData) => void
  /** The camp is being saved. */
  pending: boolean
}) {
  const [values, setValues] = React.useState<FormValues>(
    initial ? toValues(initial) : EMPTY
  )
  const [errors, setErrors] = React.useState<Errors>({})

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }))

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const result = campFormSchema.safeParse(values)
    if (!result.success) {
      const next: Errors = {}
      for (const issue of result.error.issues) {
        const key = String(issue.path[0]) as keyof FormValues
        next[key] ??= issue.message
      }
      setErrors(next)
      return
    }
    setErrors({})
    onSave(result.data)
  }

  const invalid = (name: keyof FormValues) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `camp-${name}-error` }
      : {}

  const err = (name: keyof FormValues) => (
    <FieldError id={`camp-${name}-error`}>{errors[name]}</FieldError>
  )

  const preview =
    values.date && values.startTime && values.endTime
      ? campDateLabel(values)
      : null

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle className="text-lg font-semibold">
            {initial ? "Edit Camp / Event" : "Add Camp / Event"}
          </SheetTitle>
          <SheetDescription>
            Published camps appear under Upcoming Camps on the website.
          </SheetDescription>
        </SheetHeader>

        <form
          noValidate
          onSubmit={submit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="camp-kind">Type</FieldLabel>
                <Select
                  value={values.kind}
                  onValueChange={(v) => set("kind", v as CampKind)}
                >
                  <SelectTrigger id="camp-kind" className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CAMP_KINDS.map((k) => (
                      <SelectItem key={k} value={k}>
                        {KIND_LABEL[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="camp-name">Name</FieldLabel>
                <Input
                  id="camp-name"
                  className="h-10"
                  placeholder="e.g. VNMC Campus Youth Drive"
                  value={values.name}
                  onChange={(e) => set("name", e.target.value)}
                  {...invalid("name")}
                />
                {err("name")}
              </Field>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="camp-date">Date</FieldLabel>
                  <Input
                    id="camp-date"
                    type="date"
                    className="h-10"
                    value={values.date}
                    onChange={(e) => set("date", e.target.value)}
                    {...invalid("date")}
                  />
                  {err("date")}
                </Field>
                <Field>
                  <FieldLabel htmlFor="camp-start">Starts</FieldLabel>
                  <Input
                    id="camp-start"
                    type="time"
                    className="h-10"
                    value={values.startTime}
                    onChange={(e) => set("startTime", e.target.value)}
                    {...invalid("startTime")}
                  />
                  {err("startTime")}
                </Field>
                <Field>
                  <FieldLabel htmlFor="camp-end">Ends</FieldLabel>
                  <Input
                    id="camp-end"
                    type="time"
                    className="h-10"
                    value={values.endTime}
                    onChange={(e) => set("endTime", e.target.value)}
                    {...invalid("endTime")}
                  />
                  {err("endTime")}
                </Field>
              </div>
              {preview ? (
                <FieldDescription className="-mt-2">
                  Shown on the website as:{" "}
                  <span className="font-medium text-foreground">{preview}</span>
                </FieldDescription>
              ) : null}

              <Field>
                <FieldLabel htmlFor="camp-venue">Venue / Address</FieldLabel>
                <Input
                  id="camp-venue"
                  className="h-10"
                  placeholder="e.g. Civil Lines Hall"
                  value={values.venue}
                  onChange={(e) => set("venue", e.target.value)}
                  {...invalid("venue")}
                />
                {err("venue")}
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="camp-city">City</FieldLabel>
                  <Input
                    id="camp-city"
                    className="h-10"
                    value={values.city}
                    onChange={(e) => set("city", e.target.value)}
                    {...invalid("city")}
                  />
                  {err("city")}
                </Field>
                <Field>
                  <FieldLabel htmlFor="camp-slots">Donor Slots</FieldLabel>
                  <Input
                    id="camp-slots"
                    inputMode="numeric"
                    className="h-10"
                    value={values.slotsTotal}
                    onChange={(e) => set("slotsTotal", e.target.value)}
                    {...invalid("slotsTotal")}
                  />
                  {err("slotsTotal")}
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="camp-partner">
                  Partner Blood Bank / Hospital
                </FieldLabel>
                <Input
                  id="camp-partner"
                  className="h-10"
                  placeholder="e.g. Sankalp Blood Bank"
                  value={values.partner}
                  onChange={(e) => set("partner", e.target.value)}
                  {...invalid("partner")}
                />
                {err("partner")}
              </Field>

              <Field>
                <FieldLabel htmlFor="camp-description">
                  Description (optional)
                </FieldLabel>
                <Textarea
                  id="camp-description"
                  rows={3}
                  placeholder="What donors should know: screening, refreshments, parking…"
                  value={values.description}
                  onChange={(e) => set("description", e.target.value)}
                  {...invalid("description")}
                />
                {err("description")}
              </Field>

              <Field orientation="horizontal">
                <Switch
                  id="camp-published"
                  checked={values.published}
                  // A hidden camp can't be the featured one.
                  onCheckedChange={(c) =>
                    setValues((v) => ({
                      ...v,
                      published: c,
                      featured: v.featured && c,
                    }))
                  }
                />
                <FieldLabel htmlFor="camp-published" className="font-normal">
                  Show on website
                </FieldLabel>
              </Field>
              <Field orientation="horizontal">
                <Switch
                  id="camp-featured"
                  checked={values.featured}
                  onCheckedChange={(c) =>
                    setValues((v) => ({
                      ...v,
                      featured: c,
                      published: v.published || c,
                    }))
                  }
                />
                <FieldLabel htmlFor="camp-featured" className="font-normal">
                  Feature at the top of the Camps page (replaces the current
                  featured drive)
                </FieldLabel>
              </Field>
            </FieldGroup>
          </div>

          <SheetFooter className="flex-row justify-end border-t">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : initial ? "Save Changes" : "Add Camp"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
