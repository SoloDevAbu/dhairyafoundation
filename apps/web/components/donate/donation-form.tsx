"use client"

import * as React from "react"
import {
  IconCurrencyRupee,
  IconHeartFilled,
  IconInfoCircle,
  IconLock,
  IconPhone,
  IconShieldCheck,
} from "@tabler/icons-react"

import {
  DONATION_CAUSE_LABELS,
  DONATION_CAUSES,
  DONATION_MIN_AMOUNT,
  DONATION_PRESET_AMOUNTS,
} from "@workspace/shared/constants"
import { donationSchema, type Donation } from "@workspace/shared/schemas"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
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
import { cn } from "@workspace/ui/lib/utils"

import { AMOUNT_IMPACT, PAYMENT_METHODS } from "@/lib/donate-content"
import { SITE } from "@/lib/site-content"

type Errors = Partial<Record<keyof Donation, string>>

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"

const formatInr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function DonationForm() {
  // A chosen preset, or what the donor typed in "Other amount" (digits only).
  // Kept apart so typing "500" stays in the box instead of jumping to the
  // ₹500 button.
  const [preset, setPreset] = React.useState<number | null>(1000)
  const [customAmount, setCustomAmount] = React.useState("")
  const amount = preset !== null ? String(preset) : customAmount
  const [wantsTaxReceipt, setWantsTaxReceipt] = React.useState(false)
  const [errors, setErrors] = React.useState<Errors>({})
  const [submitted, setSubmitted] = React.useState<Donation | null>(null)
  const resultRef = React.useRef<HTMLDivElement>(null)

  const amountNumber = Number(amount)
  const isPreset = preset !== null
  const amountLabel =
    amount && Number.isFinite(amountNumber) && amountNumber > 0
      ? formatInr(amountNumber)
      : ""
  const impact = isPreset ? AMOUNT_IMPACT[amountNumber] : null

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const result = donationSchema.safeParse({
      ...Object.fromEntries(data),
      frequency: "one_time",
      amount,
      wantsTaxReceipt,
      isIndianCitizen: data.get("isIndianCitizen") === "on",
    })

    if (!result.success) {
      const next: Errors = {}
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof Donation
        next[key] ??= issue.message
      }
      setErrors(next)
      setSubmitted(null)
      const first = Object.keys(next)[0]
      form.querySelector<HTMLElement>(`[name="${first}"], #${first}`)?.focus()
      return
    }

    setErrors({})
    // TODO(razorpay, W4): ask the backend to create the Razorpay order, then
    // open Razorpay Checkout with the returned id. The receipt is issued only after the verified webhook.
    setSubmitted(result.data)
    requestAnimationFrame(() => resultRef.current?.focus())
  }

  const invalid = (name: keyof Donation) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby="donate-form-title"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="donate-form-title" className="text-xl font-semibold">
              Make a donation
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-xs font-semibold text-success">
              <IconShieldCheck className="size-3.5" aria-hidden />
              Secured by Razorpay
            </span>
          </div>

          <FieldGroup className="mt-6 gap-6">
            {/* Amount */}
            <Field className="gap-3">
              <FieldLabel>
                Choose an amount
                <Required />
              </FieldLabel>
              <div
                role="radiogroup"
                aria-label="Suggested amounts"
                className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              >
                {DONATION_PRESET_AMOUNTS.map((value) => {
                  const active = preset === value
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setPreset(value)
                        setCustomAmount("")
                      }}
                      className={cn(
                        "h-12 rounded-lg border text-base font-bold transition-colors",
                        active
                          ? "border-primary bg-primary-container text-primary ring-1 ring-primary"
                          : "bg-card hover:bg-secondary"
                      )}
                    >
                      {formatInr(value)}
                    </button>
                  )
                })}
              </div>
              <div className="relative">
                <IconCurrencyRupee
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="amount"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={7}
                  aria-label="Other amount in rupees"
                  placeholder={`Other amount (min ₹${DONATION_MIN_AMOUNT})`}
                  value={customAmount}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, "")
                    setCustomAmount(digits)
                    setPreset(null)
                  }}
                  className={cn(inputClass, "pl-9 font-semibold")}
                  {...invalid("amount")}
                />
              </div>
              <FieldError id="amount-error">{errors.amount}</FieldError>
              {impact ? (
                <p className="flex items-center gap-2 rounded-lg bg-primary-container/50 px-3 py-2 text-sm text-primary">
                  <IconHeartFilled className="size-4 shrink-0" aria-hidden />
                  {formatInr(amountNumber)} · {impact}
                </p>
              ) : null}
            </Field>

            {/* Cause */}
            <Field>
              <FieldLabel htmlFor="cause">I want to support</FieldLabel>
              <NativeSelect
                id="cause"
                name="cause"
                defaultValue="most_needed"
                className="w-full [&_select]:h-11 [&_select]:bg-secondary [&_select]:pl-3.5 [&_select]:md:text-base"
                {...invalid("cause")}
              >
                {DONATION_CAUSES.map((cause) => (
                  <NativeSelectOption key={cause} value={cause}>
                    {DONATION_CAUSE_LABELS[cause].label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              <FieldError id="cause-error">{errors.cause}</FieldError>
            </Field>

            {/* Donor details */}
            <div className="grid gap-4 border-t pt-6">
              <h3 className="font-semibold">Your details</h3>
              <Field>
                <FieldLabel htmlFor="fullName">
                  Full Name
                  <Required />
                </FieldLabel>
                <Input
                  id="fullName"
                  name="fullName"
                  autoComplete="name"
                  placeholder="As it should appear on your receipt"
                  className={inputClass}
                  {...invalid("fullName")}
                />
                <FieldError id="fullName-error">{errors.fullName}</FieldError>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="email">
                    Email
                    <Required />
                  </FieldLabel>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    placeholder="Receipt is sent here"
                    className={inputClass}
                    {...invalid("email")}
                  />
                  <FieldError id="email-error">{errors.email}</FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor="phone">
                    Mobile Number
                    <Required />
                  </FieldLabel>
                  <Input
                    id="phone"
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="10-digit mobile number"
                    className={inputClass}
                    {...invalid("phone")}
                  />
                  <FieldError id="phone-error">{errors.phone}</FieldError>
                </Field>
              </div>

              <label
                htmlFor="wantsTaxReceipt"
                className="flex cursor-pointer items-start gap-3 rounded-lg border bg-secondary/60 p-3.5"
              >
                <Checkbox
                  id="wantsTaxReceipt"
                  checked={wantsTaxReceipt}
                  onCheckedChange={(checked) =>
                    setWantsTaxReceipt(checked === true)
                  }
                  className="mt-0.5"
                />
                <span className="grid gap-0.5 text-sm">
                  <span className="font-semibold">
                    I want an 80G tax receipt
                  </span>
                  <span className="text-muted-foreground">
                    Needs your PAN and address.
                  </span>
                </span>
              </label>

              {wantsTaxReceipt ? (
                <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr]">
                  <Field>
                    <FieldLabel htmlFor="pan">
                      PAN
                      <Required />
                    </FieldLabel>
                    <Input
                      id="pan"
                      name="pan"
                      autoComplete="off"
                      autoCapitalize="characters"
                      maxLength={10}
                      placeholder="ABCDE1234F"
                      className={cn(inputClass, "font-mono uppercase")}
                      {...invalid("pan")}
                    />
                    <FieldError id="pan-error">{errors.pan}</FieldError>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="address">
                      Address
                      <Required />
                    </FieldLabel>
                    <Textarea
                      id="address"
                      name="address"
                      autoComplete="street-address"
                      rows={2}
                      placeholder="House, street, city, PIN code"
                      className="min-h-11 bg-secondary px-3.5 md:text-base"
                      {...invalid("address")}
                    />
                    <FieldError id="address-error">{errors.address}</FieldError>
                  </Field>
                </div>
              ) : null}

              <Field orientation="horizontal" className="items-start">
                <Checkbox
                  id="isIndianCitizen"
                  name="isIndianCitizen"
                  className="mt-0.5"
                  {...invalid("isIndianCitizen")}
                />
                <div className="grid gap-1">
                  <FieldLabel
                    htmlFor="isIndianCitizen"
                    className="leading-snug font-normal"
                  >
                    I am an Indian citizen donating from an Indian bank account
                    or card.
                  </FieldLabel>
                  <FieldError id="isIndianCitizen-error">
                    {errors.isIndianCitizen}
                  </FieldError>
                </div>
              </Field>
            </div>

            {/* Pay */}
            <div className="grid gap-3">
              <Button type="submit" size="lg" className="h-13 w-full text-base">
                <IconLock aria-hidden />
                {amountLabel
                  ? `Proceed to Pay ${amountLabel}`
                  : "Proceed to Pay"}
              </Button>
              <div className="grid justify-items-center gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <IconLock className="size-3.5" aria-hidden />
                  100% secure payment powered by{" "}
                  <span className="font-semibold text-foreground">
                    Razorpay
                  </span>
                </p>
                <ul
                  aria-label="Accepted payment methods"
                  className="flex flex-wrap justify-center gap-1.5"
                >
                  {PAYMENT_METHODS.map((method) => (
                    <li
                      key={method}
                      className="rounded-md border bg-card px-2 py-0.5 text-[0.6875rem] font-semibold text-muted-foreground"
                    >
                      {method}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </FieldGroup>
        </form>

        <div ref={resultRef} tabIndex={-1} className="outline-none">
          {submitted ? (
            <Alert className="mt-6 px-4 py-4">
              <IconInfoCircle aria-hidden />
              <AlertTitle className="font-semibold">
                Online payment is being set up
              </AlertTitle>
              <AlertDescription>
                <p>
                  Thank you, {submitted.fullName.split(" ")[0]}! Your{" "}
                  <strong>{formatInr(submitted.amount)}</strong> gift for{" "}
                  <strong>
                    {DONATION_CAUSE_LABELS[submitted.cause].label}
                  </strong>{" "}
                  will open the Razorpay payment window here once it is
                  connected. Until then, please call us and we will help you
                  donate.
                </p>
                <Button asChild size="lg" variant="outline" className="mt-1">
                  <a href={SITE.helplineHref} className="no-underline!">
                    <IconPhone aria-hidden />
                    Call {SITE.helpline}
                  </a>
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
