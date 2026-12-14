"use client"

import * as React from "react"
import {
  IconAlertTriangle,
  IconDropletFilled,
  IconEye,
  IconEyeOff,
  IconLock,
  IconLogin2,
  IconMail,
  IconShieldCheck,
} from "@tabler/icons-react"

import { emailLoginSchema } from "@workspace/shared/schemas"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@workspace/ui/components/input-group"

import { signInAdmin } from "@/lib/auth/actions"
import { SITE } from "@/lib/site-content"

import { ThemeToggle } from "../theme-toggle"

type Errors = Partial<Record<"email" | "password", string>>

const GROUP_CLASS = "h-11 bg-secondary/60"

const Required = () => (
  <span aria-hidden className="text-primary">
    *
  </span>
)

export function AdminLoginForm({ initialError }: { initialError?: string }) {
  const [errors, setErrors] = React.useState<Errors>({})
  const [showPassword, setShowPassword] = React.useState(false)
  const [remember, setRemember] = React.useState(true)
  const [notice, setNotice] = React.useState<"reset" | null>(null)
  const [formError, setFormError] = React.useState<string | null>(
    initialError ?? null
  )
  const [pending, startTransition] = React.useTransition()

  function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const result = emailLoginSchema.safeParse(data)
    if (!result.success) {
      const next: Errors = {}
      for (const issue of result.error.issues) {
        const key = String(issue.path[0]) as keyof Errors
        next[key] ??= issue.message
      }
      setErrors(next)
      setNotice(null)
      return
    }
    setErrors({})
    setNotice(null)
    setFormError(null)
    startTransition(async () => {
      // Redirects to /admin on success; only an error comes back.
      const response = await signInAdmin(result.data)
      if ("error" in response) setFormError(response.error)
    })
  }

  const invalid = (name: keyof Errors) =>
    errors[name]
      ? { "aria-invalid": true, "aria-describedby": `${name}-error` }
      : {}

  return (
    <Card className="w-full max-w-sm shadow-lg [--card-spacing:--spacing(6)]">
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
            <IconDropletFilled className="size-4.5" aria-hidden />
          </span>
          <span className="grid leading-tight">
            <span className="font-semibold">{SITE.name}</span>
            <span className="text-xs text-muted-foreground">Admin Portal</span>
          </span>
        </div>
        <CardAction>
          <ThemeToggle />
        </CardAction>
      </CardHeader>

      <CardContent className="grid gap-5">
        <div className="grid gap-1">
          <CardTitle>
            <h1 className="text-xl font-semibold tracking-tight">
              Admin Sign In
            </h1>
          </CardTitle>
          <CardDescription>
            Enter your staff credentials to access the operations dashboard.
          </CardDescription>
        </div>

        <form noValidate onSubmit={signIn}>
          <FieldGroup className="gap-4">
            <Field>
              <FieldLabel htmlFor="admin-email">
                Admin Email
                <Required />
              </FieldLabel>
              <InputGroup className={GROUP_CLASS}>
                <InputGroupAddon>
                  <IconMail aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  placeholder="admin@dhairyafoundation.org"
                  {...invalid("email")}
                />
              </InputGroup>
              <FieldError id="email-error">{errors.email}</FieldError>
            </Field>

            <Field>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="admin-password">
                  Password
                  <Required />
                </FieldLabel>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto px-0 text-xs font-semibold"
                  onClick={() => setNotice("reset")}
                >
                  Forgot password?
                </Button>
              </div>
              <InputGroup className={GROUP_CLASS}>
                <InputGroupAddon>
                  <IconLock aria-hidden />
                </InputGroupAddon>
                <InputGroupInput
                  id="admin-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  {...invalid("password")}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((s) => !s)}
                  >
                    {showPassword ? <IconEyeOff /> : <IconEye />}
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
              <FieldError id="password-error">{errors.password}</FieldError>
            </Field>

            <Field orientation="horizontal">
              <Checkbox
                id="admin-remember"
                name="remember"
                checked={remember}
                onCheckedChange={(c) => setRemember(c === true)}
              />
              <FieldLabel htmlFor="admin-remember" className="font-normal">
                Keep me signed in on this device
              </FieldLabel>
            </Field>

            <Button
              type="submit"
              size="lg"
              disabled={pending}
              className="h-11 w-full"
            >
              <IconLogin2 data-icon="inline-start" aria-hidden />
              {pending ? "Signing In…" : "Sign In to Admin Panel"}
            </Button>
          </FieldGroup>
        </form>

        {formError ? (
          <Alert
            variant="destructive"
            className="px-4 py-3"
            aria-live="assertive"
          >
            <IconAlertTriangle aria-hidden />
            <AlertTitle className="font-semibold">Sign-in failed</AlertTitle>
            <AlertDescription className="text-foreground">
              {formError}
            </AlertDescription>
          </Alert>
        ) : null}

        {notice === "reset" ? (
          <Alert className="px-4 py-3">
            <IconAlertTriangle aria-hidden />
            <AlertTitle className="font-semibold">
              Password resets are handled by a Super Admin.
            </AlertTitle>
            <AlertDescription className="text-foreground">
              Ask your Super Admin to send you a reset link.
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>

      <CardFooter className="justify-center gap-1.5 border-t bg-transparent text-xs font-medium text-muted-foreground">
        <IconShieldCheck className="size-4" aria-hidden />
        Authorized {SITE.name} Staff Only
      </CardFooter>
    </Card>
  )
}
