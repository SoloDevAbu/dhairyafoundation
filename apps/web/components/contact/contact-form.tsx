"use client"

import * as React from "react"
import {
  IconCircleCheckFilled,
  IconLoader2,
  IconSend,
} from "@tabler/icons-react"

import { publicContactEnquirySchema } from "@workspace/shared"
import { CONTACT_SUBJECTS } from "@workspace/shared/schemas"
import { Alert, AlertTitle } from "@workspace/ui/components/alert"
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
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { Textarea } from "@workspace/ui/components/textarea"

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import {
  issuesToFieldErrors,
  publicFormError,
  serverFieldErrors,
} from "@/lib/api/public-form"

type FieldName =
  "full_name" | "email" | "phone" | "subject" | "message" | "_root"
type Errors = Partial<Record<FieldName, string>>

const fieldClass = "h-11 bg-secondary px-3.5 md:text-base"

export function ContactForm() {
  const [errors, setErrors] = React.useState<Errors>({})
  const [pending, setPending] = React.useState(false)
  const [sent, setSent] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const result = publicContactEnquirySchema.safeParse(
      Object.fromEntries(new FormData(form))
    )

    const next: Errors = result.success
      ? {}
      : issuesToFieldErrors<FieldName>(result.error.issues)
    if (Object.keys(next).length === 0 && !token) {
      next._root = "Please wait a moment for the security check to finish."
    }
    setErrors(next)
    setSent(false)
    if (!result.success || Object.keys(next).length > 0) {
      const first = Object.keys(next)[0]
      if (first && first !== "_root") {
        form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      }
      return
    }

    setPending(true)
    const response = await callEdgeFunction<{ enquiry_id: string }>(
      "public-contact-enquiry",
      { body: result.data, turnstileToken: token ?? undefined }
    )
    setPending(false)
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (!response.ok) {
      setErrors({
        ...serverFieldErrors<FieldName>(response),
        _root: publicFormError(response),
      })
      return
    }

    setSent(true)
    form.reset()
  }

  const errorProps = (name: FieldName) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Contact form"
      aria-busy={pending}
    >
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor="full_name">
            Your Name<span className="text-primary">*</span>
          </FieldLabel>
          <Input
            id="full_name"
            name="full_name"
            autoComplete="name"
            placeholder="Your Name"
            className={fieldClass}
            required
            {...errorProps("full_name")}
          />
          <FieldError id="full_name-error">{errors.full_name}</FieldError>
        </Field>

        <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
          <Field>
            <FieldLabel htmlFor="email">Your Email</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              className={fieldClass}
              {...errorProps("email")}
            />
            <FieldError id="email-error">{errors.email}</FieldError>
          </Field>

          <Field>
            <FieldLabel htmlFor="phone">Phone (+91)</FieldLabel>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="99001 44556"
              className={`${fieldClass} font-mono`}
              {...errorProps("phone")}
            />
            <FieldError id="phone-error">{errors.phone}</FieldError>
          </Field>
        </div>
        <FieldDescription className="-mt-3">
          Give an email or a phone number so we can reply.
        </FieldDescription>

        <Field>
          <FieldLabel htmlFor="subject">
            Subject<span className="text-primary">*</span>
          </FieldLabel>
          <NativeSelect
            id="subject"
            name="subject"
            defaultValue={CONTACT_SUBJECTS[0]}
            className="w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"
            required
            {...errorProps("subject")}
          >
            {CONTACT_SUBJECTS.map((subject) => (
              <NativeSelectOption key={subject} value={subject}>
                {subject}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldError id="subject-error">{errors.subject}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="message">
            Your Message<span className="text-primary">*</span>
          </FieldLabel>
          <Textarea
            id="message"
            name="message"
            placeholder="Write Message"
            rows={6}
            className="min-h-36 bg-secondary px-3.5 py-3 md:text-base"
            required
            {...errorProps("message")}
          />
          <FieldError id="message-error">{errors.message}</FieldError>
        </Field>

        <TurnstileWidget
          key={widgetKey}
          onToken={setToken}
          onExpire={() => setToken(null)}
          onError={() => setToken(null)}
          className="min-h-[65px]"
        />

        {errors._root ? (
          <Alert variant="destructive" role="alert" className="px-4 py-3">
            <AlertTitle>{errors._root}</AlertTitle>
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
            {pending ? "Sending…" : "Send Message"}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {sent ? (
              <span className="inline-flex items-center gap-1.5 text-success">
                <IconCircleCheckFilled className="size-4" aria-hidden />
                Thank you. Your message reached our team; we will reply soon.
              </span>
            ) : null}
          </p>
        </div>
      </FieldGroup>
    </form>
  )
}
