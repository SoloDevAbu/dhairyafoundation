"use client"

import * as React from "react"

import {
  trackAidApplicationSchema,
  trackRequestSchema,
} from "@workspace/shared/schemas"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"

import { SITE } from "@/lib/site-content"

const KINDS = {
  "blood-request": {
    title: "Track My Request",
    description:
      "Check live coordination status using your Request ID and registered phone number.",
    idName: "requestId",
    idLabel: "Request ID",
    idPlaceholder: "Request ID (e.g. REQ-9045)",
    button: "Check Request Status",
    schema: trackRequestSchema,
  },
  "medical-aid": {
    title: "Track Aid Application",
    description:
      "Check live verification & sanction status using your Application ID and phone number.",
    idName: "applicationId",
    idLabel: "Application ID",
    idPlaceholder: "Application ID (e.g. AID-2048)",
    button: "Check Application Status",
    schema: trackAidApplicationSchema,
  },
} as const

type Errors = Partial<Record<string, string>>

/** Status lookup card for blood requests and medical aid applications. */
export function TrackStatusCard({ kind }: { kind: keyof typeof KINDS }) {
  const config = KINDS[kind]
  const titleId = `${kind}-track-title`
  const [errors, setErrors] = React.useState<Errors>({})
  const [message, setMessage] = React.useState("")

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const result = config.schema.safeParse(values)
    if (!result.success) {
      const next: Errors = {}
      for (const issue of result.error.issues) {
        next[String(issue.path[0])] ??= issue.message
      }
      setErrors(next)
      setMessage("")
      return
    }
    setErrors({})
    const id = String(values[config.idName]).trim().toUpperCase()
    // No backend yet: status lookups need the requests database.
    setMessage(
      `Online tracking isn't available yet. Call ${SITE.helpline} with ${id} for a live status update.`
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id={titleId} className="text-xl font-bold">
            {config.title}
          </h2>
        </CardTitle>
        <CardDescription>{config.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} aria-labelledby={titleId}>
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor={`${kind}-id`} className="sr-only">
                {config.idLabel}
              </FieldLabel>
              <Input
                id={`${kind}-id`}
                name={config.idName}
                placeholder={config.idPlaceholder}
                autoCapitalize="characters"
                className="h-11 bg-secondary px-3.5 font-mono"
                aria-invalid={errors[config.idName] ? true : undefined}
              />
              <FieldError>{errors[config.idName]}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${kind}-phone`} className="sr-only">
                Registered phone number
              </FieldLabel>
              <Input
                id={`${kind}-phone`}
                name="phone"
                type="tel"
                inputMode="tel"
                placeholder="Registered Phone (+91)"
                className="h-11 bg-secondary px-3.5 font-mono"
                aria-invalid={errors.phone ? true : undefined}
              />
              <FieldError>{errors.phone}</FieldError>
            </Field>
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full bg-tertiary text-tertiary-foreground hover:bg-tertiary/90"
            >
              {config.button}
            </Button>
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
