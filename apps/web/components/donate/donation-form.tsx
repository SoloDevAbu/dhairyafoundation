"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import Script from "next/script"
import {
  IconCurrencyRupee,
  IconHeartFilled,
  IconInfoCircle,
  IconLoader2,
  IconLock,
  IconShieldCheck,
} from "@tabler/icons-react"

import {
  DONATION_CAUSE_LABELS,
  DONATION_CAUSES,
  DONATION_MIN_AMOUNT,
} from "@workspace/shared/constants"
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

import { TurnstileWidget } from "@/components/turnstile-widget"
import { callEdgeFunction } from "@/lib/api/edge-function"
import { createIdempotencyKey } from "@/lib/api/idempotency"
import {
  getBrowserAccessToken,
  publicFormError,
  serverFieldErrors,
} from "@/lib/api/public-form"
import { AMOUNT_IMPACT, PAYMENT_METHODS } from "@/lib/donate-content"
import {
  buildDonationOrder,
  DEMO_RAZORPAY_KEY,
  type DonationErrors,
  type DonationField,
  type DonationOrder,
} from "@/lib/donation-form"
import { receiptHref } from "@/lib/donation-receipt"

import { openRazorpayCheckout, RAZORPAY_SCRIPT_SRC } from "./razorpay-checkout"

type Prefill = { name?: string; email?: string; contact?: string }
type Notice = "demo" | "closed" | "not-loaded"

const NOTICES: Record<Notice, { title: string; text: string }> = {
  demo: {
    title: "Demo mode: payment window disabled",
    text: "This is a test website, so no money is taken. The donation was saved as unpaid.",
  },
  closed: {
    title: "Payment not completed",
    text: "You closed the payment window. Press “Proceed to Pay” to try again.",
  },
  "not-loaded": {
    title: "Payment window did not open",
    text: "Please check your internet connection or ad blocker, then press “Proceed to Pay” again.",
  },
}

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"

const formatInr = (amount: number) => `₹${amount.toLocaleString("en-IN")}`

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function DonationForm({ presets }: { presets: number[] }) {
  const router = useRouter()
  // A chosen preset, or what the donor typed in "Other amount" (digits only).
  // Kept apart so typing "500" stays in the box instead of jumping to the
  // ₹500 button.
  const [preset, setPreset] = React.useState<number | null>(
    presets.includes(1000) ? 1000 : (presets[0] ?? null)
  )
  const [customAmount, setCustomAmount] = React.useState("")
  const amount = preset !== null ? String(preset) : customAmount
  const [wantsTaxReceipt, setWantsTaxReceipt] = React.useState(false)
  const [errors, setErrors] = React.useState<DonationErrors>({})
  const [pending, setPending] = React.useState(false)
  const [notice, setNotice] = React.useState<{
    kind: Notice
    receipt?: string
  } | null>(null)
  const [token, setToken] = React.useState<string | null>(null)
  const [widgetKey, setWidgetKey] = React.useState(0)
  const resultRef = React.useRef<HTMLDivElement>(null)
  // One key per set of details: retrying the same donation never creates a
  // second order, and changed details get a new key.
  const attempt = React.useRef<{
    payload: string
    key: string
    order: DonationOrder | null
  } | null>(null)

  const amountNumber = Number(amount)
  const isPreset = preset !== null
  const amountLabel =
    amount && Number.isFinite(amountNumber) && amountNumber > 0
      ? formatInr(amountNumber)
      : ""
  const impact = isPreset ? AMOUNT_IMPACT[amountNumber] : null

  function showNotice(kind: Notice, receipt?: string) {
    setNotice({ kind, receipt })
    requestAnimationFrame(() => resultRef.current?.focus())
  }

  function pay(order: DonationOrder, prefill: Prefill) {
    const receipt = receiptHref(order.donation_id, order.razorpay_order_id)
    if (order.razorpay_key_id === DEMO_RAZORPAY_KEY) {
      showNotice("demo", receipt)
      return
    }
    const opened = openRazorpayCheckout({
      key: order.razorpay_key_id,
      order_id: order.razorpay_order_id,
      amount: order.amount_paise,
      currency: order.currency,
      prefill,
      onPaid: () => router.push(receipt),
      onDismiss: () => showNotice("closed"),
    })
    if (!opened) showNotice("not-loaded")
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (name: string) => String(data.get(name) ?? "")
    const result = buildDonationOrder({
      amount,
      cause: text("cause"),
      wants80g: wantsTaxReceipt,
      citizen: data.get("citizen") === "on",
      donor_name: text("donor_name"),
      donor_email: text("donor_email"),
      donor_phone: text("donor_phone"),
      donor_pan: text("donor_pan"),
      donor_address: text("donor_address"),
    })
    setNotice(null)

    if (!result.ok) {
      setErrors(result.errors)
      const first = Object.keys(result.errors)[0]
      form.querySelector<HTMLElement>(`#${first}`)?.focus()
      return
    }

    const prefill: Prefill = {
      name: text("donor_name").trim() || undefined,
      email: result.data.donor_email ?? undefined,
      contact: result.data.donor_phone ?? undefined,
    }
    const payload = JSON.stringify(result.data)
    if (attempt.current?.payload !== payload) {
      attempt.current = { payload, key: createIdempotencyKey(), order: null }
    }
    const current = attempt.current
    if (current.order) {
      // Same details as before: open the same order again.
      setErrors({})
      pay(current.order, prefill)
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
    const response = await callEdgeFunction<DonationOrder>(
      "create-donation-order",
      {
        body: result.data,
        turnstileToken: token,
        idempotencyKey: current.key,
        accessToken: await getBrowserAccessToken(),
      }
    )
    setPending(false)
    // A security check works once.
    setToken(null)
    setWidgetKey((key) => key + 1)

    if (!response.ok) {
      if (response.error.code === "IDEMPOTENCY_CONFLICT") attempt.current = null
      setErrors({
        ...serverFieldErrors<DonationField>(response),
        _root: publicFormError(response),
      })
      return
    }
    current.order = response.data
    pay(response.data, prefill)
  }

  const invalid = (name: DonationField) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <Card className="[--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
      <CardContent>
        <form
          noValidate
          onSubmit={handleSubmit}
          aria-busy={pending}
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
                {presets.map((value) => {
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
              >
                {DONATION_CAUSES.map((cause) => (
                  <NativeSelectOption key={cause} value={cause}>
                    {DONATION_CAUSE_LABELS[cause].label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>

            {/* Donor details */}
            <div className="grid gap-4 border-t pt-6">
              <h3 className="font-semibold">Your details</h3>
              <Field>
                <FieldLabel htmlFor="donor_name">
                  Full Name
                  {wantsTaxReceipt ? <Required /> : null}
                </FieldLabel>
                <Input
                  id="donor_name"
                  name="donor_name"
                  autoComplete="name"
                  placeholder={
                    wantsTaxReceipt
                      ? "As it should appear on your receipt"
                      : "Leave empty to give anonymously"
                  }
                  className={inputClass}
                  {...invalid("donor_name")}
                />
                <FieldError id="donor_name-error">
                  {errors.donor_name}
                </FieldError>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="donor_email">Email</FieldLabel>
                  <Input
                    id="donor_email"
                    name="donor_email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    className={inputClass}
                    {...invalid("donor_email")}
                  />
                  <FieldError id="donor_email-error">
                    {errors.donor_email}
                  </FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor="donor_phone">Mobile Number</FieldLabel>
                  <Input
                    id="donor_phone"
                    name="donor_phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    placeholder="10-digit mobile number"
                    className={inputClass}
                    {...invalid("donor_phone")}
                  />
                  <FieldError id="donor_phone-error">
                    {errors.donor_phone}
                  </FieldError>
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
                    Needs your full name, PAN, address, and an email or mobile
                    number.
                  </span>
                </span>
              </label>

              {wantsTaxReceipt ? (
                <div className="grid gap-4 sm:grid-cols-[minmax(0,12rem)_1fr]">
                  <Field>
                    <FieldLabel htmlFor="donor_pan">
                      PAN
                      <Required />
                    </FieldLabel>
                    <Input
                      id="donor_pan"
                      name="donor_pan"
                      autoComplete="off"
                      autoCapitalize="characters"
                      maxLength={10}
                      placeholder="ABCDE1234F"
                      className={cn(inputClass, "font-mono uppercase")}
                      {...invalid("donor_pan")}
                    />
                    <FieldError id="donor_pan-error">
                      {errors.donor_pan}
                    </FieldError>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="donor_address">
                      Address
                      <Required />
                    </FieldLabel>
                    <Textarea
                      id="donor_address"
                      name="donor_address"
                      autoComplete="street-address"
                      rows={2}
                      placeholder="House, street, city, PIN code"
                      className="min-h-11 bg-secondary px-3.5 md:text-base"
                      {...invalid("donor_address")}
                    />
                    <FieldError id="donor_address-error">
                      {errors.donor_address}
                    </FieldError>
                  </Field>
                </div>
              ) : null}

              <Field orientation="horizontal" className="items-start">
                <Checkbox
                  id="citizen"
                  name="citizen"
                  className="mt-0.5"
                  {...invalid("citizen")}
                />
                <div className="grid gap-1">
                  <FieldLabel
                    htmlFor="citizen"
                    className="leading-snug font-normal"
                  >
                    I am an Indian citizen donating from an Indian bank account
                    or card.
                  </FieldLabel>
                  <FieldError id="citizen-error">{errors.citizen}</FieldError>
                </div>
              </Field>
            </div>

            {/* Pay */}
            <div className="grid gap-3">
              <TurnstileWidget
                key={widgetKey}
                onToken={setToken}
                onExpire={() => setToken(null)}
                onError={() => setToken(null)}
              />
              {errors._root ? <FieldError>{errors._root}</FieldError> : null}
              <Button
                type="submit"
                size="lg"
                disabled={pending}
                className="h-13 w-full text-base"
              >
                {pending ? (
                  <IconLoader2 className="animate-spin" aria-hidden />
                ) : (
                  <IconLock aria-hidden />
                )}
                {pending
                  ? "Please wait…"
                  : amountLabel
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
          {notice ? (
            <Alert className="mt-6 px-4 py-4">
              <IconInfoCircle aria-hidden />
              <AlertTitle className="font-semibold">
                {NOTICES[notice.kind].title}
              </AlertTitle>
              <AlertDescription>
                <p>{NOTICES[notice.kind].text}</p>
                {notice.receipt ? (
                  <Button asChild size="lg" variant="outline" className="mt-1">
                    <Link href={notice.receipt} className="no-underline!">
                      Open the receipt page
                    </Link>
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
        <Script src={RAZORPAY_SCRIPT_SRC} strategy="lazyOnload" />
      </CardContent>
    </Card>
  )
}
