"use client"

import * as React from "react"
import { IconCircleCheckFilled, IconSend } from "@tabler/icons-react"

import {
  CONTACT_SUBJECTS,
  contactMessageSchema,
} from "@workspace/shared/schemas"
import { Button } from "@workspace/ui/components/button"
import {
  Field,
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

import { CONTACT_EMAIL } from "@/lib/contact-content"

type FieldName = "name" | "email" | "subject" | "message"
type Errors = Partial<Record<FieldName, string>>

const fieldClass = "h-11 bg-secondary px-3.5 md:text-base"

export function ContactForm() {
  const [errors, setErrors] = React.useState<Errors>({})
  const [sent, setSent] = React.useState(false)

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const result = contactMessageSchema.safeParse(
      Object.fromEntries(new FormData(form))
    )

    if (!result.success) {
      const next: Errors = {}
      for (const issue of result.error.issues) {
        const key = issue.path[0] as FieldName
        next[key] ??= issue.message
      }
      setErrors(next)
      setSent(false)
      const first = Object.keys(next)[0]
      form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
      return
    }

    setErrors({})
    // No backend yet: hand the message to the visitor's email app.
    const { name, email, subject, message } = result.data
    const body = `${message}\n\n— ${name} (${email})`
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(body)}`
    setSent(true)
    form.reset()
  }

  const errorProps = (name: FieldName) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <form noValidate onSubmit={handleSubmit} aria-label="Contact form">
      <FieldGroup className="gap-5">
        <Field>
          <FieldLabel htmlFor="name">
            Your Name<span className="text-primary">*</span>
          </FieldLabel>
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Your Name"
            className={fieldClass}
            required
            {...errorProps("name")}
          />
          <FieldError id="name-error">{errors.name}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor="email">
            Your Email<span className="text-primary">*</span>
          </FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Your Email"
            className={fieldClass}
            required
            {...errorProps("email")}
          />
          <FieldError id="email-error">{errors.email}</FieldError>
        </Field>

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

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <Button type="submit" size="lg" className="h-11 w-full px-6 sm:w-fit">
            <IconSend aria-hidden />
            Send Message
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {sent ? (
              <span className="inline-flex items-center gap-1.5 text-success">
                <IconCircleCheckFilled className="size-4" aria-hidden />
                Your email app should open with your message ready to send.
              </span>
            ) : null}
          </p>
        </div>
      </FieldGroup>
    </form>
  )
}
