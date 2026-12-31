"use client"

import * as React from "react"
import Link from "next/link"
import { IconAlertTriangle, IconCircleCheck } from "@tabler/icons-react"

import {
  type AidReplacementInput,
  aidReuploadSchema,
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
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Spinner } from "@workspace/ui/components/spinner"

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import { issuesToFieldErrors, publicFormError } from "@/lib/api/public-form"
import { aidFilesError } from "@/lib/medical-aid"
import { SITE } from "@/lib/site-content"

import { AidLookupFields, type LookupErrors } from "./aid-lookup-fields"

/** Sends a new copy of a rejected document, using the team's one-time code. */
export function AidReuploadForm() {
  const [errors, setErrors] = React.useState<LookupErrors>({})
  const [sent, setSent] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const result = aidReuploadSchema.safeParse(Object.fromEntries(data))
    const file = data.get("document")
    const files = file instanceof File && file.size > 0 ? [file] : []
    const next: LookupErrors = result.success
      ? {}
      : issuesToFieldErrors(result.error.issues)
    const fileError = aidFilesError(files, 1)
    if (fileError) next.document = fileError
    if (!result.success || fileError) {
      setErrors(next)
      form
        .querySelector<HTMLElement>(`#reupload-${Object.keys(next)[0]}`)
        ?.focus()
      return
    }
    if (!token) {
      setErrors({
        _root: "Please wait a moment for the security check to finish.",
      })
      return
    }

    const payload: AidReplacementInput = {
      reference: result.data.applicationId,
      phone: result.data.phone,
      replacement_token: result.data.code,
    }
    const body = new FormData()
    body.set("payload", JSON.stringify(payload))
    body.set("document", files[0]!)

    setErrors({})
    setPending(true)
    const response = await callEdgeFunction<{ status: string }>(
      "public-resubmit-aid-documents",
      { body, turnstileToken: token }
    )
    setPending(false)
    // Turnstile tokens are single use.
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (response.ok) setSent(true)
    else
      setErrors({
        _root:
          response.error.code === "NOT_FOUND"
            ? "These details don't match, or the code has expired. Check them, or call us for a new code."
            : response.error.code === "VALIDATION_ERROR"
              ? "This file can't be used. Please attach another PDF, JPG, PNG or WebP file."
              : publicFormError(response),
      })
  }

  if (sent) {
    return (
      <Alert className="w-full max-w-lg px-5 py-5">
        <IconCircleCheck aria-hidden className="text-success" />
        <AlertTitle className="text-base font-semibold">
          Document received
        </AlertTitle>
        <AlertDescription className="text-foreground">
          <p>
            Our team will check it. You don&apos;t need to send it again. If
            more documents were asked for, upload each one with its own code.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button asChild className="no-underline!">
              <Link href="/medical-help">Track application</Link>
            </Button>
            <Button variant="outline" onClick={() => setSent(false)}>
              Upload another
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    )
  }

  const invalid = (name: string) =>
    errors[name]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `reupload-${name}-error`,
        }
      : {}

  return (
    <Card className="w-full max-w-lg [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardHeader>
        <CardTitle>
          <h1 id="reupload-title" className="text-2xl font-bold">
            Upload a New Document
          </h1>
        </CardTitle>
        <CardDescription>
          Use this page only if our team asked for a new copy and gave you a
          code. The code works once, for 1 hour.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby="reupload-title"
        >
          <FieldGroup className="gap-5">
            <AidLookupFields idPrefix="reupload" errors={errors} />
            <Field>
              <FieldLabel htmlFor="reupload-code">
                Code from our team
              </FieldLabel>
              <Input
                id="reupload-code"
                name="code"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="h-11 bg-secondary px-3.5 font-mono"
                {...invalid("code")}
              />
              <FieldError id="reupload-code-error">{errors.code}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="reupload-document">New document</FieldLabel>
              <Input
                id="reupload-document"
                name="document"
                type="file"
                accept=".pdf,image/jpeg,image/png,image/webp"
                className="h-11 cursor-pointer bg-secondary py-2 file:mr-3 file:h-7 file:rounded-md file:border file:bg-background file:px-2.5"
                {...invalid("document")}
              />
              <FieldDescription>
                One clear file: PDF, JPG, PNG or WebP, up to 5 MB.
              </FieldDescription>
              <FieldError id="reupload-document-error">
                {errors.document}
              </FieldError>
            </Field>
            <TurnstileWidget
              key={widgetKey}
              onToken={setToken}
              onExpire={() => setToken(null)}
              onError={() => setToken(null)}
              className="min-h-[65px]"
            />
            {errors._root ? (
              <Alert variant="destructive" role="alert">
                <IconAlertTriangle aria-hidden />
                <AlertDescription>{errors._root}</AlertDescription>
              </Alert>
            ) : null}
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full"
              disabled={pending}
            >
              {pending ? <Spinner aria-hidden /> : null}
              {pending ? "Uploading…" : "Upload Document"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              Need help? Call{" "}
              <a
                href={SITE.helplineHref}
                className="font-semibold text-primary"
              >
                {SITE.helpline}
              </a>
            </p>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
