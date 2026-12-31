"use client"

import * as React from "react"
import Link from "next/link"
import { IconAlertTriangle, IconEye, IconEyeOff } from "@tabler/icons-react"
import { REGEXP_ONLY_DIGITS } from "input-otp"

import {
  emailLoginSchema,
  OTP_LENGTH,
  OTP_RESEND_SECONDS,
  otpRequestSchema,
  otpVerifySchema,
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
  CardFooter,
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
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@workspace/ui/components/input-otp"
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@workspace/ui/components/tabs"
import { cn } from "@workspace/ui/lib/utils"

import {
  requestPhoneOtp,
  signInWithEmail as signInWithEmailAction,
  verifyPhoneOtp,
} from "@/lib/auth/actions"
import { FORGOT_PASSWORD_HREF, SIGNUP_HREF, SITE } from "@/lib/site-content"

type Errors = Partial<Record<"phone" | "otp" | "email" | "password", string>>

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"

function firstErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Errors = {}
  for (const issue of issues) {
    const key = String(issue.path[0]) as keyof Errors
    errors[key] ??= issue.message
  }
  return errors
}

type LoginFormProps = {
  /** Same-site path to open after sign-in (checked again on the server). */
  next?: string
  /** Message to show on load, e.g. when an inactive account was signed out. */
  initialError?: string
}

export function LoginForm({ next, initialError }: LoginFormProps) {
  const [errors, setErrors] = React.useState<Errors>({})
  const [formError, setFormError] = React.useState<string | null>(
    initialError ?? null
  )
  const [pending, startTransition] = React.useTransition()
  const [phone, setPhone] = React.useState("")
  const [otp, setOtp] = React.useState("")
  const [otpSentTo, setOtpSentTo] = React.useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = React.useState(0)
  const [showPassword, setShowPassword] = React.useState(false)

  React.useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  function sendOtp() {
    setFormError(null)
    const result = otpRequestSchema.safeParse({ phone })
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      return
    }
    setErrors({})
    startTransition(async () => {
      const response = await requestPhoneOtp({ phone })
      if ("error" in response) {
        setFormError(response.error)
        return
      }
      setOtpSentTo(result.data.phone)
      setOtp("")
      setSecondsLeft(OTP_RESEND_SECONDS)
    })
  }

  function verifyOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const result = otpVerifySchema.safeParse({ phone, otp })
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      return
    }
    setErrors({})
    startTransition(async () => {
      // Redirects on success; only an error comes back.
      const response = await verifyPhoneOtp({ phone, otp }, next)
      if ("error" in response) setFormError(response.error)
    })
  }

  function signInWithEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const data = new FormData(event.currentTarget)
    const result = emailLoginSchema.safeParse(Object.fromEntries(data))
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      return
    }
    setErrors({})
    startTransition(async () => {
      // Redirects on success; only an error comes back.
      const response = await signInWithEmailAction(result.data, next)
      if ("error" in response) setFormError(response.error)
    })
  }

  const invalid = (name: keyof Errors) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  const countdown = `00:${String(secondsLeft).padStart(2, "0")}`

  return (
    <Card className="w-full max-w-md shadow-lg [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl font-bold tracking-tight">
            Sign in to your account
          </h1>
        </CardTitle>
        <CardDescription>
          Use your email & password, or a quick mobile OTP.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <Tabs
          defaultValue="email"
          onValueChange={() => {
            setErrors({})
            setFormError(null)
          }}
          className="gap-5"
        >
          <TabsList className="h-11! w-full rounded-xl bg-secondary p-1">
            <TabsTrigger
              value="email"
              className="rounded-lg font-semibold data-active:bg-primary data-active:text-primary-foreground"
            >
              Email & Password
            </TabsTrigger>
            <TabsTrigger
              value="otp"
              className="rounded-lg font-semibold data-active:bg-primary data-active:text-primary-foreground"
            >
              Mobile OTP
            </TabsTrigger>
          </TabsList>

          <TabsContent value="email">
            <form noValidate onSubmit={signInWithEmail}>
              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="email">Email</FieldLabel>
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
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="password">Password</FieldLabel>
                    <Link
                      href={
                        next
                          ? {
                              pathname: FORGOT_PASSWORD_HREF,
                              query: { next },
                            }
                          : FORGOT_PASSWORD_HREF
                      }
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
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
                  <FieldError id="password-error">{errors.password}</FieldError>
                </Field>
                <Button
                  type="submit"
                  size="lg"
                  disabled={pending}
                  className="h-12 w-full text-base"
                >
                  {pending ? "Signing In…" : "Sign In"}
                </Button>
              </FieldGroup>
            </form>
          </TabsContent>

          <TabsContent value="otp">
            <form noValidate onSubmit={verifyOtp}>
              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="phone">
                    Mobile Number
                    <span aria-hidden className="text-primary">
                      *
                    </span>
                  </FieldLabel>
                  <div className="flex gap-2">
                    <span className="grid h-11 shrink-0 place-items-center rounded-lg border bg-secondary px-3 text-sm font-medium">
                      +91
                    </span>
                    <Input
                      id="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder="98220 11223"
                      value={phone}
                      onChange={(event) => setPhone(event.target.value)}
                      className={cn(inputClass, "min-w-0 font-mono")}
                      {...invalid("phone")}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={sendOtp}
                      disabled={pending || secondsLeft > 0}
                      className="h-11 shrink-0 border-primary px-3 text-primary hover:bg-primary-container hover:text-primary"
                    >
                      {otpSentTo ? "Resend" : "Send OTP"}
                    </Button>
                  </div>
                  <FieldError id="phone-error">{errors.phone}</FieldError>
                </Field>

                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="otp">
                      Enter {OTP_LENGTH}-Digit OTP
                      <span aria-hidden className="text-primary">
                        *
                      </span>
                    </FieldLabel>
                    <span
                      aria-live="polite"
                      className="font-mono text-xs text-muted-foreground"
                    >
                      {secondsLeft > 0
                        ? `Resend in ${countdown}`
                        : otpSentTo
                          ? "You can resend now"
                          : ""}
                    </span>
                  </div>
                  <InputOTP
                    id="otp"
                    maxLength={OTP_LENGTH}
                    pattern={REGEXP_ONLY_DIGITS}
                    value={otp}
                    onChange={setOtp}
                    containerClassName="w-full"
                    {...invalid("otp")}
                  >
                    <InputOTPGroup className="grid w-full grid-cols-6 gap-2">
                      {Array.from({ length: OTP_LENGTH }, (_, index) => (
                        <InputOTPSlot
                          key={index}
                          index={index}
                          aria-invalid={errors.otp ? true : undefined}
                          className="h-12 w-full rounded-lg border bg-secondary text-lg font-semibold first:rounded-lg last:rounded-lg"
                        />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                  {otpSentTo ? (
                    <p className="text-xs text-muted-foreground">
                      Code sent to +91 {otpSentTo}
                    </p>
                  ) : null}
                  <FieldError id="otp-error">{errors.otp}</FieldError>
                </Field>

                <Button
                  type="submit"
                  size="lg"
                  disabled={pending || !otpSentTo}
                  className="h-12 w-full text-base"
                >
                  {pending ? "Verifying…" : "Verify & Sign In"}
                </Button>
              </FieldGroup>
            </form>
          </TabsContent>
        </Tabs>

        {formError ? (
          <Alert
            variant="destructive"
            className="mt-4 px-4 py-3"
            aria-live="assertive"
          >
            <IconAlertTriangle aria-hidden />
            <AlertTitle className="font-semibold">
              We couldn&apos;t sign you in
            </AlertTitle>
            <AlertDescription className="text-foreground">
              {formError} For urgent help call{" "}
              <a href={SITE.helplineHref} className="font-semibold">
                {SITE.helpline}
              </a>
              .
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>

      <CardFooter className="justify-between border-t bg-transparent">
        <span className="text-sm text-muted-foreground">New here?</span>
        <Link
          href={SIGNUP_HREF}
          className="text-sm font-semibold text-primary hover:underline"
        >
          Create account
        </Link>
      </CardFooter>
    </Card>
  )
}
