"use client"

import * as React from "react"
import { IconInfoCircle, IconSend } from "@tabler/icons-react"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Textarea } from "@workspace/ui/components/textarea"

import { CSR_CONTACT_EMAIL } from "@/lib/csr-content"
import {
  CSR_FORM_FIELDS,
  CSR_MESSAGE_MAX,
  type CsrFormErrors,
  type CsrFormField,
  validateCsrForm,
} from "@/lib/csr-requests"
import { SITE } from "@/lib/site-content"

const fieldClass = "h-11 bg-secondary px-3.5 md:text-base"

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

/** Call or email instead, while the form cannot send anything. */
function ContactInstead() {
  return (
    <p>
      Please call{" "}
      <a href={SITE.helplineHref} className="font-semibold">
        {SITE.helpline}
      </a>{" "}
      or email{" "}
      <a href={`mailto:${CSR_CONTACT_EMAIL}`} className="font-semibold">
        {CSR_CONTACT_EMAIL}
      </a>
      .
    </p>
  )
}

/**
 * Company CSR donation request.
 *
 * TODO(data): there is no CSR backend yet, so a valid form is not sent and the
 * visitor is told so. Submit it to the CSR Edge Function (Turnstile + rate
 * limit) once it exists, then remove both notices.
 */
export function SponsorForm() {
  const [errors, setErrors] = React.useState<CsrFormErrors>({})
  const [notSent, setNotSent] = React.useState(false)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const next = validateCsrForm(
      Object.fromEntries(
        CSR_FORM_FIELDS.map((name) => [name, String(data.get(name) ?? "")])
      )
    )
    setErrors(next)
    const first = CSR_FORM_FIELDS.find((name) => next[name])
    setNotSent(!first)
    if (first) {
      form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
    }
  }

  const errorProps = (name: CsrFormField) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `csr-${name}-error` }
      : {}

  const error = (name: CsrFormField) => (
    <FieldError id={`csr-${name}-error`}>{errors[name]}</FieldError>
  )

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Company CSR donation request"
    >
      <FieldGroup className="gap-5">
        <Alert>
          <IconInfoCircle aria-hidden />
          <AlertTitle>Online requests are not open yet</AlertTitle>
          <AlertDescription>
            <ContactInstead />
          </AlertDescription>
        </Alert>

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
          <Field data-invalid={!!errors.company_name}>
            <FieldLabel htmlFor="csr-company_name">
              Company Name
              <Required />
            </FieldLabel>
            <Input
              id="csr-company_name"
              name="company_name"
              autoComplete="organization"
              placeholder="Registered company name"
              maxLength={160}
              className={fieldClass}
              required
              {...errorProps("company_name")}
            />
            {error("company_name")}
          </Field>
          <Field data-invalid={!!errors.contact_person}>
            <FieldLabel htmlFor="csr-contact_person">
              Contact Person
              <Required />
            </FieldLabel>
            <Input
              id="csr-contact_person"
              name="contact_person"
              autoComplete="name"
              placeholder="Name and designation"
              maxLength={120}
              className={fieldClass}
              required
              {...errorProps("contact_person")}
            />
            {error("contact_person")}
          </Field>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="csr-email">
              Email
              <Required />
            </FieldLabel>
            <Input
              id="csr-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="csr@company.com"
              maxLength={254}
              className={fieldClass}
              required
              {...errorProps("email")}
            />
            {error("email")}
          </Field>
          <Field data-invalid={!!errors.phone}>
            <FieldLabel htmlFor="csr-phone">
              Mobile Number (+91)
              <Required />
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
            {error("phone")}
          </Field>
        </div>

        <Field data-invalid={!!errors.amount}>
          <FieldLabel htmlFor="csr-amount">
            Proposed Donation Amount (₹)
            <Required />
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
            An estimate is fine. You can change it later.
          </FieldDescription>
          {error("amount")}
        </Field>

        <Field data-invalid={!!errors.message}>
          <FieldLabel htmlFor="csr-message">
            Message
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </FieldLabel>
          <Textarea
            id="csr-message"
            name="message"
            rows={4}
            maxLength={CSR_MESSAGE_MAX}
            placeholder="Anything you would like us to know"
            className="min-h-28 bg-secondary px-3.5 py-3 md:text-base"
            {...errorProps("message")}
          />
          {error("message")}
        </Field>

        {notSent ? (
          <Alert variant="destructive" role="alert">
            <IconInfoCircle aria-hidden />
            <AlertTitle>Your request was not sent</AlertTitle>
            <AlertDescription>
              <ContactInstead />
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" className="h-11 w-full px-6 sm:w-fit">
            <IconSend aria-hidden />
            Send Request
          </Button>
          <p className="text-xs text-muted-foreground">
            Sending this form does not commit your company to anything.
          </p>
        </div>
      </FieldGroup>
    </form>
  )
}
