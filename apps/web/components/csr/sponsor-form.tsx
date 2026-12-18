"use client"

import * as React from "react"
import {
  IconCircleCheckFilled,
  IconLoader2,
  IconSend,
} from "@tabler/icons-react"

import { Alert, AlertDescription, AlertTitle } from "@workspace/ui/components/alert"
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
  NativeSelect,
  NativeSelectOptGroup,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"

import { type CsrItem, formatInr } from "@/lib/csr-content"

import { SELECT_PROJECT_EVENT } from "./sponsor-link"

type FieldName =
  | "project"
  | "company"
  | "contact_person"
  | "email"
  | "phone"
  | "amount"
type Errors = Partial<Record<FieldName, string>>

const fieldClass = "h-11 bg-secondary px-3.5 md:text-base"
const selectClass =
  "w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"

/** Fund the foundation's ongoing work rather than one project. */
const GENERAL_FUND = "general"
const MIN_AMOUNT = 25_000
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_RE = /^(?:\+?91)?[6-9]\d{9}$/

function validate(data: Record<string, string>): Errors {
  const errors: Errors = {}
  if (!data.project) errors.project = "Choose a project, event or our general fund."
  if ((data.company ?? "").trim().length < 2) errors.company = "Enter the company name."
  if ((data.contact_person ?? "").trim().length < 2)
    errors.contact_person = "Enter the contact person's name."
  if (!EMAIL_RE.test((data.email ?? "").trim())) errors.email = "Enter a valid work email."
  if (!PHONE_RE.test((data.phone ?? "").replace(/[\s-]/g, "")))
    errors.phone = "Enter a 10-digit Indian mobile number."
  const amount = Number((data.amount ?? "").replace(/[,\s]/g, ""))
  if (!Number.isFinite(amount) || amount < MIN_AMOUNT)
    errors.amount = `Enter an amount of at least ${formatInr(MIN_AMOUNT)}.`
  return errors
}

/**
 * CSR sponsor request. Mock: validates and shows a confirmation; nothing is
 * sent. TODO(data): submit to a CSR request Edge Function with Turnstile once
 * the CSR backend exists.
 */
export function SponsorForm({ items }: { items: CsrItem[] }) {
  const [project, setProject] = React.useState("")
  const [errors, setErrors] = React.useState<Errors>({})
  const [pending, setPending] = React.useState(false)
  const [sent, setSent] = React.useState<string | null>(null)

  React.useEffect(() => {
    const onSelect = (event: Event) => {
      const id = (event as CustomEvent<string>).detail
      if (items.some((i) => i.id === id)) {
        setProject(id)
        setErrors((e) => ({ ...e, project: undefined }))
      }
    }
    window.addEventListener(SELECT_PROJECT_EVENT, onSelect)
    return () => window.removeEventListener(SELECT_PROJECT_EVENT, onSelect)
  }, [items])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>
    const next = validate(data)
    setErrors(next)
    setSent(null)
    const first = Object.keys(next)[0]
    if (first) {
      form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }

    setPending(true)
    // Mock round-trip so the button shows its busy state.
    await new Promise((resolve) => setTimeout(resolve, 600))
    setPending(false)
    setSent((data.company ?? "").trim())
    setProject("")
    form.reset()
  }

  const errorProps = (name: FieldName) =>
    errors[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } : {}

  const projects = items.filter((i) => i.kind === "project")
  const events = items.filter((i) => i.kind === "event")

  return (
    <form noValidate onSubmit={handleSubmit} aria-label="CSR sponsor request" aria-busy={pending}>
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor="csr-project">
            Project or event<span className="text-primary">*</span>
          </FieldLabel>
          <NativeSelect
            id="csr-project"
            name="project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
            className={selectClass}
            required
            {...errorProps("project")}
          >
            <NativeSelectOption value="" disabled>
              Select a project or event
            </NativeSelectOption>
            <NativeSelectOption value={GENERAL_FUND}>
              Fund our ongoing work (general CSR grant)
            </NativeSelectOption>
            <NativeSelectOptGroup label="Projects">
              {projects.map((i) => (
                <NativeSelectOption key={i.id} value={i.id}>
                  {i.title} · {i.city}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
            <NativeSelectOptGroup label="CSR events">
              {events.map((i) => (
                <NativeSelectOption key={i.id} value={i.id}>
                  {i.title} · {i.city}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          </NativeSelect>
          <FieldError id="project-error">{errors.project}</FieldError>
        </Field>

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
          <Field>
            <FieldLabel htmlFor="csr-company">
              Company Name<span className="text-primary">*</span>
            </FieldLabel>
            <Input
              id="csr-company"
              name="company"
              autoComplete="organization"
              placeholder="Registered company name"
              className={fieldClass}
              required
              {...errorProps("company")}
            />
            <FieldError id="company-error">{errors.company}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="csr-contact">
              Contact Person<span className="text-primary">*</span>
            </FieldLabel>
            <Input
              id="csr-contact"
              name="contact_person"
              autoComplete="name"
              placeholder="Name and designation"
              className={fieldClass}
              required
              {...errorProps("contact_person")}
            />
            <FieldError id="contact_person-error">{errors.contact_person}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="csr-email">
              Email<span className="text-primary">*</span>
            </FieldLabel>
            <Input
              id="csr-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="csr@company.com"
              className={fieldClass}
              required
              {...errorProps("email")}
            />
            <FieldError id="email-error">{errors.email}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor="csr-phone">
              Mobile Number (+91)<span className="text-primary">*</span>
            </FieldLabel>
            <Input
              id="csr-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="98220 11223"
              className={`${fieldClass} font-mono`}
              required
              {...errorProps("phone")}
            />
            <FieldError id="phone-error">{errors.phone}</FieldError>
          </Field>
        </div>

        <Field>
          <FieldLabel htmlFor="csr-amount">
            Proposed Donation Amount (₹)<span className="text-primary">*</span>
          </FieldLabel>
          <Input
            id="csr-amount"
            name="amount"
            inputMode="numeric"
            placeholder="5,00,000"
            className={`${fieldClass} font-mono`}
            required
            {...errorProps("amount")}
          />
          <FieldDescription>
            An estimate is fine; the final amount is set in the CSR agreement.
          </FieldDescription>
          <FieldError id="amount-error">{errors.amount}</FieldError>
        </Field>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" className="h-11 w-full px-6 sm:w-fit" disabled={pending}>
            {pending ? <IconLoader2 className="animate-spin" aria-hidden /> : <IconSend aria-hidden />}
            {pending ? "Sending…" : "Submit Request"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Submitting does not commit your company to anything.
          </p>
        </div>

        <div role="status">
          {sent ? (
            <Alert className="border-success/30 bg-success/5">
              <IconCircleCheckFilled className="text-success" aria-hidden />
              <AlertTitle>Thank you, {sent}. Your request is with our CSR team.</AlertTitle>
              <AlertDescription>
                We will call or email your contact person within 3 working days to
                discuss the agreement. (Preview only: this request was not sent.)
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </FieldGroup>
    </form>
  )
}
