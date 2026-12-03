"use client"

import * as React from "react"
import {
  IconAlertTriangle,
  IconCurrencyRupee,
  IconHeartFilled,
  IconLock,
  IconPhone,
} from "@tabler/icons-react"

import {
  DONATION_CAUSE_LABELS,
  DONATION_CAUSES,
  DONATION_FREQUENCIES,
  DONATION_FREQUENCY_LABELS,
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  RadioGroup,
  RadioGroupItem,
} from "@workspace/ui/components/radio-group"
import { Separator } from "@workspace/ui/components/separator"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import { AMOUNT_IMPACT, CAUSE_ICONS } from "@/lib/donate-content"
import { SITE } from "@/lib/site-content"

type Frequency = (typeof DONATION_FREQUENCIES)[number]
type Errors = Partial<Record<keyof Donation, string>>

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"
const tileClass =
  "flex cursor-pointer rounded-lg border bg-card transition-colors hover:bg-secondary has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary-container has-[[data-state=checked]]:ring-1 has-[[data-state=checked]]:ring-primary"
const helplineHref = `tel:${SITE.helpline.replaceAll("-", "")}`

const formatInr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

function StepHeading({
  number,
  children,
}: {
  number: number
  children: string
}) {
  return (
    <h3 className="flex items-center gap-2.5 text-base font-semibold sm:text-lg">
      <span
        aria-hidden
        className="grid size-7 place-items-center rounded-full bg-primary text-sm text-primary-foreground"
      >
        {number}
      </span>
      {children}
    </h3>
  )
}

export function DonationForm() {
  const [frequency, setFrequency] = React.useState<Frequency>("one_time")
  const [amount, setAmount] = React.useState("1000")
  const [wantsTaxReceipt, setWantsTaxReceipt] = React.useState(true)
  const [errors, setErrors] = React.useState<Errors>({})
  const [submitted, setSubmitted] = React.useState<Donation | null>(null)
  const resultRef = React.useRef<HTMLDivElement>(null)

  const isPreset = DONATION_PRESET_AMOUNTS.some(
    (preset) => String(preset) === amount
  )
  const amountNumber = Number(amount)
  const amountLabel =
    amount && Number.isFinite(amountNumber) && amountNumber > 0
      ? formatInr(amountNumber)
      : ""
  const perMonth = frequency === "monthly" ? "/month" : ""

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const result = donationSchema.safeParse({
      ...Object.fromEntries(data),
      frequency,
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
    // TODO(razorpay): POST the donation to a server route that creates a
    // Razorpay order (one-time) or subscription (monthly) with the secret key,
    // then open Razorpay Checkout with the returned id and the public key id.
    // Verify the payment signature on the server before issuing a receipt.
    setSubmitted(result.data)
    requestAnimationFrame(() => resultRef.current?.focus())
  }

  const invalid = (name: keyof Donation) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  const amountPicker = (
    <Field className="gap-3">
      <RadioGroup
        value={isPreset ? amount : ""}
        onValueChange={setAmount}
        aria-label="Suggested amounts"
        className="grid grid-cols-2 gap-3"
      >
        {DONATION_PRESET_AMOUNTS.map((preset) => (
          <label
            key={preset}
            htmlFor={`amount-${frequency}-${preset}`}
            className={cn(tileClass, "flex-col gap-1 px-4 py-3")}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-lg font-bold">
                {formatInr(preset)}
                <span className="text-xs font-medium text-muted-foreground">
                  {perMonth}
                </span>
              </span>
              <RadioGroupItem
                id={`amount-${frequency}-${preset}`}
                value={String(preset)}
              />
            </span>
            <span className="text-xs text-muted-foreground">
              {AMOUNT_IMPACT[preset]}
            </span>
          </label>
        ))}
      </RadioGroup>

      <FieldLabel htmlFor="amount" className="mt-1">
        Or enter another amount
      </FieldLabel>
      <div className="relative">
        <IconCurrencyRupee
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="amount"
          type="number"
          inputMode="numeric"
          min={DONATION_MIN_AMOUNT}
          step={1}
          placeholder={`Minimum ${DONATION_MIN_AMOUNT}`}
          value={isPreset ? "" : amount}
          onChange={(event) => setAmount(event.target.value)}
          className={cn(inputClass, "pl-9 font-semibold")}
          {...invalid("amount")}
        />
      </div>
      <FieldError id="amount-error">{errors.amount}</FieldError>
    </Field>
  )

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(8)]">
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-labelledby="donate-form-title"
        >
          <h2 id="donate-form-title" className="sr-only">
            Donation details
          </h2>
          <FieldGroup className="gap-7">
            <Tabs
              value={frequency}
              onValueChange={(value) => setFrequency(value as Frequency)}
              className="gap-5"
            >
              <TabsList
                aria-label="Donation frequency"
                className="h-12! w-full rounded-xl bg-secondary p-1"
              >
                {DONATION_FREQUENCIES.map((value) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="rounded-lg text-sm font-semibold sm:text-base data-active:bg-primary data-active:text-primary-foreground"
                  >
                    {value === "monthly" ? (
                      <IconHeartFilled aria-hidden />
                    ) : null}
                    {DONATION_FREQUENCY_LABELS[value]}
                  </TabsTrigger>
                ))}
              </TabsList>

              {DONATION_FREQUENCIES.map((value) => (
                <TabsContent key={value} value={value} className="grid gap-4">
                  <StepHeading number={1}>Choose an amount</StepHeading>
                  {value === "monthly" ? (
                    <p className="text-muted-foreground">
                      Monthly donors keep camps running all year. Cancel any
                      time.
                    </p>
                  ) : null}
                  {amountPicker}
                </TabsContent>
              ))}
            </Tabs>

            <Separator />

            <Field className="gap-4">
              <StepHeading number={2}>Choose a cause</StepHeading>
              <RadioGroup
                name="cause"
                defaultValue="most_needed"
                aria-label="Cause to support"
                className="grid gap-3"
                {...invalid("cause")}
              >
                {DONATION_CAUSES.map((cause) => {
                  const Icon = CAUSE_ICONS[cause]
                  const { label, description } = DONATION_CAUSE_LABELS[cause]
                  return (
                    <label
                      key={cause}
                      htmlFor={`cause-${cause}`}
                      className={cn(
                        tileClass,
                        "items-center gap-3.5 px-4 py-3"
                      )}
                    >
                      <span
                        aria-hidden
                        className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary-container text-primary"
                      >
                        <Icon className="size-5" />
                      </span>
                      <span className="flex-1">
                        <span className="block font-semibold">{label}</span>
                        <span className="block text-sm text-muted-foreground">
                          {description}
                        </span>
                      </span>
                      <RadioGroupItem id={`cause-${cause}`} value={cause} />
                    </label>
                  )
                })}
              </RadioGroup>
              <FieldError id="cause-error">{errors.cause}</FieldError>
            </Field>

            <Separator />

            <div className="grid gap-5">
              <StepHeading number={3}>Your details</StepHeading>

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

              <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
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
                    placeholder="you@example.in"
                    className={inputClass}
                    {...invalid("email")}
                  />
                  <FieldError id="email-error">{errors.email}</FieldError>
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
                    className={cn(inputClass, "font-mono")}
                    {...invalid("phone")}
                  />
                  <FieldError id="phone-error">{errors.phone}</FieldError>
                </Field>
              </div>

              <Field
                orientation="horizontal"
                className="items-start rounded-lg border bg-secondary/60 p-4"
              >
                <Checkbox
                  id="wantsTaxReceipt"
                  checked={wantsTaxReceipt}
                  onCheckedChange={(checked) =>
                    setWantsTaxReceipt(checked === true)
                  }
                  className="mt-0.5 size-5"
                />
                <div className="grid gap-1">
                  <FieldLabel
                    htmlFor="wantsTaxReceipt"
                    className="font-semibold"
                  >
                    I want an 80G tax receipt
                  </FieldLabel>
                  <FieldDescription>
                    Save 50% of your donation in income tax. Needs your PAN and
                    address.
                  </FieldDescription>
                </div>
              </Field>

              {wantsTaxReceipt ? (
                <div className="grid gap-5 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-4">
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
                  className="mt-0.5 size-5"
                  {...invalid("isIndianCitizen")}
                />
                <div className="grid gap-1.5">
                  <FieldLabel
                    htmlFor="isIndianCitizen"
                    className="leading-snug font-normal"
                  >
                    I am an Indian citizen and I am donating from an Indian bank
                    account or card.
                  </FieldLabel>
                  <FieldError id="isIndianCitizen-error">
                    {errors.isIndianCitizen}
                  </FieldError>
                </div>
              </Field>
            </div>

            <div className="grid gap-3">
              <Button type="submit" size="lg" className="h-13 w-full text-base">
                <IconLock aria-hidden />
                {amountLabel
                  ? `Donate ${amountLabel}${perMonth} Securely`
                  : "Donate Securely"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Payments are processed by Razorpay · UPI, cards, net banking &
                wallets
              </p>
            </div>
          </FieldGroup>
        </form>

        <div ref={resultRef} tabIndex={-1} className="outline-none">
          {submitted ? (
            <Alert variant="destructive" className="mt-6 px-4 py-4">
              <IconAlertTriangle aria-hidden />
              <AlertTitle className="font-semibold">
                Online payments are not connected yet.
              </AlertTitle>
              <AlertDescription className="text-foreground">
                <p>
                  Thank you, {submitted.fullName.split(" ")[0]}! Your{" "}
                  <strong>
                    {formatInr(submitted.amount)}
                    {submitted.frequency === "monthly" ? " monthly" : ""}
                  </strong>{" "}
                  gift for{" "}
                  <strong>
                    {DONATION_CAUSE_LABELS[submitted.cause].label}
                  </strong>{" "}
                  is ready, but the payment page is still being set up. Please
                  call us and we will help you donate.
                </p>
                <Button asChild size="lg" className="mt-1 h-11">
                  <a href={helplineHref} className="no-underline!">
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
