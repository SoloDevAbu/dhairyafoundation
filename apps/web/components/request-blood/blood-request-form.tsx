"use client"

import * as React from "react"
import {
  IconAlertTriangle,
  IconInfoCircle,
  IconPhone,
} from "@tabler/icons-react"

import {
  BLOOD_GROUPS,
  URGENCY_LABELS,
  URGENCY_LEVELS,
} from "@workspace/shared/constants"
import {
  bloodRequestSchema,
  type BloodRequest,
} from "@workspace/shared/schemas"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { cn } from "@workspace/ui/lib/utils"

import { SITE } from "@/lib/site-content"

type FieldName = keyof BloodRequest | "prescription"
type Errors = Partial<Record<FieldName, string>>

const MAX_FILE_BYTES = 5 * 1024 * 1024
const inputClass = "h-11 bg-secondary px-3.5 md:text-base"
const helplineHref = `tel:${SITE.helpline.replaceAll("-", "")}`

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function BloodRequestForm() {
  const [errors, setErrors] = React.useState<Errors>({})
  const [submitted, setSubmitted] = React.useState<BloodRequest | null>(null)
  const resultRef = React.useRef<HTMLDivElement>(null)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const result = bloodRequestSchema.safeParse({
      ...Object.fromEntries(data),
      consent: data.get("consent") === "on",
    })

    const next: Errors = {}
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = issue.path[0] as FieldName
        next[key] ??= issue.message
      }
    }
    const file = data.get("prescription")
    if (file instanceof File && file.size > MAX_FILE_BYTES) {
      next.prescription = "File is larger than 5 MB."
    }

    setErrors(next)
    if (!result.success || Object.keys(next).length > 0) {
      setSubmitted(null)
      const first = Object.keys(next)[0]
      form.querySelector<HTMLElement>(`[name="${first}"], #${first}`)?.focus()
      return
    }

    setSubmitted(result.data)
    requestAnimationFrame(() => resultRef.current?.focus())
  }

  const invalid = (name: FieldName) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby="request-form-title"
        >
          <h2 id="request-form-title" className="sr-only">
            Patient and hospital details
          </h2>
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor="patientName">
                Patient Name
                <Required />
              </FieldLabel>
              <Input
                id="patientName"
                name="patientName"
                placeholder="e.g. Suresh Verma"
                className={inputClass}
                {...invalid("patientName")}
              />
              <FieldError id="patientName-error">
                {errors.patientName}
              </FieldError>
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="bloodGroup">
                  Blood Group Needed
                  <Required />
                </FieldLabel>
                <NativeSelect
                  id="bloodGroup"
                  name="bloodGroup"
                  defaultValue=""
                  className="w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"
                  {...invalid("bloodGroup")}
                >
                  <NativeSelectOption value="" disabled>
                    Select
                  </NativeSelectOption>
                  {BLOOD_GROUPS.map((group) => (
                    <NativeSelectOption key={group} value={group}>
                      {group.replace("-", "−")}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <FieldError id="bloodGroup-error">
                  {errors.bloodGroup}
                </FieldError>
              </Field>

              <Field>
                <FieldLabel htmlFor="units">
                  Units Needed
                  <Required />
                </FieldLabel>
                <Input
                  id="units"
                  name="units"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={10}
                  defaultValue={1}
                  className={inputClass}
                  {...invalid("units")}
                />
                <FieldError id="units-error">{errors.units}</FieldError>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="hospital">
                Hospital Name
                <Required />
              </FieldLabel>
              <Input
                id="hospital"
                name="hospital"
                placeholder="e.g. VNMC Government Medical College & Hospital"
                className={inputClass}
                {...invalid("hospital")}
              />
              <FieldError id="hospital-error">{errors.hospital}</FieldError>
            </Field>

            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <Field>
                <FieldLabel htmlFor="city">
                  City
                  <Required />
                  <span className="font-normal text-muted-foreground">
                    (for donor matching)
                  </span>
                </FieldLabel>
                <Input
                  id="city"
                  name="city"
                  autoComplete="address-level2"
                  placeholder="e.g. Yavatmal"
                  className={inputClass}
                  {...invalid("city")}
                />
                <FieldError id="city-error">{errors.city}</FieldError>
              </Field>

              <Field>
                <FieldLabel htmlFor="area">
                  Area / Locality
                  <Required />
                </FieldLabel>
                <Input
                  id="area"
                  name="area"
                  placeholder="e.g. Civil Lines"
                  className={inputClass}
                  {...invalid("area")}
                />
                <FieldError id="area-error">{errors.area}</FieldError>
              </Field>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <Field>
                <FieldLabel htmlFor="contactPerson">
                  Contact Person
                  <Required />
                </FieldLabel>
                <Input
                  id="contactPerson"
                  name="contactPerson"
                  autoComplete="name"
                  placeholder="e.g. Ananya Verma"
                  className={inputClass}
                  {...invalid("contactPerson")}
                />
                <FieldError id="contactPerson-error">
                  {errors.contactPerson}
                </FieldError>
              </Field>

              <Field>
                <FieldLabel htmlFor="phone">
                  Phone Number (+91)
                  <Required />
                </FieldLabel>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  placeholder="99001 44556"
                  className={cn(inputClass, "font-mono")}
                  {...invalid("phone")}
                />
                <FieldError id="phone-error">{errors.phone}</FieldError>
              </Field>
            </div>

            <Field>
              <FieldLabel id="urgency-label">
                Urgency Level
                <Required />
              </FieldLabel>
              <RadioGroup
                name="urgency"
                defaultValue="critical"
                aria-labelledby="urgency-label"
                className="grid gap-3 sm:grid-cols-3"
                {...invalid("urgency")}
              >
                {URGENCY_LEVELS.map((level) => (
                  <label
                    key={level}
                    htmlFor={`urgency-${level}`}
                    className="flex h-11 cursor-pointer items-center justify-center gap-2.5 rounded-lg border bg-card text-sm font-medium transition-colors hover:bg-secondary has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-container has-[[data-state=checked]]:text-primary"
                  >
                    <RadioGroupItem id={`urgency-${level}`} value={level} />
                    {URGENCY_LABELS[level]}
                  </label>
                ))}
              </RadioGroup>
              <FieldError id="urgency-error">{errors.urgency}</FieldError>
            </Field>

            <Field>
              <FieldLabel htmlFor="prescription">
                Upload Doctor&apos;s Prescription / Requisition Slip
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </FieldLabel>
              <Input
                id="prescription"
                name="prescription"
                type="file"
                accept="image/*,.pdf"
                className="h-11 cursor-pointer bg-secondary py-2 file:mr-3 file:h-7 file:rounded-md file:border file:bg-background file:px-2.5"
                {...invalid("prescription")}
              />
              <FieldDescription>JPG, PNG or PDF, up to 5 MB.</FieldDescription>
              <FieldError id="prescription-error">
                {errors.prescription}
              </FieldError>
            </Field>

            <Alert className="border-primary/20 bg-secondary px-4 py-3">
              <IconInfoCircle className="text-primary" aria-hidden />
              <AlertDescription>
                We will contact registered donors near you. Donor details are
                shared only with consent.
              </AlertDescription>
            </Alert>

            <Field orientation="horizontal" className="items-start">
              <Checkbox
                id="consent"
                name="consent"
                className="mt-0.5 size-5"
                {...invalid("consent")}
              />
              <div className="grid gap-1.5">
                <FieldLabel
                  htmlFor="consent"
                  className="leading-snug font-normal"
                >
                  I confirm this is a genuine medical blood requirement and
                  consent to Dhairya Foundation coordinating with hospitals and
                  donors on my behalf.
                </FieldLabel>
                <FieldError id="consent-error">{errors.consent}</FieldError>
              </div>
            </Field>

            <Button type="submit" size="lg" className="h-12 w-full text-base">
              Submit Emergency Blood Request
            </Button>
          </FieldGroup>
        </form>

        <div ref={resultRef} tabIndex={-1} className="outline-none">
          {submitted ? (
            <Alert variant="destructive" className="mt-6 px-4 py-4">
              <IconAlertTriangle aria-hidden />
              <AlertTitle className="font-semibold">
                Online requests are not connected yet. Please call now.
              </AlertTitle>
              <AlertDescription className="text-foreground">
                <p>
                  Call the 24/7 desk and read out these details:{" "}
                  <strong>
                    {submitted.units} unit(s) of {submitted.bloodGroup} for{" "}
                    {submitted.patientName} at {submitted.hospital},{" "}
                    {submitted.area}, {submitted.city}
                  </strong>{" "}
                  ({URGENCY_LABELS[submitted.urgency]}). Contact:{" "}
                  {submitted.contactPerson}, +91 {submitted.phone}.
                </p>
                <Button asChild size="lg" className="mt-1 h-11 no-underline">
                  <a href={helplineHref} className="no-underline!">
                    <IconPhone aria-hidden />
                    Call {SITE.helpline}
                  </a>
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
