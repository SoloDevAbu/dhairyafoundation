"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconArrowLeft,
  IconArrowRight,
  IconCircleCheckFilled,
  IconDropletFilled,
  IconEye,
  IconEyeOff,
  IconInfoCircle,
  IconMessage2,
  IconPhone,
} from "@tabler/icons-react"
import { REGEXP_ONLY_DIGITS } from "input-otp"

import {
  DONOR_BLOOD_GROUPS,
  DONOR_GENDERS,
  DONOR_HEALTH_DECLARATIONS,
  DONOR_MAX_AGE,
  DONOR_MIN_AGE,
  DONOR_MIN_WEIGHT_KG,
} from "@workspace/shared/constants"
import {
  localIsoDate,
  OTP_LENGTH,
  OTP_RESEND_SECONDS,
  otpRequestSchema,
  otpVerifySchema,
  signupBloodCitySchema,
  signupConsentSchema,
  signupEligibilitySchema,
  signupIdentitySchema,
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
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/input-otp"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { cn } from "@workspace/ui/lib/utils"

import { SITE } from "@/lib/site-content"

import { SignupStepper } from "./signup-stepper"

const STEPS = [
  { label: "Identity", title: "Account & Phone Verification" },
  { label: "Blood & City", title: "Blood Group & Location" },
  { label: "Eligibility", title: "Donor Eligibility" },
  { label: "SMS Consent", title: "SMS Alert Consent" },
  { label: "Donor Card", title: "Your Donor Card" },
] as const

const STEP_HEADINGS = [
  "Step 1: Personal Identity & OTP",
  "Step 2: Blood Group & City",
  "Step 3: Eligibility Check",
  "Step 4: SMS Alert Consent",
  "Your Donor Card",
]

const STEP_SCHEMAS = [
  signupIdentitySchema,
  signupBloodCitySchema,
  signupEligibilitySchema,
  signupConsentSchema,
] as const

/** Checkbox fields per step; unticked boxes are missing from FormData. */
const STEP_CHECKBOXES: readonly (readonly string[])[] = [
  [],
  [],
  DONOR_HEALTH_DECLARATIONS.map(({ name }) => name),
  ["smsAlerts", "whatsappUpdates", "terms"],
]

const LAST_STEP = STEP_SCHEMAS.length - 1

type Values = Record<string, string>
type Errors = Record<string, string>

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"
const selectClass =
  "w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"
const tileClass =
  "flex cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 text-sm font-medium transition-colors hover:bg-secondary has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-container has-[[data-state=checked]]:text-primary"
const helplineHref = `tel:${SITE.helpline.replaceAll("-", "")}`

const bloodGroupLabel = (group: string) =>
  group === "unknown" ? "Not sure" : group.replace("-", "−")

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function SignupForm() {
  const [step, setStep] = React.useState(0)
  const [values, setValues] = React.useState<Values>({})
  const [errors, setErrors] = React.useState<Errors>({})
  const [phone, setPhone] = React.useState("")
  const [otp, setOtp] = React.useState("")
  const [otpSentTo, setOtpSentTo] = React.useState<string | null>(null)
  const [verifiedPhone, setVerifiedPhone] = React.useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = React.useState(0)
  const [showPassword, setShowPassword] = React.useState(false)
  const formRef = React.useRef<HTMLFormElement>(null)
  const headingRef = React.useRef<HTMLHeadingElement>(null)

  React.useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  const parsedPhone = otpRequestSchema.safeParse({ phone })
  const isVerified =
    parsedPhone.success && parsedPhone.data.phone === verifiedPhone

  function sendOtp() {
    if (!parsedPhone.success) {
      setErrors({ phone: parsedPhone.error.issues[0]?.message ?? "" })
      return
    }
    setErrors({})
    // TODO(auth): supabase.auth.signInWithOtp({ phone: `+91${parsedPhone.data.phone}` })
    setOtpSentTo(parsedPhone.data.phone)
    setOtp("")
    setSecondsLeft(OTP_RESEND_SECONDS)
  }

  function confirmOtp() {
    const result = otpVerifySchema.safeParse({ phone, otp })
    if (!result.success) {
      setErrors({ otp: result.error.issues[0]?.message ?? "" })
      return
    }
    // TODO(auth): supabase.auth.verifyOtp({ phone, token: otp, type: "sms" });
    // until then any well-formed code is accepted so the flow can be tried.
    setErrors({})
    setVerifiedPhone(result.data.phone)
    setOtpSentTo(null)
    setSecondsLeft(0)
  }

  /** Current step's raw fields; checkboxes that are off are left out. */
  function readForm(): Values {
    if (!formRef.current) return {}
    const raw: Values = {}
    for (const [key, value] of new FormData(formRef.current)) {
      if (typeof value === "string") raw[key] = value
    }
    return raw
  }

  /** Merge this step's fields, so unticked checkboxes stay unticked. */
  function save(raw: Values) {
    setValues((previous) => {
      const next = { ...previous }
      for (const name of STEP_CHECKBOXES[step] ?? []) delete next[name]
      return { ...next, ...raw }
    })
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
    if (step <= LAST_STEP) save(readForm())
    goTo(index)
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const raw = readForm()
    const schema = STEP_SCHEMAS[step]
    if (!schema) return

    const input: Record<string, unknown> = { ...raw }
    for (const name of STEP_CHECKBOXES[step] ?? []) {
      input[name] = raw[name] === "on"
    }

    const result = schema.safeParse(input)
    const next: Errors = {}
    if (!result.success) {
      for (const issue of result.error.issues) {
        next[String(issue.path[0])] ??= issue.message
      }
    }
    if (step === 0 && !next.phone && !isVerified) {
      next.phone = "Verify your mobile number with the OTP before continuing."
    }
    setErrors(next)
    const firstError = Object.keys(next)[0]
    if (firstError) {
      formRef.current
        ?.querySelector<HTMLElement>(`[name="${firstError}"], #${firstError}`)
        ?.focus()
      return
    }

    // TODO(auth): on the last step, create the Supabase user and donor row.
    save(raw)
    goTo(step + 1)
  }

  const invalid = (name: string) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  const error = (name: string) => (
    <FieldError id={`${name}-error`}>{errors[name]}</FieldError>
  )

  const checkbox = (name: string, label: React.ReactNode, boxed = true) => (
    <Field
      key={name}
      orientation="horizontal"
      className={cn("items-start", boxed && "rounded-lg border bg-card p-4")}
    >
      <Checkbox
        id={name}
        name={name}
        defaultChecked={values[name] === "on"}
        className="mt-0.5 size-5"
        {...invalid(name)}
      />
      <div className="grid gap-1.5">
        <FieldLabel htmlFor={name} className="leading-snug font-normal">
          {label}
        </FieldLabel>
        {error(name)}
      </div>
    </Field>
  )

  const today = localIsoDate()
  const countdown = `00:${String(secondsLeft).padStart(2, "0")}`

  return (
    <div className="grid gap-6">
      <SignupStepper steps={STEPS} current={step} onSelect={handleBack} />

      <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
        <CardHeader>
          <CardTitle className="text-xl font-bold sm:text-2xl">
            <h2 ref={headingRef} tabIndex={-1} className="outline-none">
              {STEP_HEADINGS[step]}
            </h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {step > LAST_STEP ? (
            <DonorCard
              values={values}
              phone={verifiedPhone ?? ""}
              onEdit={() => goTo(0)}
            />
          ) : (
            <form
              key={step}
              ref={formRef}
              noValidate
              onSubmit={handleSubmit}
              aria-label={STEP_HEADINGS[step]}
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

                    <Field>
                      <FieldLabel htmlFor="phone">
                        Mobile Number (+91)
                        <Required />
                      </FieldLabel>
                      <div className="flex gap-2">
                        <span className="grid h-11 shrink-0 place-items-center rounded-lg border bg-secondary px-3 text-sm font-medium">
                          +91
                        </span>
                        <Input
                          id="phone"
                          name="phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          placeholder="98220 55443"
                          value={phone}
                          onChange={(event) => setPhone(event.target.value)}
                          className={cn(inputClass, "min-w-0 font-mono")}
                          {...invalid("phone")}
                        />
                        {isVerified ? (
                          <span className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-success/10 px-3 text-sm font-semibold text-success">
                            <IconCircleCheckFilled
                              className="size-4"
                              aria-hidden
                            />
                            Verified
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            onClick={sendOtp}
                            disabled={secondsLeft > 0}
                            className="h-11 shrink-0 bg-primary-container px-3 font-semibold text-primary hover:bg-primary-container/70"
                          >
                            {otpSentTo ? "Resend" : "Verify OTP"}
                          </Button>
                        )}
                      </div>
                      {error("phone")}
                    </Field>

                    {otpSentTo && !isVerified ? (
                      <Field className="rounded-xl border bg-secondary/50 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <FieldLabel htmlFor="otp">
                            Enter {OTP_LENGTH}-Digit OTP
                          </FieldLabel>
                          <span
                            aria-live="polite"
                            className="font-mono text-xs text-muted-foreground"
                          >
                            {secondsLeft > 0
                              ? `Resend in ${countdown}`
                              : "You can resend now"}
                          </span>
                        </div>
                        <FieldDescription>
                          Sent to +91 {otpSentTo}
                        </FieldDescription>
                        <div className="flex gap-2">
                          <InputOTP
                            id="otp"
                            maxLength={OTP_LENGTH}
                            pattern={REGEXP_ONLY_DIGITS}
                            value={otp}
                            onChange={setOtp}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter") return
                              event.preventDefault()
                              confirmOtp()
                            }}
                            containerClassName="min-w-0 flex-1"
                            {...invalid("otp")}
                          >
                            <InputOTPGroup className="grid w-full grid-cols-6 gap-1.5">
                              {Array.from(
                                { length: OTP_LENGTH },
                                (_, index) => (
                                  <InputOTPSlot
                                    key={index}
                                    index={index}
                                    aria-invalid={errors.otp ? true : undefined}
                                    className="h-11 w-full rounded-lg border bg-card text-base font-semibold first:rounded-lg last:rounded-lg"
                                  />
                                )
                              )}
                            </InputOTPGroup>
                          </InputOTP>
                          <Button
                            type="button"
                            size="lg"
                            onClick={confirmOtp}
                            className="h-11 shrink-0 px-4"
                          >
                            Confirm
                          </Button>
                        </div>
                        {error("otp")}
                      </Field>
                    ) : null}

                    <Field>
                      <FieldLabel htmlFor="email">
                        Email Address
                        <Required />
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

                    <Field>
                      <FieldLabel htmlFor="password">
                        Create Password
                        <Required />
                      </FieldLabel>
                      <div className="relative">
                        <Input
                          id="password"
                          name="password"
                          type={showPassword ? "text" : "password"}
                          autoComplete="new-password"
                          defaultValue={values.password}
                          className={cn(inputClass, "pr-11")}
                          {...invalid("password")}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setShowPassword((show) => !show)}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          aria-pressed={showPassword}
                          className="absolute top-1/2 right-1 -translate-y-1/2"
                        >
                          {showPassword ? <IconEyeOff /> : <IconEye />}
                        </Button>
                      </div>
                      <FieldDescription>
                        At least 8 characters. You can also sign in with a
                        mobile OTP.
                      </FieldDescription>
                      {error("password")}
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
                    <p className="text-sm text-muted-foreground">
                      We only alert you about requests near this area.
                    </p>
                  </>
                ) : null}

                {step === 2 ? (
                  <>
                    <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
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
                          className={inputClass}
                          {...invalid("dateOfBirth")}
                        />
                        {error("dateOfBirth")}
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
                        {error("weightKg")}
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="lastDonationDate">
                          Last Donation
                          <span className="font-normal text-muted-foreground">
                            (optional)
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
                        {error("lastDonationDate")}
                      </Field>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Donors are {DONOR_MIN_AGE}–{DONOR_MAX_AGE} years old and
                      weigh at least {DONOR_MIN_WEIGHT_KG} kg. Tick each
                      statement that is true for you today.
                    </p>
                    {DONOR_HEALTH_DECLARATIONS.map(({ name, label }) =>
                      checkbox(name, label)
                    )}
                    <Alert className="border-primary/20 bg-secondary px-4 py-3">
                      <IconInfoCircle className="text-primary" aria-hidden />
                      <AlertDescription>
                        Can&apos;t tick one? You may still donate later. Call{" "}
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
                    <figure className="rounded-xl bg-charcoal p-4 text-charcoal-foreground">
                      <figcaption className="flex items-center gap-2 text-xs font-semibold text-charcoal-foreground/70">
                        <IconMessage2 className="size-4" aria-hidden />
                        Example SMS alert
                      </figcaption>
                      <p className="mt-2 rounded-lg rounded-tl-none bg-white/10 p-3 font-mono text-sm leading-relaxed">
                        DHAIRYA:{" "}
                        {values.bloodGroup && values.bloodGroup !== "unknown"
                          ? bloodGroupLabel(values.bloodGroup)
                          : "B+"}{" "}
                        blood needed urgently near {values.area || "your area"}.
                        Reply YES if you can donate today.
                      </p>
                    </figure>
                    {checkbox(
                      "smsAlerts",
                      <>
                        <span className="block font-medium">
                          Send me SMS alerts when someone nearby needs my blood
                          group
                          <Required />
                        </span>
                        <span className="mt-1 block text-muted-foreground">
                          Usually only a few a month. Reply STOP anytime to
                          pause.
                        </span>
                      </>
                    )}
                    {checkbox(
                      "whatsappUpdates",
                      <>
                        <span className="block font-medium">
                          Also send camp updates on WhatsApp
                        </span>
                        <span className="mt-1 block text-muted-foreground">
                          Optional.
                        </span>
                      </>
                    )}
                    {checkbox(
                      "terms",
                      <>
                        I agree that {SITE.legalName} may contact me about blood
                        donation. My details are never shared without my
                        consent.
                        <Required />
                      </>,
                      false
                    )}
                  </>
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
                  >
                    {step < LAST_STEP
                      ? `Continue to Step ${step + 2}`
                      : "Create My Account"}
                    {step < LAST_STEP ? <IconArrowRight aria-hidden /> : null}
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

function DonorCard({
  values,
  phone,
  onEdit,
}: {
  values: Values
  phone: string
  onEdit: () => void
}) {
  const rows = [
    ["Mobile", `+91 ${phone.slice(0, 2)}••••••${phone.slice(-2)}`],
    ["Location", `${values.area}, ${values.city}`],
    ["SMS Alerts", "On"],
  ]

  return (
    <div className="grid gap-6">
      <article
        aria-label="Donor card preview"
        className="relative isolate overflow-hidden rounded-2xl bg-charcoal p-5 text-charcoal-foreground shadow-lg sm:p-6"
      >
        <span
          aria-hidden
          className="absolute -top-16 -right-16 -z-10 size-48 rounded-full bg-primary/30"
        />
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-lg bg-primary text-primary-foreground">
              <IconDropletFilled className="size-5" aria-hidden />
            </span>
            <span>
              <span className="block text-sm font-semibold">{SITE.name}</span>
              <span className="block text-xs text-charcoal-foreground/70">
                Voluntary Blood Donor
              </span>
            </span>
          </div>
          <span className="grid size-16 shrink-0 place-items-center rounded-xl bg-primary text-2xl font-bold text-primary-foreground">
            {values.bloodGroup === "unknown"
              ? "?"
              : bloodGroupLabel(values.bloodGroup ?? "")}
          </span>
        </div>
        <p className="mt-6 text-2xl font-bold tracking-tight">
          {values.fullName}
        </p>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-charcoal-foreground/60">{label}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      </article>

      <Alert variant="destructive" className="px-4 py-4">
        <IconInfoCircle aria-hidden />
        <AlertTitle className="font-semibold">
          Online sign-up is not connected yet. Your account was not created.
        </AlertTitle>
        <AlertDescription className="text-foreground">
          <p>
            Call the 24/7 desk and a coordinator will add you to the donor list
            and turn on SMS alerts.
          </p>
          <Button asChild size="lg" className="mt-1 h-11">
            <a href={helplineHref} className="no-underline!">
              <IconPhone aria-hidden />
              Call {SITE.helpline}
            </a>
          </Button>
        </AlertDescription>
      </Alert>

      <div className="flex flex-col gap-3 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11"
          onClick={onEdit}
        >
          <IconArrowLeft aria-hidden />
          Edit My Details
        </Button>
        <Button asChild variant="ghost" size="lg" className="h-11">
          <Link href="/">Back to Home</Link>
        </Button>
      </div>
    </div>
  )
}
