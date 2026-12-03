"use client"

import * as React from "react"
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowRight,
  IconCheck,
  IconPhone,
  IconSend,
} from "@tabler/icons-react"

import {
  ADMISSION_STATUSES,
  ADMISSION_STATUS_LABELS,
  APPLICANT_RELATIONS,
  PATIENT_GENDERS,
} from "@workspace/shared/constants"
import {
  aidApplicantSchema,
  aidDeclarationSchema,
  aidFinancialSchema,
  aidHospitalSchema,
  aidPatientSchema,
  medicalAidApplicationSchema,
} from "@workspace/shared/schemas"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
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
import { Progress } from "@workspace/ui/components/progress"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import { SITE } from "@/lib/site-content"

type Errors = Record<string, string>
type Values = Record<string, FormDataEntryValue>

const CHECKBOXES = [
  "hospitalAcceptsTransfer",
  "declareTrue",
  "consentVerification",
] as const

const DOCUMENT_FIELDS = [
  {
    name: "costEstimate",
    label: "Hospital cost estimate or interim bill",
    description: "On hospital letterhead.",
  },
  {
    name: "medicalReports",
    label: "Medical reports & treating doctor's letter",
    description: "You can attach several files.",
    multiple: true,
  },
  {
    name: "idIncomeProof",
    label: "Aadhaar card + income proof or ration card",
    description: "Of the patient or applicant.",
    multiple: true,
  },
] as const

const MAX_FILE_BYTES = 5 * 1024 * 1024

function readValues(form: HTMLFormElement): Values & Record<string, unknown> {
  const data = new FormData(form)
  const values: Record<string, unknown> = Object.fromEntries(data)
  for (const name of CHECKBOXES) values[name] = data.get(name) === "on"
  return values as Values & Record<string, unknown>
}

function validateDocuments(form: HTMLFormElement): Errors {
  const data = new FormData(form)
  const errors: Errors = {}
  for (const field of DOCUMENT_FIELDS) {
    const files = data
      .getAll(field.name)
      .filter((file): file is File => file instanceof File && file.size > 0)
    if (files.length === 0) errors[field.name] = "Please attach this document."
    else if (files.some((file) => file.size > MAX_FILE_BYTES))
      errors[field.name] = "Each file must be 5 MB or smaller."
  }
  return errors
}

const STEPS = [
  {
    label: "Applicant",
    title: "Applicant Details",
    schema: aidApplicantSchema,
  },
  { label: "Patient", title: "Patient Details", schema: aidPatientSchema },
  {
    label: "Hospital",
    title: "Hospital & Treatment",
    schema: aidHospitalSchema,
  },
  { label: "Financial", title: "Family Finances", schema: aidFinancialSchema },
  { label: "Documents", title: "Upload Documents", schema: null },
  { label: "Submit", title: "Review & Submit", schema: aidDeclarationSchema },
] as const

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"
const selectClass =
  "w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"

export function AidApplicationForm() {
  const formRef = React.useRef<HTMLFormElement>(null)
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const [step, setStep] = React.useState(0)
  const [reached, setReached] = React.useState(0)
  const [errors, setErrors] = React.useState<Errors>({})
  const [review, setReview] = React.useState<Values>({})
  const [submitted, setSubmitted] = React.useState(false)

  const total = STEPS.length
  const current = STEPS[step]!

  function goTo(next: number) {
    setStep(next)
    setReached((r) => Math.max(r, next))
    setErrors({})
    if (next === total - 1 && formRef.current)
      setReview(readValues(formRef.current))
    requestAnimationFrame(() => {
      headingRef.current?.focus()
      headingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    })
  }

  function validateStep(index: number): Errors {
    const form = formRef.current!
    const schema = STEPS[index]!.schema
    if (!schema) return validateDocuments(form)
    const result = schema.safeParse(readValues(form))
    const next: Errors = {}
    if (!result.success) {
      for (const issue of result.error.issues)
        next[String(issue.path[0])] ??= issue.message
    }
    return next
  }

  function showErrors(next: Errors) {
    setErrors(next)
    const first = Object.keys(next)[0]
    if (first)
      formRef.current?.querySelector<HTMLElement>(`#aid-${first}`)?.focus()
  }

  function handleNext() {
    const next = validateStep(step)
    if (Object.keys(next).length) return showErrors(next)
    goTo(step + 1)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (step < total - 1) return handleNext()

    // Re-check every step so nothing slipped through.
    for (let i = 0; i < total; i++) {
      const next = validateStep(i)
      if (Object.keys(next).length) {
        if (i !== step) goTo(i)
        requestAnimationFrame(() => showErrors(next))
        return
      }
    }
    const result = medicalAidApplicationSchema.safeParse(
      readValues(event.currentTarget)
    )
    if (!result.success) {
      const issue = result.error.issues[0]!
      const index = STEPS.findIndex(
        (s) => s.schema && String(issue.path[0]) in s.schema.shape
      )
      goTo(index >= 0 ? index : step)
      requestAnimationFrame(() =>
        showErrors({ [String(issue.path[0])]: issue.message })
      )
      return
    }
    setErrors({})
    setSubmitted(true)
  }

  const fieldProps = (name: string) => ({
    id: `aid-${name}`,
    name,
    ...(errors[name]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `aid-${name}-error`,
        }
      : {}),
  })

  const error = (name: string) => (
    <FieldError id={`aid-${name}-error`}>{errors[name]}</FieldError>
  )

  const label = (name: string, text: string, required = true) => (
    <FieldLabel htmlFor={`aid-${name}`}>
      {text}
      {required ? (
        <span aria-hidden className="text-primary">
          *
        </span>
      ) : (
        <span className="font-normal text-muted-foreground">(optional)</span>
      )}
    </FieldLabel>
  )

  const text = (
    name: string,
    labelText: string,
    props: React.ComponentProps<"input"> & { required?: boolean } = {}
  ) => {
    const { required = true, className, ...rest } = props
    return (
      <Field>
        {label(name, labelText, required)}
        <Input
          className={cn(inputClass, className)}
          {...rest}
          {...fieldProps(name)}
        />
        {error(name)}
      </Field>
    )
  }

  const select = (
    name: string,
    labelText: string,
    options: readonly string[],
    labels?: Record<string, string>
  ) => (
    <Field>
      {label(name, labelText)}
      <NativeSelect
        defaultValue=""
        className={selectClass}
        {...fieldProps(name)}
      >
        <NativeSelectOption value="" disabled>
          Select
        </NativeSelectOption>
        {options.map((option) => (
          <NativeSelectOption key={option} value={option}>
            {labels?.[option] ?? option}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error(name)}
    </Field>
  )

  const check = (name: string, labelText: string) => (
    <Field orientation="horizontal" className="items-start">
      <Checkbox className="mt-0.5 size-5" {...fieldProps(name)} />
      <div className="grid gap-1.5">
        <FieldLabel
          htmlFor={`aid-${name}`}
          className="leading-snug font-normal"
        >
          {labelText}
        </FieldLabel>
        {error(name)}
      </div>
    </Field>
  )

  if (submitted) {
    return (
      <Alert variant="destructive" className="px-5 py-5" tabIndex={-1}>
        <IconAlertTriangle aria-hidden />
        <AlertTitle className="text-base font-semibold">
          Online applications are not connected yet. Please call us.
        </AlertTitle>
        <AlertDescription className="text-foreground">
          <p>
            Your details were checked and are complete, but they have not been
            sent to our team. Call the 24/7 desk and our verifier will take your
            application over the phone and tell you where to send the documents.
          </p>
          <Button asChild size="lg" className="mt-1 h-11">
            <a
              href={`tel:${SITE.helpline.replaceAll("-", "")}`}
              className="no-underline!"
            >
              <IconPhone aria-hidden />
              Call {SITE.helpline}
            </a>
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader className="gap-4">
        <nav aria-label="Application steps">
          <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {STEPS.map((s, index) => {
              const state =
                index === step
                  ? "current"
                  : index < reached || index < step
                    ? "done"
                    : "todo"
              const clickable = index <= reached && index !== step
              return (
                <li key={s.label}>
                  <button
                    type="button"
                    disabled={!clickable}
                    onClick={() => goTo(index)}
                    aria-current={index === step ? "step" : undefined}
                    className={cn(
                      "flex h-9 w-full items-center justify-center gap-1 rounded-md border px-1 text-xs font-medium transition-colors",
                      state === "current" &&
                        "border-primary bg-primary text-primary-foreground",
                      state === "done" &&
                        "border-primary/30 bg-primary-container text-primary hover:bg-primary-container/70",
                      state === "todo" && "bg-card text-muted-foreground",
                      !clickable && "cursor-default"
                    )}
                  >
                    {state === "done" ? (
                      <IconCheck className="size-3.5" aria-hidden />
                    ) : null}
                    {index + 1}. {s.label}
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>
        <Progress
          value={((step + 1) / total) * 100}
          aria-label={`Step ${step + 1} of ${total}`}
          className="h-1.5"
        />
        <CardTitle>
          <h3
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-32 text-xl font-bold outline-none"
          >
            Step {step + 1}: {current.title}
          </h3>
        </CardTitle>
      </CardHeader>

      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        aria-label="Medical aid application"
      >
        <CardContent>
          <FieldGroup hidden={step !== 0} className="gap-5">
            {text("applicantName", "Applicant Full Name", {
              autoComplete: "name",
              placeholder: "e.g. Sunita Gaikwad",
            })}
            {select("relation", "Relation to Patient", APPLICANT_RELATIONS)}
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              {text("phone", "Phone Number (+91)", {
                type: "tel",
                inputMode: "tel",
                autoComplete: "tel-national",
                placeholder: "98230 55411",
                className: "font-mono",
              })}
              {text("altPhone", "Alternate Phone", {
                required: false,
                type: "tel",
                inputMode: "tel",
                placeholder: "94221 11908",
                className: "font-mono",
              })}
            </div>
            {text("email", "Email", {
              required: false,
              type: "email",
              autoComplete: "email",
              placeholder: "you@example.com",
            })}
            {text("city", "City", {
              autoComplete: "address-level2",
              placeholder: "e.g. Yavatmal",
            })}
            <Field>
              {label("address", "Residential Address")}
              <Textarea
                rows={3}
                autoComplete="street-address"
                placeholder="House no., street, area, PIN code"
                className="bg-secondary px-3.5 py-3 md:text-base"
                {...fieldProps("address")}
              />
              {error("address")}
            </Field>
          </FieldGroup>

          <FieldGroup hidden={step !== 1} className="gap-5">
            {text("patientName", "Patient Full Name", {
              placeholder: "As on hospital records",
            })}
            <div className="grid grid-cols-2 gap-4">
              {text("patientAge", "Age (years)", {
                type: "number",
                inputMode: "numeric",
                min: 0,
                max: 120,
              })}
              {select("patientGender", "Gender", PATIENT_GENDERS)}
            </div>
            <Field>
              {label("diagnosis", "Diagnosis / Treatment Needed")}
              <Textarea
                rows={3}
                placeholder="e.g. Emergency cardiac bypass surgery"
                className="bg-secondary px-3.5 py-3 md:text-base"
                {...fieldProps("diagnosis")}
              />
              {error("diagnosis")}
            </Field>
            {select(
              "admissionStatus",
              "Admission Status",
              ADMISSION_STATUSES,
              ADMISSION_STATUS_LABELS
            )}
          </FieldGroup>

          <FieldGroup hidden={step !== 2} className="gap-5">
            {text("hospitalName", "Hospital Name", {
              placeholder: "e.g. VNMC Government Medical College & Hospital",
            })}
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              {text("hospitalCity", "Hospital City", {
                placeholder: "e.g. Yavatmal",
              })}
              {text("treatingDoctor", "Treating Doctor", {
                placeholder: "e.g. Dr. A. Kulkarni",
              })}
            </div>
            {text("estimatedCost", "Estimated Treatment Cost (₹)", {
              type: "number",
              inputMode: "numeric",
              min: 0,
              placeholder: "e.g. 250000",
            })}
            {check(
              "hospitalAcceptsTransfer",
              "The hospital accepts a direct NGO bank transfer (NEFT/UPI/cheque)."
            )}
          </FieldGroup>

          <FieldGroup hidden={step !== 3} className="gap-5">
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              {text("monthlyIncome", "Family Monthly Income (₹)", {
                type: "number",
                inputMode: "numeric",
                min: 0,
                placeholder: "e.g. 18000",
              })}
              {text("familyMembers", "Family Members", {
                type: "number",
                inputMode: "numeric",
                min: 1,
                placeholder: "e.g. 4",
              })}
            </div>
            {text("amountRequested", "Amount Requested (₹)", {
              type: "number",
              inputMode: "numeric",
              min: 0,
              placeholder: "e.g. 100000",
            })}
            <Field>
              {label(
                "otherSupport",
                "Other support received (insurance, government schemes, crowdfunding)",
                false
              )}
              <Textarea
                rows={3}
                className="bg-secondary px-3.5 py-3 md:text-base"
                {...fieldProps("otherSupport")}
              />
              {error("otherSupport")}
            </Field>
          </FieldGroup>

          <FieldGroup hidden={step !== 4} className="gap-5">
            {DOCUMENT_FIELDS.map((doc) => (
              <Field key={doc.name}>
                {label(doc.name, doc.label)}
                <Input
                  type="file"
                  accept="image/*,.pdf"
                  multiple={"multiple" in doc}
                  className="h-11 cursor-pointer bg-secondary py-2 file:mr-3 file:h-7 file:rounded-md file:border file:bg-background file:px-2.5"
                  {...fieldProps(doc.name)}
                />
                <FieldDescription>
                  {doc.description} JPG, PNG or PDF, up to 5 MB each.
                </FieldDescription>
                {error(doc.name)}
              </Field>
            ))}
          </FieldGroup>

          <FieldGroup hidden={step !== 5} className="gap-5">
            <dl className="grid gap-x-6 gap-y-3 rounded-lg border bg-secondary p-4 sm:grid-cols-2">
              {[
                [
                  "Applicant",
                  `${review.applicantName ?? ""} (${review.relation ?? ""})`,
                ],
                ["Phone", `+91 ${review.phone ?? ""}`],
                [
                  "Patient",
                  `${review.patientName ?? ""}, ${review.patientAge ?? ""} yrs`,
                ],
                [
                  "Hospital",
                  `${review.hospitalName ?? ""}, ${review.hospitalCity ?? ""}`,
                ],
                [
                  "Estimated cost",
                  review.estimatedCost
                    ? `₹${Number(review.estimatedCost).toLocaleString("en-IN")}`
                    : "",
                ],
                [
                  "Amount requested",
                  review.amountRequested
                    ? `₹${Number(review.amountRequested).toLocaleString("en-IN")}`
                    : "",
                ],
              ].map(([term, value]) => (
                <div key={term}>
                  <dt className="text-xs text-muted-foreground">{term}</dt>
                  <dd className="font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            {check(
              "declareTrue",
              "I declare that the information and documents provided are true and complete."
            )}
            {check(
              "consentVerification",
              "I allow Dhairya Foundation to verify these details with the hospital and to pay any sanctioned aid directly to the hospital."
            )}
          </FieldGroup>
        </CardContent>

        <CardFooter className="mt-6 justify-between gap-3 border-t-0 bg-transparent">
          {step > 0 ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 px-4"
              onClick={() => goTo(step - 1)}
            >
              <IconArrowLeft aria-hidden />
              Back
            </Button>
          ) : (
            <span />
          )}
          {step < total - 1 ? (
            <Button
              type="button"
              size="lg"
              className="h-11 px-5"
              onClick={handleNext}
            >
              Next: {STEPS[step + 1]!.label} Details
              <IconArrowRight aria-hidden />
            </Button>
          ) : (
            <Button type="submit" size="lg" className="h-11 px-5">
              <IconSend aria-hidden />
              Submit Application
            </Button>
          )}
        </CardFooter>
      </form>
    </Card>
  )
}
