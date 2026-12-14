"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconArrowLeft,
  IconArrowRight,
  IconCircleCheck,
  IconInfoCircle,
  IconLoader2,
  IconPhone,
} from "@tabler/icons-react"

import {
  DONATION_PREFERENCE_LABELS,
  DONATION_PREFERENCES,
  DONATION_TIME_SLOT_LABELS,
  DONATION_TIME_SLOTS,
  DONOR_BLOOD_GROUPS,
  DONOR_GENDERS,
  DONOR_HEALTH_DECLARATIONS,
  DONOR_MIN_WEIGHT_KG,
} from "@workspace/shared/constants"
import { publicBloodDonorRegisterSchema } from "@workspace/shared"
import {
  ageOn,
  donorBloodSchema,
  donorHealthSchema,
  donorPersonalSchema,
  donorScheduleSchema,
  localIsoDate,
  nextEligibleDonationDate,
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
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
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
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { Separator } from "@workspace/ui/components/separator"
import { cn } from "@workspace/ui/lib/utils"

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import {
  getBrowserAccessToken,
  issuesToFieldErrors,
  publicFormError,
} from "@/lib/api/public-form"
import { SITE } from "@/lib/site-content"

import { DonorStepper } from "./donor-stepper"

const STEPS = ["Personal", "Blood", "Health", "Schedule", "Confirmed"] as const

const STEP_TITLES = [
  "Step 1: Personal Details",
  "Step 2: Blood & Location",
  "Step 3: Health Declaration",
  "Step 4: Donation Schedule",
  "Registration Summary",
]

const STEP_SCHEMAS = [
  donorPersonalSchema,
  donorBloodSchema,
  donorHealthSchema,
  donorScheduleSchema,
] as const

const NEXT_LABELS = [
  "Continue to Blood Details",
  "Continue to Health Check",
  "Continue to Schedule",
  "Submit Registration",
]

type Values = Record<string, string>
type Errors = Record<string, string>

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"
const selectClass =
  "w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"
const tileClass =
  "flex cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 text-sm font-medium transition-colors hover:bg-secondary has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-container has-[[data-state=checked]]:text-primary"
const helplineHref = SITE.helplineHref

const bloodGroupLabel = (group: string) =>
  group === "unknown" ? "Not sure" : group.replace("-", "−")

const formatDate = (iso?: string) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—"

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function DonorRegistrationForm() {
  const [step, setStep] = React.useState(0)
  const [values, setValues] = React.useState<Values>({})
  const [errors, setErrors] = React.useState<Errors>({})
  const [dateOfBirth, setDateOfBirth] = React.useState("")
  const [pending, setPending] = React.useState(false)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)
  const [created, setCreated] = React.useState(true)
  const formRef = React.useRef<HTMLFormElement>(null)
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const isDone = step === STEPS.length - 1

  /** Current step's raw fields; checkboxes that are off are left out. */
  function readForm(): Values {
    if (!formRef.current) return {}
    const data = new FormData(formRef.current)
    const raw: Values = {}
    for (const [key, value] of data) {
      if (typeof value === "string") raw[key] = value
    }
    return raw
  }

  function goTo(index: number) {
    setErrors({})
    setStep(index)
    requestAnimationFrame(() => {
      headingRef.current?.focus()
      headingRef.current?.scrollIntoView({ block: "center" })
    })
  }

  function handleBack(index: number) {
    if (index >= step) return
    setValues((previous) => ({ ...withoutStepFields(previous), ...readForm() }))
    goTo(index)
  }

  /** Drop checkbox values of the current step so unticking them sticks. */
  function withoutStepFields(previous: Values): Values {
    const next = { ...previous }
    if (step === 2) {
      for (const { name } of DONOR_HEALTH_DECLARATIONS) delete next[name]
    }
    if (step === 3) delete next.consent
    return next
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const raw = readForm()
    const schema = STEP_SCHEMAS[step]
    if (!schema) return

    const input: Record<string, unknown> = { ...raw }
    if (step === 2) {
      for (const { name } of DONOR_HEALTH_DECLARATIONS) {
        input[name] = raw[name] === "on"
      }
    }
    if (step === 3) input.consent = raw.consent === "on"

    const result = schema.safeParse(input)
    const next: Errors = {}
    if (!result.success) {
      for (const issue of result.error.issues) {
        const key = String(issue.path[0])
        next[key] ??= issue.message
      }
    } else if (step === 1 && raw.bloodGroup === "unknown") {
      next.bloodGroup =
        "We need your blood group to alert you for matching requests. Get it checked at any blood bank or one of our camps, then register."
    } else if (step === 1 && raw.lastDonationDate) {
      const gender = values.gender as (typeof DONOR_GENDERS)[number]
      const eligibleFrom = nextEligibleDonationDate(
        raw.lastDonationDate,
        gender
      )
      if (eligibleFrom > localIsoDate()) {
        next.lastDonationDate = `You can donate again from ${formatDate(eligibleFrom)}. Please register closer to that date.`
      }
    }

    setErrors(next)
    const firstError = Object.keys(next)[0]
    if (firstError) {
      formRef.current
        ?.querySelector<HTMLElement>(`[name="${firstError}"], #${firstError}`)
        ?.focus()
      return
    }

    const merged = { ...withoutStepFields(values), ...raw }
    setValues(merged)
    if (step === 3) {
      await register(merged)
      return
    }
    goTo(step + 1)
  }

  /** Last step: send the registration to `public-blood-donor-register`. */
  async function register(all: Values) {
    const payload = publicBloodDonorRegisterSchema.safeParse({
      full_name: all.fullName,
      phone: all.phone,
      email: all.email || null,
      blood_group: all.bloodGroup,
      age: all.dateOfBirth ? ageOn(all.dateOfBirth) : null,
      city_area: [all.area, all.city].filter(Boolean).join(", "),
      last_donated_on: all.lastDonationDate || null,
      is_available: true,
      notes: donorNotes(all),
    })
    if (!payload.success) {
      const first = Object.values(
        issuesToFieldErrors<string>(payload.error.issues)
      )[0]
      setErrors({ _root: first ?? "Please check your details." })
      return
    }
    if (!token) {
      setErrors({
        _root: "Please wait a moment for the security check to finish.",
      })
      return
    }

    setPending(true)
    const response = await callEdgeFunction<{ created: boolean }>(
      "public-blood-donor-register",
      {
        body: payload.data,
        turnstileToken: token,
        accessToken: await getBrowserAccessToken(),
      }
    )
    setPending(false)
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (!response.ok) {
      setErrors({ _root: publicFormError(response) })
      return
    }
    setCreated(response.data.created)
    goTo(step + 1)
  }

  const invalid = (name: string) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  const error = (name: string) => (
    <FieldError id={`${name}-error`}>{errors[name]}</FieldError>
  )

  const dob = dateOfBirth || values.dateOfBirth || ""
  const age = dob ? ageOn(dob) : Number.NaN
  const today = localIsoDate()

  return (
    <div className="grid gap-6">
      <DonorStepper
        steps={STEPS}
        current={step}
        onSelect={handleBack}
        locked={isDone}
      />

      <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <CardTitle className="text-xl font-bold sm:text-2xl">
            <h2 ref={headingRef} tabIndex={-1} className="outline-none">
              {STEP_TITLES[step]}
            </h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isDone ? (
            <RegistrationSummary
              values={values}
              created={created}
              onEdit={() => goTo(0)}
            />
          ) : (
            <form
              key={step}
              ref={formRef}
              noValidate
              onSubmit={handleSubmit}
              aria-label={STEP_TITLES[step]}
            >
              <FieldGroup className="gap-5">
                {step === 0 ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor="fullName">
                        Full Name
                        <Required />
                      </FieldLabel>
                      <Input
                        id="fullName"
                        name="fullName"
                        autoComplete="name"
                        placeholder="e.g. Rohan Kulkarni"
                        defaultValue={values.fullName}
                        className={inputClass}
                        {...invalid("fullName")}
                      />
                      {error("fullName")}
                    </Field>

                    <div className="grid grid-cols-2 gap-4">
                      <Field>
                        <FieldLabel htmlFor="age">Age</FieldLabel>
                        <Input
                          id="age"
                          readOnly
                          tabIndex={-1}
                          value={Number.isNaN(age) ? "" : age}
                          placeholder="Auto"
                          className={cn(inputClass, "text-muted-foreground")}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="gender">
                          Gender
                          <Required />
                        </FieldLabel>
                        <NativeSelect
                          id="gender"
                          name="gender"
                          defaultValue={values.gender ?? ""}
                          className={selectClass}
                          {...invalid("gender")}
                        >
                          <NativeSelectOption value="" disabled>
                            Select
                          </NativeSelectOption>
                          {DONOR_GENDERS.map((gender) => (
                            <NativeSelectOption key={gender} value={gender}>
                              {gender}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        {error("gender")}
                      </Field>
                    </div>

                    <Field>
                      <FieldLabel htmlFor="dateOfBirth">
                        Date of Birth
                        <Required />
                      </FieldLabel>
                      <Input
                        id="dateOfBirth"
                        name="dateOfBirth"
                        type="date"
                        autoComplete="bday"
                        max={today}
                        defaultValue={values.dateOfBirth}
                        onChange={(event) => setDateOfBirth(event.target.value)}
                        className={inputClass}
                        {...invalid("dateOfBirth")}
                      />
                      {error("dateOfBirth")}
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="phone">
                        Mobile Number (+91)
                        <Required />
                      </FieldLabel>
                      <Input
                        id="phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        placeholder="98450 11223"
                        defaultValue={values.phone}
                        className={cn(inputClass, "font-mono")}
                        {...invalid("phone")}
                      />
                      {error("phone")}
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="email">
                        Email Address
                        <span className="font-normal text-muted-foreground">
                          (optional)
                        </span>
                      </FieldLabel>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        autoComplete="email"
                        placeholder="you@example.in"
                        defaultValue={values.email}
                        className={inputClass}
                        {...invalid("email")}
                      />
                      {error("email")}
                    </Field>
                  </>
                ) : null}

                {step === 1 ? (
                  <>
                    <Field>
                      <FieldLabel id="bloodGroup-label">
                        Blood Group
                        <Required />
                      </FieldLabel>
                      <RadioGroup
                        name="bloodGroup"
                        defaultValue={values.bloodGroup}
                        aria-labelledby="bloodGroup-label"
                        className="grid grid-cols-3 gap-3 sm:grid-cols-5"
                        {...invalid("bloodGroup")}
                      >
                        {DONOR_BLOOD_GROUPS.map((group) => (
                          <label
                            key={group}
                            htmlFor={`bloodGroup-${group}`}
                            className={cn(tileClass, "h-11 justify-center")}
                          >
                            <RadioGroupItem
                              id={`bloodGroup-${group}`}
                              value={group}
                            />
                            {bloodGroupLabel(group)}
                          </label>
                        ))}
                      </RadioGroup>
                      <FieldDescription>
                        Not sure? We test your group free at your first
                        donation.
                      </FieldDescription>
                      {error("bloodGroup")}
                    </Field>

                    <Field>
                      <FieldLabel htmlFor="weightKg">
                        Weight (kg)
                        <Required />
                      </FieldLabel>
                      <Input
                        id="weightKg"
                        name="weightKg"
                        type="number"
                        inputMode="decimal"
                        min={DONOR_MIN_WEIGHT_KG}
                        placeholder="e.g. 68"
                        defaultValue={values.weightKg}
                        className={inputClass}
                        {...invalid("weightKg")}
                      />
                      <FieldDescription>
                        Minimum {DONOR_MIN_WEIGHT_KG} kg to donate safely.
                      </FieldDescription>
                      {error("weightKg")}
                    </Field>

                    <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
                      <Field>
                        <FieldLabel htmlFor="city">
                          City
                          <Required />
                        </FieldLabel>
                        <Input
                          id="city"
                          name="city"
                          autoComplete="address-level2"
                          placeholder="e.g. Yavatmal"
                          defaultValue={values.city}
                          className={inputClass}
                          {...invalid("city")}
                        />
                        {error("city")}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="area">
                          Area / Locality
                          <Required />
                        </FieldLabel>
                        <Input
                          id="area"
                          name="area"
                          placeholder="e.g. Civil Lines"
                          defaultValue={values.area}
                          className={inputClass}
                          {...invalid("area")}
                        />
                        {error("area")}
                      </Field>
                    </div>

                    <Field>
                      <FieldLabel htmlFor="lastDonationDate">
                        Last Blood Donation
                        <span className="font-normal text-muted-foreground">
                          (leave empty if never)
                        </span>
                      </FieldLabel>
                      <Input
                        id="lastDonationDate"
                        name="lastDonationDate"
                        type="date"
                        max={today}
                        defaultValue={values.lastDonationDate}
                        className={inputClass}
                        {...invalid("lastDonationDate")}
                      />
                      <FieldDescription>
                        Men can donate every 3 months, women every 4 months.
                      </FieldDescription>
                      {error("lastDonationDate")}
                    </Field>
                  </>
                ) : null}

                {step === 2 ? (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Tick each statement that is true for you. A doctor
                      re-checks your eligibility before every donation.{" "}
                      <Link
                        href="/donor-eligibility"
                        target="_blank"
                        className="font-medium text-primary underline"
                      >
                        See the full eligibility rules
                      </Link>
                      .
                    </p>
                    {DONOR_HEALTH_DECLARATIONS.map(({ name, label }) => (
                      <Field
                        key={name}
                        orientation="horizontal"
                        className="items-start rounded-lg border bg-card p-4"
                      >
                        <Checkbox
                          id={name}
                          name={name}
                          defaultChecked={values[name] === "on"}
                          className="mt-0.5 size-5"
                          {...invalid(name)}
                        />
                        <div className="grid gap-1.5">
                          <FieldLabel
                            htmlFor={name}
                            className="leading-snug font-normal"
                          >
                            {label}
                          </FieldLabel>
                          {error(name)}
                        </div>
                      </Field>
                    ))}
                    <Alert className="border-primary/20 bg-secondary px-4 py-3">
                      <IconInfoCircle className="text-primary" aria-hidden />
                      <AlertDescription>
                        Can&apos;t tick one of these? You may still be able to
                        donate later. Call{" "}
                        <a href={helplineHref} className="font-semibold">
                          {SITE.helpline}
                        </a>{" "}
                        and a coordinator will advise you.
                      </AlertDescription>
                    </Alert>
                  </>
                ) : null}

                {step === 3 ? (
                  <>
                    <Field>
                      <FieldLabel id="preference-label">
                        How would you like to donate?
                        <Required />
                      </FieldLabel>
                      <RadioGroup
                        name="preference"
                        defaultValue={values.preference ?? "camp"}
                        aria-labelledby="preference-label"
                        className="grid gap-3"
                        {...invalid("preference")}
                      >
                        {DONATION_PREFERENCES.map((preference) => {
                          const { label, description } =
                            DONATION_PREFERENCE_LABELS[preference]
                          return (
                            <label
                              key={preference}
                              htmlFor={`preference-${preference}`}
                              className={cn(tileClass, "items-start py-3.5")}
                            >
                              <RadioGroupItem
                                id={`preference-${preference}`}
                                value={preference}
                                className="mt-0.5"
                              />
                              <span>
                                <span className="block">{label}</span>
                                <span className="mt-0.5 block font-normal text-muted-foreground">
                                  {description}
                                </span>
                              </span>
                            </label>
                          )
                        })}
                      </RadioGroup>
                      {error("preference")}
                    </Field>

                    <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
                      <Field>
                        <FieldLabel htmlFor="preferredDate">
                          Preferred Date
                          <span className="font-normal text-muted-foreground">
                            (optional)
                          </span>
                        </FieldLabel>
                        <Input
                          id="preferredDate"
                          name="preferredDate"
                          type="date"
                          min={today}
                          defaultValue={values.preferredDate}
                          className={inputClass}
                          {...invalid("preferredDate")}
                        />
                        {error("preferredDate")}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="timeSlot">
                          Time Slot
                          <Required />
                        </FieldLabel>
                        <NativeSelect
                          id="timeSlot"
                          name="timeSlot"
                          defaultValue={values.timeSlot ?? ""}
                          className={selectClass}
                          {...invalid("timeSlot")}
                        >
                          <NativeSelectOption value="" disabled>
                            Select
                          </NativeSelectOption>
                          {DONATION_TIME_SLOTS.map((slot) => (
                            <NativeSelectOption key={slot} value={slot}>
                              {DONATION_TIME_SLOT_LABELS[slot]}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                        {error("timeSlot")}
                      </Field>
                    </div>

                    <Field orientation="horizontal" className="items-start">
                      <Checkbox
                        id="consent"
                        name="consent"
                        defaultChecked={values.consent === "on"}
                        className="mt-0.5 size-5"
                        {...invalid("consent")}
                      />
                      <div className="grid gap-1.5">
                        <FieldLabel
                          htmlFor="consent"
                          className="leading-snug font-normal"
                        >
                          I agree that {SITE.legalName} may call, SMS or
                          WhatsApp me about donation camps and patients who need
                          my blood group. My details are never shared without my
                          consent.
                        </FieldLabel>
                        {error("consent")}
                      </div>
                    </Field>
                  </>
                ) : null}

                {step === 3 ? (
                  <TurnstileWidget
                    key={widgetKey}
                    onToken={setToken}
                    onExpire={() => setToken(null)}
                    onError={() => setToken(null)}
                    className="min-h-[65px]"
                  />
                ) : null}

                {errors._root ? (
                  <Alert
                    variant="destructive"
                    role="alert"
                    className="px-4 py-3"
                  >
                    <AlertTitle>{errors._root}</AlertTitle>
                    <AlertDescription className="text-foreground">
                      You can also register by calling{" "}
                      <a href={helplineHref} className="font-semibold">
                        {SITE.helpline}
                      </a>
                      .
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div
                  className={cn(
                    "mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:items-center",
                    step === 0 ? "sm:justify-end" : "sm:justify-between"
                  )}
                >
                  {step > 0 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="h-12 px-5"
                      onClick={() => handleBack(step - 1)}
                    >
                      <IconArrowLeft aria-hidden />
                      Back
                    </Button>
                  ) : null}
                  <Button
                    type="submit"
                    size="lg"
                    className="h-12 px-6 text-base"
                    disabled={pending}
                  >
                    {pending ? (
                      <IconLoader2 className="animate-spin" aria-hidden />
                    ) : null}
                    {pending ? "Registering…" : NEXT_LABELS[step]}
                    {step < 3 ? <IconArrowRight aria-hidden /> : null}
                  </Button>
                </div>
              </FieldGroup>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/** Extra form answers the backend has no column for, kept in `notes`. */
function donorNotes(values: Values): string | null {
  const preference =
    DONATION_PREFERENCE_LABELS[
      values.preference as (typeof DONATION_PREFERENCES)[number]
    ]?.label
  const timeSlot =
    DONATION_TIME_SLOT_LABELS[
      values.timeSlot as (typeof DONATION_TIME_SLOTS)[number]
    ]
  const parts = [
    values.gender && `Gender: ${values.gender}`,
    values.weightKg && `Weight: ${values.weightKg} kg`,
    preference && `Prefers: ${preference}`,
    values.preferredDate && `Preferred date: ${values.preferredDate}`,
    timeSlot && `Slot: ${timeSlot}`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(" · ").slice(0, 500) : null
}

function RegistrationSummary({
  values,
  created,
  onEdit,
}: {
  values: Values
  created: boolean
  onEdit: () => void
}) {
  const preference =
    DONATION_PREFERENCE_LABELS[
      values.preference as (typeof DONATION_PREFERENCES)[number]
    ]?.label
  const timeSlot =
    DONATION_TIME_SLOT_LABELS[
      values.timeSlot as (typeof DONATION_TIME_SLOTS)[number]
    ]

  const rows = [
    ["Name", values.fullName],
    ["Gender", values.gender],
    ["Date of Birth", formatDate(values.dateOfBirth)],
    ["Mobile", `+91 ${values.phone}`],
    ["Email", values.email || "—"],
    ["Blood Group", bloodGroupLabel(values.bloodGroup ?? "")],
    ["Weight", `${values.weightKg} kg`],
    ["Location", `${values.area}, ${values.city}`],
    [
      "Last Donation",
      values.lastDonationDate ? formatDate(values.lastDonationDate) : "Never",
    ],
    ["Preference", preference],
    ["Preferred Date", formatDate(values.preferredDate)],
    ["Time Slot", timeSlot],
  ]

  return (
    <div className="grid gap-6">
      <Alert className="border-success/30 bg-success/10 px-4 py-3">
        <IconCircleCheck className="text-success" aria-hidden />
        <AlertTitle className="font-semibold">
          Thank you, {values.fullName?.split(" ")[0]}!{" "}
          {created
            ? "You are now registered as a blood donor."
            : "Your donor details are updated."}
        </AlertTitle>
        <AlertDescription>
          Our team verifies new donors and will call you to confirm your slot.
          When a patient near you needs your blood group, we may send you an
          alert.
        </AlertDescription>
      </Alert>

      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-0.5">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <Separator />

      <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <IconPhone className="size-4" aria-hidden />
        Questions? Call our 24/7 desk on
        <a href={helplineHref} className="font-semibold text-foreground">
          {SITE.helpline}
        </a>
      </p>

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 w-full sm:w-fit"
        onClick={onEdit}
      >
        <IconArrowLeft aria-hidden />
        Update My Details
      </Button>
    </div>
  )
}
