"use client"

import * as React from "react"
import Link from "next/link"
import { IconCircleCheckFilled, IconMail, IconSend } from "@tabler/icons-react"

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

import {
  MOTIVATION_MAX,
  VOLUNTEER_AVAILABILITY,
  VOLUNTEER_INTERESTS,
  validateVolunteerForm,
  type VolunteerErrors,
  type VolunteerField,
  type VolunteerFormValues,
  type VolunteerInterest,
} from "@/lib/volunteer-content"

const fieldClass = "h-11 bg-secondary px-3.5 md:text-base"

const EMPTY: VolunteerFormValues = {
  fullName: "",
  email: "",
  phone: "",
  dateOfBirth: "",
  city: "",
  occupation: "",
  interests: [],
  availability: "",
  motivation: "",
  consent: false,
}

const FIELD_ORDER: VolunteerField[] = [
  "fullName",
  "email",
  "phone",
  "dateOfBirth",
  "city",
  "interests",
  "availability",
  "motivation",
  "consent",
]

export function VolunteerForm() {
  const [values, setValues] = React.useState<VolunteerFormValues>(EMPTY)
  const [errors, setErrors] = React.useState<VolunteerErrors>({})
  const [submittedEmail, setSubmittedEmail] = React.useState<string | null>(
    null
  )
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

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = validateVolunteerForm(values)
    setErrors(next)

    const first = FIELD_ORDER.find((f) => next[f])
    if (first) {
      formRef.current
        ?.querySelector<HTMLElement>(`[data-field="${first}"]`)
        ?.focus()
      return
    }

    // TODO(data): submit to the volunteer application Edge Function
    // (Turnstile + rate limit) once the backend exists.
    setSubmittedEmail(values.email.trim())
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const errorProps = (name: VolunteerField) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  if (submittedEmail) {
    return (
      <Card className="border-0 ring-1 ring-foreground/10">
        <CardContent className="grid justify-items-center gap-4 py-10 text-center">
          <IconCircleCheckFilled className="size-14 text-success" aria-hidden />
          <h2 className="text-2xl font-semibold">Application received</h2>
          <p className="max-w-md text-muted-foreground">
            Thank you for offering your time. Our team will review your
            application and may call you. Once it is approved, your volunteer
            certificate will be sent to{" "}
            <span className="font-medium text-foreground">
              {submittedEmail}
            </span>
            .
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button asChild size="lg">
              <Link href="/">Back to Home</Link>
            </Button>
            <Button
              size="lg"
              variant="outline"
              onClick={() => {
                setValues(EMPTY)
                setSubmittedEmail(null)
              }}
            >
              Submit another application
            </Button>
          </div>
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
        >
          <FieldGroup className="gap-6">
            <FieldSet>
              <FieldLegend>Your details</FieldLegend>
              <FieldGroup className="gap-5">
                <Field>
                  <FieldLabel htmlFor="fullName">
                    Full Name<span className="text-primary">*</span>
                  </FieldLabel>
                  <Input
                    id="fullName"
                    data-field="fullName"
                    autoComplete="name"
                    placeholder="As it should appear on your certificate"
                    className={fieldClass}
                    value={values.fullName}
                    onChange={(e) => set("fullName", e.target.value)}
                    {...errorProps("fullName")}
                  />
                  <FieldError id="fullName-error">{errors.fullName}</FieldError>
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
                    <FieldLabel htmlFor="dateOfBirth">
                      Date of Birth<span className="text-primary">*</span>
                    </FieldLabel>
                    <Input
                      id="dateOfBirth"
                      data-field="dateOfBirth"
                      type="date"
                      autoComplete="bday"
                      className={fieldClass}
                      value={values.dateOfBirth}
                      onChange={(e) => set("dateOfBirth", e.target.value)}
                      {...errorProps("dateOfBirth")}
                    />
                    <FieldError id="dateOfBirth-error">
                      {errors.dateOfBirth}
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
                      placeholder="e.g. Andheri, Mumbai"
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
                    autoComplete="organization-title"
                    placeholder="Student, nurse, engineer…"
                    className={fieldClass}
                    value={values.occupation}
                    onChange={(e) => set("occupation", e.target.value)}
                  />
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
                  I agree that Dhairya Foundation may contact me about
                  volunteering and keep these details as described in the{" "}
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

            <div className="grid gap-3 border-t pt-6 sm:flex sm:items-center sm:justify-between">
              <p className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                <IconMail className="size-4 shrink-0" aria-hidden />
                Your certificate is emailed after approval.
              </p>
              <Button type="submit" size="lg" className="h-11 px-6">
                <IconSend aria-hidden />
                Submit Application
              </Button>
            </div>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  )
}
