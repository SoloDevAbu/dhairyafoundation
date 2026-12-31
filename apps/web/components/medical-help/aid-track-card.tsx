"use client"

import * as React from "react"
import Link from "next/link"

import {
  type AidTrackingInput,
  trackAidApplicationSchema,
} from "@workspace/shared/schemas"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { FieldError, FieldGroup } from "@workspace/ui/components/field"
import { Spinner } from "@workspace/ui/components/spinner"

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import { issuesToFieldErrors, publicFormError } from "@/lib/api/public-form"
import { aidDate, aidStatusText, type AidTracking } from "@/lib/medical-aid"
import { SITE } from "@/lib/site-content"

import { AidLookupFields, type LookupErrors } from "./aid-lookup-fields"

/** "Track Aid Application": status by Application ID and phone number. */
export function AidTrackCard() {
  const [errors, setErrors] = React.useState<LookupErrors>({})
  const [found, setFound] = React.useState<AidTracking | null>(null)
  const [pending, setPending] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const result = trackAidApplicationSchema.safeParse(
      Object.fromEntries(new FormData(form))
    )
    setFound(null)
    if (!result.success) {
      const next: LookupErrors = issuesToFieldErrors(result.error.issues)
      setErrors(next)
      form.querySelector<HTMLElement>(`#track-${Object.keys(next)[0]}`)?.focus()
      return
    }
    if (!token) {
      setErrors({
        _root: "Please wait a moment for the security check to finish.",
      })
      return
    }

    setErrors({})
    setPending(true)
    const response = await callEdgeFunction<AidTracking>(
      "public-track-aid-application",
      {
        body: {
          reference: result.data.applicationId,
          phone: result.data.phone,
        } satisfies AidTrackingInput,
        turnstileToken: token,
      }
    )
    setPending(false)
    // Turnstile tokens are single use.
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (response.ok) setFound(response.data)
    else
      setErrors({
        _root:
          response.error.code === "NOT_FOUND"
            ? "No application matches this ID and phone number. Please check both."
            : publicFormError(response),
      })
  }

  const status = found ? aidStatusText(found.status) : null

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 id="aid-track-title" className="text-xl font-bold">
            Track Aid Application
          </h2>
        </CardTitle>
        <CardDescription>
          Check the status with your Application ID and phone number.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby="aid-track-title"
        >
          <FieldGroup className="gap-4">
            <AidLookupFields idPrefix="track" errors={errors} />
            <TurnstileWidget
              key={widgetKey}
              onToken={setToken}
              onExpire={() => setToken(null)}
              onError={() => setToken(null)}
              className="min-h-[65px]"
            />
            <Button
              type="submit"
              size="lg"
              disabled={pending}
              className="h-11 w-full bg-tertiary text-tertiary-foreground hover:bg-tertiary/90"
            >
              {pending ? <Spinner aria-hidden /> : null}
              {pending ? "Checking…" : "Check Status"}
            </Button>
            {errors._root ? <FieldError>{errors._root}</FieldError> : null}
            <div role="status">
              {found && status ? (
                <div className="grid gap-2 rounded-lg border bg-secondary p-4 text-sm">
                  <p className="font-mono text-muted-foreground">
                    {found.reference}
                  </p>
                  <p className="text-lg font-bold">{status.label}</p>
                  <p>{status.text}</p>
                  <p className="text-muted-foreground">
                    Applied {aidDate(found.created_at)} ·{" "}
                    {found.paid_on
                      ? `Paid ${aidDate(found.paid_on)}`
                      : `Updated ${aidDate(found.updated_at)}`}
                  </p>
                  {found.status === "under_verification" ? (
                    <p>
                      Did our team ask for a new document?{" "}
                      <Link
                        href="/medical-help/upload-document"
                        className="font-semibold text-primary underline underline-offset-4"
                      >
                        Upload it here
                      </Link>
                    </p>
                  ) : null}
                  <p>
                    Questions? Call{" "}
                    <a
                      href={SITE.helplineHref}
                      className="font-semibold text-primary"
                    >
                      {SITE.helpline}
                    </a>
                  </p>
                </div>
              ) : null}
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
