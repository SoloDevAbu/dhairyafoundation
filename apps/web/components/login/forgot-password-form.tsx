"use client"

import * as React from "react"
import {
  IconAlertTriangle,
  IconEye,
  IconEyeOff,
  IconMail,
} from "@tabler/icons-react"
import { REGEXP_ONLY_DIGITS } from "input-otp"

import {
  EMAIL_CODE_RESEND_SECONDS,
  OTP_LENGTH,
  passwordResetRequestSchema,
  passwordResetSchema,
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
import { cn } from "@workspace/ui/lib/utils"

import { requestPasswordReset, resetPassword } from "@/lib/auth/actions"
import { SITE } from "@/lib/site-content"

type Errors = Partial<
  Record<"email" | "otp" | "password" | "confirmPassword", string>
>

const inputClass = "h-11 bg-secondary px-3.5 md:text-base"

function firstErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const errors: Errors = {}
  for (const issue of issues) {
    const key = String(issue.path[0]) as keyof Errors
    errors[key] ??= issue.message
  }
  return errors
}

/** Email → 6-digit code + new password. Signs the user in when it is done. */
export function ForgotPasswordForm({
  next,
}: {
  /** Same-site path to open afterwards (checked again on the server). */
  next?: string
}) {
  const [email, setEmail] = React.useState("")
  const [sentTo, setSentTo] = React.useState<string | null>(null)
  const [otp, setOtp] = React.useState("")
  const [codeAccepted, setCodeAccepted] = React.useState(false)
  const [secondsLeft, setSecondsLeft] = React.useState(0)
  const [showPassword, setShowPassword] = React.useState(false)
  const [errors, setErrors] = React.useState<Errors>({})
  const [formError, setFormError] = React.useState<string | null>(null)
  const [pending, startTransition] = React.useTransition()

  React.useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  function sendCode(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    setFormError(null)
    const result = passwordResetRequestSchema.safeParse({ email })
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      return
    }
    setErrors({})
    startTransition(async () => {
      const response = await requestPasswordReset(result.data)
      if ("error" in response) {
        setFormError(response.error)
        return
      }
      setSentTo(result.data.email)
      setOtp("")
      setSecondsLeft(EMAIL_CODE_RESEND_SECONDS)
    })
  }

  function savePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sentTo) return
    setFormError(null)
    const data = new FormData(event.currentTarget)
    const result = passwordResetSchema.safeParse({
      otp,
      password: data.get("password"),
      confirmPassword: data.get("confirmPassword"),
    })
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      return
    }
    setErrors({})
    startTransition(async () => {
      // Redirects on success; only an error comes back.
      const response = await resetPassword(
        { ...result.data, email: sentTo, codeAccepted },
        next
      )
      setFormError(response.error)
      setCodeAccepted(response.codeAccepted ?? false)
    })
  }

  function changeEmail() {
    setSentTo(null)
    // The email limit is per account, so a corrected email need not wait.
    setSecondsLeft(0)
    setOtp("")
    setCodeAccepted(false)
    setErrors({})
    setFormError(null)
  }

  const invalid = (name: keyof Errors) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <Card className="w-full max-w-md shadow-lg [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]">
      <CardHeader>
        <CardTitle>
          <h1 className="text-2xl font-bold tracking-tight">
            {sentTo ? "Choose a new password" : "Forgot your password?"}
          </h1>
        </CardTitle>
        <CardDescription>
          {sentTo
            ? "Enter the code from your email, then your new password."
            : `Enter your account email. We'll send you a ${OTP_LENGTH}-digit code.`}
        </CardDescription>
      </CardHeader>

      <CardContent>
        {sentTo ? (
          <form noValidate onSubmit={savePassword}>
            <FieldGroup className="gap-4">
              <Alert className="px-4 py-3" aria-live="polite">
                <IconMail aria-hidden />
                <AlertDescription className="text-foreground">
                  <p>
                    If <strong className="break-all">{sentTo}</strong> has an
                    account, we sent it a code. Check your spam folder too.
                  </p>
                  <Button
                    type="button"
                    variant="link"
                    disabled={pending}
                    onClick={changeEmail}
                    className="h-auto p-0 font-semibold"
                  >
                    Use a different email
                  </Button>
                </AlertDescription>
              </Alert>

              {/* Once the code is accepted it is used up: hide it on a retry. */}
              {codeAccepted ? null : (
                <Field>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="otp">
                      Enter {OTP_LENGTH}-Digit Code
                    </FieldLabel>
                    <Button
                      type="button"
                      variant="link"
                      disabled={pending || secondsLeft > 0}
                      onClick={() => sendCode()}
                      className="h-auto p-0 text-xs font-semibold"
                    >
                      {secondsLeft > 0
                        ? `Resend in ${secondsLeft}s`
                        : "Resend code"}
                    </Button>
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
                  <FieldError id="otp-error">{errors.otp}</FieldError>
                </Field>
              )}

              <Field>
                <FieldLabel htmlFor="password">New Password</FieldLabel>
                <div className="relative">
                  <Input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="At least 8 characters"
                    className={cn(inputClass, "pr-11")}
                    {...invalid("password")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowPassword((show) => !show)}
                    aria-label={
                      showPassword ? "Hide passwords" : "Show passwords"
                    }
                    aria-pressed={showPassword}
                    className="absolute top-1/2 right-1 -translate-y-1/2"
                  >
                    {showPassword ? <IconEyeOff /> : <IconEye />}
                  </Button>
                </div>
                <FieldError id="password-error">{errors.password}</FieldError>
              </Field>

              <Field>
                <FieldLabel htmlFor="confirmPassword">
                  Confirm New Password
                </FieldLabel>
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  className={inputClass}
                  {...invalid("confirmPassword")}
                />
                <FieldError id="confirmPassword-error">
                  {errors.confirmPassword}
                </FieldError>
              </Field>

              <Button
                type="submit"
                size="lg"
                disabled={pending}
                className="h-12 w-full text-base"
              >
                {pending ? "Please Wait…" : "Save Password & Sign In"}
              </Button>
            </FieldGroup>
          </form>
        ) : (
          <form noValidate onSubmit={sendCode}>
            <FieldGroup className="gap-4">
              <Field>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.in"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClass}
                  {...invalid("email")}
                />
                <FieldError id="email-error">{errors.email}</FieldError>
              </Field>
              <Button
                type="submit"
                size="lg"
                disabled={pending}
                className="h-12 w-full text-base"
              >
                {pending ? "Sending…" : "Send Code"}
              </Button>
            </FieldGroup>
          </form>
        )}

        {formError ? (
          <Alert
            variant="destructive"
            className="mt-4 px-4 py-3"
            aria-live="assertive"
          >
            <IconAlertTriangle aria-hidden />
            <AlertTitle className="font-semibold">
              We couldn&apos;t reset your password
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
    </Card>
  )
}
