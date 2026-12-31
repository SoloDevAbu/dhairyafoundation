"use client"

import * as React from "react"
import {
  IconCircleCheckFilled,
  IconInfoCircle,
  IconLoader2,
  IconSend,
} from "@tabler/icons-react"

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

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import { publicFormError, serverFieldErrors } from "@/lib/api/public-form"
import { CSR_CONTACT_EMAIL } from "@/lib/csr-content"
import {
  CSR_FORM_FIELDS,
  CSR_MESSAGE_MAX,
  type CsrFormErrors,
  type CsrFormField,
  parseCsrForm,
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

/** Call or email instead, when the form could not be sent. */
function ContactInstead() {
  return (
    <p>
      You can also call{" "}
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

/** Company CSR donation request. */
export function SponsorForm() {
  const formRef = React.useRef<HTMLFormElement>(null)
  const [errors, setErrors] = React.useState<CsrFormErrors>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)
  /** Request number, once the backend has saved the form. */
  const [reference, setReference] = React.useState<string | null>(null)

  function showErrors(next: CsrFormErrors) {
    setErrors(next)
    const first = CSR_FORM_FIELDS.find((name) => next[name])
    if (first)
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setFormError(null)
    const form = parseCsrForm(
      Object.fromEntries(
        CSR_FORM_FIELDS.map((name) => [name, String(data.get(name) ?? "")])
      )
    )
    if (!form.ok) return showErrors(form.errors)
    setErrors({})
    if (!token) {
      setFormError("Please wait a moment for the security check to finish.")
      return
    }

    setPending(true)
    const response = await callEdgeFunction<{ reference: string }>(
      "public-csr-request",
      { body: form.data, turnstileToken: token }
    )
    setPending(false)
    // Each security token works once.
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (!response.ok) {
      showErrors(serverFieldErrors<CsrFormField>(response))
      setFormError(publicFormError(response))
      return
    }
    setReference(response.data.reference)
  }

  const errorProps = (name: CsrFormField) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `csr-${name}-error` }
      : {}

  const error = (name: CsrFormField) => (
    <FieldError id={`csr-${name}-error`}>{errors[name]}</FieldError>
  )

  if (reference) {
    return (
      <div
        role="status"
        className="grid justify-items-center gap-3 py-8 text-center"
      >
        <IconCircleCheckFilled className="size-14 text-success" aria-hidden />
        <p className="text-2xl font-semibold">Request received</p>
        <p className="max-w-md text-muted-foreground">
          Thank you. Our team will call or email your contact person.
        </p>
        <p className="text-sm text-muted-foreground">
          Your request number is{" "}
          <span className="font-mono font-semibold text-foreground">
            {reference}
          </span>
        </p>
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      aria-label="Company CSR donation request"
      aria-busy={pending}
    >
      <FieldGroup className="gap-5">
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

        <TurnstileWidget
          key={widgetKey}
          onToken={setToken}
          onExpire={() => setToken(null)}
          onError={() => setToken(null)}
          className="min-h-[65px]"
        />

        {formError ? (
          <Alert variant="destructive" role="alert">
            <IconInfoCircle aria-hidden />
            <AlertTitle>{formError}</AlertTitle>
            <AlertDescription>
              <ContactInstead />
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Button
            type="submit"
            size="lg"
            className="h-11 w-full px-6 sm:w-fit"
            disabled={pending}
          >
            {pending ? (
              <IconLoader2 className="animate-spin" aria-hidden />
            ) : (
              <IconSend aria-hidden />
            )}
            {pending ? "Sending…" : "Send Request"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Sending this form does not commit your company to anything.
          </p>
        </div>
      </FieldGroup>
    </form>
  )
}
