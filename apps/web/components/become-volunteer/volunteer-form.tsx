"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconCircleCheckFilled,
  IconLoader2,
  IconSend,
} from "@tabler/icons-react"

import { Alert, AlertTitle } from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { Textarea } from "@workspace/ui/components/textarea"

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import {
  getBrowserAccessToken,
  publicFormError,
  serverFieldErrors,
} from "@/lib/api/public-form"
import {
  MOTIVATION_MAX,
  VOLUNTEER_AVAILABILITY,
  VOLUNTEER_INTERESTS,
  parseVolunteerForm,
  type VolunteerErrors,
  type VolunteerField,
  type VolunteerFormValues,
  type VolunteerInterest,
} from "@/lib/volunteer-content"

const fieldClass = "h-11 bg-secondary px-3.5 md:text-base"

const EMPTY: VolunteerFormValues = {
  full_name: "",
  email: "",
  phone: "",
  date_of_birth: "",
  city: "",
  occupation: "",
  interests: [],
  availability: "",
  motivation: "",
  consent: false,
}

const FIELD_ORDER: VolunteerField[] = [
  "full_name",
  "email",
  "phone",
  "date_of_birth",
  "city",
  "occupation",
  "interests",
  "availability",
  "motivation",
  "consent",
]

export function VolunteerForm() {
  const [values, setValues] = React.useState<VolunteerFormValues>(EMPTY)
  const [errors, setErrors] = React.useState<VolunteerErrors>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)
  /** Application number, once the backend has saved the form. */
  const [reference, setReference] = React.useState<string | null>(null)
  const formRef = React.useRef<HTMLFormElement>(null)

  const set = <K extends VolunteerField>(
    key: K,
    value: VolunteerFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: undefined }))
  }

  const toggleInterest = (interest: VolunteerInterest, checked: boolean) =>
    set(
      "interests",
      checked
        ? [...values.interests, interest]
        : values.interests.filter((i) => i !== interest)
    )

  function showErrors(next: VolunteerErrors) {
    setErrors(next)
    const first = FIELD_ORDER.find((f) => next[f])
    if (first)
      formRef.current
        ?.querySelector<HTMLElement>(`[data-field="${first}"]`)
        ?.focus()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setFormError(null)
    const form = parseVolunteerForm(values)
    if (!form.ok) return showErrors(form.errors)
    setErrors({})
    if (!token) {
      setFormError("Please wait a moment for the security check to finish.")
      return
    }

    setPending(true)
    const response = await callEdgeFunction<{ reference: string }>(
      "public-volunteer-application",
      {
        body: form.data,
        turnstileToken: token,
        accessToken: await getBrowserAccessToken(),
      }
    )
    setPending(false)
    // Each security token works once.
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (!response.ok) {
      showErrors(serverFieldErrors<VolunteerField>(response))
      setFormError(
        response.error.code === "CONFLICT"
          ? "We already have an application with this mobile number or email. Our team will contact you."
          : publicFormError(response)
      )
      return
    }

    setReference(response.data.reference)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const errorProps = (name: VolunteerField) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  if (reference) {
    return (
      <Card className="border-0 ring-1 ring-foreground/10">
        <CardContent className="grid justify-items-center gap-4 py-10 text-center">
          <IconCircleCheckFilled className="size-14 text-success" aria-hidden />
          <h2 className="text-2xl font-semibold">Application received</h2>
          <p className="max-w-md text-muted-foreground">
            Thank you for offering your time. Our team will review your
            application and may call you.
          </p>
          <p className="text-sm text-muted-foreground">
            Your application number is{" "}
            <span className="font-mono font-semibold text-foreground">
              {reference}
            </span>
          </p>
          <Button asChild size="lg">
            <Link href="/">Back to Home</Link>
          </Button>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-0 ring-1 ring-foreground/10">
      <CardContent className="py-2 sm:px-8 sm:py-4">
        <form
          ref={formRef}
          noValidate
          onSubmit={handleSubmit}
          aria-label="Volunteer application form"
          aria-busy={pending}
        >
          <FieldGroup className="gap-6">
            <FieldSet>
              <FieldLegend>Your details</FieldLegend>
              <FieldGroup className="gap-5">
                <Field>
                  <FieldLabel htmlFor="full_name">
                    Full Name<span className="text-primary">*</span>
                  </FieldLabel>
                  <Input
                    id="full_name"
                    data-field="full_name"
                    autoComplete="name"
                    placeholder="Your full name"
                    maxLength={120}
                    className={fieldClass}
                    value={values.full_name}
                    onChange={(e) => set("full_name", e.target.value)}
                    {...errorProps("full_name")}
                  />
                  <FieldError id="full_name-error">
                    {errors.full_name}
                  </FieldError>
                </Field>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="email">
                      Email<span className="text-primary">*</span>
                    </FieldLabel>
                    <Input
                      id="email"
                      data-field="email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@example.com"
                      className={fieldClass}
                      value={values.email}
                      onChange={(e) => set("email", e.target.value)}
                      {...errorProps("email")}
                    />
                    <FieldError id="email-error">{errors.email}</FieldError>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="phone">
                      Mobile Number<span className="text-primary">*</span>
                    </FieldLabel>
                    <Input
                      id="phone"
                      data-field="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder="10-digit mobile number"
                      className={fieldClass}
                      value={values.phone}
                      onChange={(e) => set("phone", e.target.value)}
                      {...errorProps("phone")}
                    />
                    <FieldError id="phone-error">{errors.phone}</FieldError>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="date_of_birth">
                      Date of Birth<span className="text-primary">*</span>
                    </FieldLabel>
                    <Input
                      id="date_of_birth"
                      data-field="date_of_birth"
                      type="date"
                      autoComplete="bday"
                      className={fieldClass}
                      value={values.date_of_birth}
                      onChange={(e) => set("date_of_birth", e.target.value)}
                      {...errorProps("date_of_birth")}
                    />
                    <FieldError id="date_of_birth-error">
                      {errors.date_of_birth}
                    </FieldError>
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="city">
                      City / Area<span className="text-primary">*</span>
                    </FieldLabel>
                    <Input
                      id="city"
                      data-field="city"
                      autoComplete="address-level2"
                      maxLength={120}
                      placeholder="e.g. Civil Lines, Yavatmal"
                      className={fieldClass}
                      value={values.city}
                      onChange={(e) => set("city", e.target.value)}
                      {...errorProps("city")}
                    />
                    <FieldError id="city-error">{errors.city}</FieldError>
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="occupation">
                    Occupation{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                  </FieldLabel>
                  <Input
                    id="occupation"
                    data-field="occupation"
                    maxLength={120}
                    autoComplete="organization-title"
                    placeholder="Student, nurse, engineer…"
                    className={fieldClass}
                    value={values.occupation}
                    onChange={(e) => set("occupation", e.target.value)}
                    {...errorProps("occupation")}
                  />
                  <FieldError id="occupation-error">
                    {errors.occupation}
                  </FieldError>
                </Field>
              </FieldGroup>
            </FieldSet>

            <FieldSet
              aria-describedby={
                errors.interests ? "interests-error" : undefined
              }
            >
              <FieldLegend>
                How would you like to help?
                <span className="text-primary">*</span>
              </FieldLegend>
              <FieldDescription>Choose one or more.</FieldDescription>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {VOLUNTEER_INTERESTS.map((interest, index) => {
                  const id = `interest-${interest.value}`
                  return (
                    <label
                      key={interest.value}
                      htmlFor={id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border bg-secondary/60 px-3.5 py-3 text-sm has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5"
                    >
                      <Checkbox
                        id={id}
                        data-field={index === 0 ? "interests" : undefined}
                        checked={values.interests.includes(interest.value)}
                        onCheckedChange={(c) =>
                          toggleInterest(interest.value, c === true)
                        }
                      />
                      {interest.label}
                    </label>
                  )
                })}
              </div>
              <FieldError id="interests-error">{errors.interests}</FieldError>
            </FieldSet>

            <FieldSet
              aria-describedby={
                errors.availability ? "availability-error" : undefined
              }
            >
              <FieldLegend>
                When are you available?<span className="text-primary">*</span>
              </FieldLegend>
              <RadioGroup
                value={values.availability}
                onValueChange={(v) => set("availability", v)}
                className="grid gap-2.5 sm:grid-cols-2"
              >
                {VOLUNTEER_AVAILABILITY.map((option, index) => {
                  const id = `availability-${option.value}`
                  return (
                    <label
                      key={option.value}
                      htmlFor={id}
                      className="flex cursor-pointer items-center gap-3 rounded-lg border bg-secondary/60 px-3.5 py-3 text-sm has-data-[state=checked]:border-primary has-data-[state=checked]:bg-primary/5"
                    >
                      <RadioGroupItem
                        id={id}
                        value={option.value}
                        data-field={index === 0 ? "availability" : undefined}
                      />
                      {option.label}
                    </label>
                  )
                })}
              </RadioGroup>
              <FieldError id="availability-error">
                {errors.availability}
              </FieldError>
            </FieldSet>

            <Field>
              <FieldLabel htmlFor="motivation">
                Why do you want to volunteer?
                <span className="text-primary">*</span>
              </FieldLabel>
              <Textarea
                id="motivation"
                data-field="motivation"
                rows={5}
                maxLength={MOTIVATION_MAX}
                placeholder="Tell us a little about yourself and any past volunteering experience."
                className="min-h-32 bg-secondary px-3.5 py-3 md:text-base"
                value={values.motivation}
                onChange={(e) => set("motivation", e.target.value)}
                {...errorProps("motivation")}
              />
              <div className="flex justify-between gap-3">
                <FieldError id="motivation-error">
                  {errors.motivation}
                </FieldError>
                <span className="ml-auto text-xs text-muted-foreground">
                  {values.motivation.length}/{MOTIVATION_MAX}
                </span>
              </div>
            </Field>

            <Field>
              <label
                htmlFor="consent"
                className="flex cursor-pointer items-start gap-3 text-sm"
              >
                <Checkbox
                  id="consent"
                  data-field="consent"
                  className="mt-0.5"
                  checked={values.consent}
                  onCheckedChange={(c) => set("consent", c === true)}
                  aria-labelledby="consent-label"
                  {...errorProps("consent")}
                />
                <span id="consent-label">
                  I agree that Dhairya Social Welfare Foundation may contact me
                  about volunteering and keep these details as described in the{" "}
                  <Link
                    href="/privacy-policy"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
              <FieldError id="consent-error">{errors.consent}</FieldError>
            </Field>

            <TurnstileWidget
              key={widgetKey}
              onToken={setToken}
              onExpire={() => setToken(null)}
              onError={() => setToken(null)}
              className="min-h-[65px]"
            />

            {formError ? (
              <Alert variant="destructive" role="alert" className="px-4 py-3">
                <AlertTitle>{formError}</AlertTitle>
              </Alert>
            ) : null}

            <div className="border-t pt-6 sm:flex sm:justify-end">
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
                {pending ? "Sending…" : "Submit Application"}
              </Button>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
