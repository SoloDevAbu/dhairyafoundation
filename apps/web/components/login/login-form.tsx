"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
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

import { DEMO_ACCOUNT, isDemoLogin } from "@/lib/demo-auth"
import { SIGNUP_HREF, SITE } from "@/lib/site-content"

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

export function LoginForm() {
  const router = useRouter()
  const [errors, setErrors] = React.useState<Errors>({})
  const [phone, setPhone] = React.useState("")
  const [otp, setOtp] = React.useState("")
  const [otpSentTo, setOtpSentTo] = React.useState<string | null>(null)
  const [secondsLeft, setSecondsLeft] = React.useState(0)
  const [showPassword, setShowPassword] = React.useState(false)
  const [notice, setNotice] = React.useState(false)

  React.useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => clearTimeout(timer)
  }, [secondsLeft])

  function sendOtp() {
    setNotice(false)
    const result = otpRequestSchema.safeParse({ phone })
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      return
    }
    setErrors({})
    // TODO(auth): supabase.auth.signInWithOtp({ phone: `+91${result.data.phone}` })
    setOtpSentTo(result.data.phone)
    setOtp("")
    setSecondsLeft(OTP_RESEND_SECONDS)
  }

  function verifyOtp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = otpVerifySchema.safeParse({ phone, otp })
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      setNotice(false)
      return
    }
    setErrors({})
    // TODO(auth): supabase.auth.verifyOtp({ phone, token: otp, type: "sms" })
    setNotice(true)
  }

  function signInWithEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const result = emailLoginSchema.safeParse(Object.fromEntries(data))
    if (!result.success) {
      setErrors(firstErrors(result.error.issues))
      setNotice(false)
      return
    }
    setErrors({})
    if (DEMO_ACCOUNT && isDemoLogin(result.data.email, result.data.password)) {
      router.push(DEMO_ACCOUNT.redirectTo)
      return
    }
    // TODO(auth): supabase.auth.signInWithPassword(result.data)
    setNotice(true)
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
        {DEMO_ACCOUNT ? (
          <p className="mt-2 rounded-lg border border-dashed border-tertiary/40 bg-tertiary-container/40 px-3 py-2 font-mono text-xs text-tertiary">
            Dev test account: {DEMO_ACCOUNT.email} / {DEMO_ACCOUNT.password}
          </p>
        ) : null}
      </CardHeader>

      <CardContent>
        <Tabs
          defaultValue="email"
          onValueChange={() => {
            setErrors({})
            setNotice(false)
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
                  <FieldLabel htmlFor="password">Password</FieldLabel>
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
                  className="h-12 w-full text-base"
                >
                  Sign In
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
                      disabled={secondsLeft > 0}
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
                  className="h-12 w-full text-base"
                >
                  Verify & Sign In
                </Button>
              </FieldGroup>
            </form>
          </TabsContent>
        </Tabs>

        {notice ? (
          <Alert variant="destructive" className="mt-4 px-4 py-3">
            <IconAlertTriangle aria-hidden />
            <AlertTitle className="font-semibold">
              Sign-in is not connected yet.
            </AlertTitle>
            <AlertDescription className="text-foreground">
              Accounts are coming soon. For urgent help call{" "}
              <a
                href={`tel:${SITE.helpline.replaceAll("-", "")}`}
                className="font-semibold"
              >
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
