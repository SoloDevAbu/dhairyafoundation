"use client"

import * as React from "react"
import {
  IconBuildingCommunity,
  IconCircleCheckFilled,
  IconDeviceFloppy,
  IconMail,
  IconMapPin,
  IconUser,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { donorProfileSchema } from "@workspace/shared/schemas"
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui/components/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@workspace/ui/components/input-group"

import { type DonorAccount } from "@/lib/profile-content"
import { SITE } from "@/lib/site-content"

import { PERSONAL_DETAILS_ID } from "./profile-hero"

type Errors = Record<string, string>

const groupClass = "h-11 bg-secondary"
const inputClass = "md:text-base"
const addonIcon = "size-4.5 text-muted-foreground"

function Required() {
  return (
    <span aria-hidden className="text-primary">
      *
    </span>
  )
}

export function ProfileForm({ donor }: { donor: DonorAccount }) {
  const [errors, setErrors] = React.useState<Errors>({})

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    const result = donorProfileSchema.safeParse(data)
    if (!result.success) {
      const next: Errors = {}
      for (const issue of result.error.issues) {
        next[String(issue.path[0])] ??= issue.message
      }
      setErrors(next)
      event.currentTarget
        .querySelector<HTMLElement>(`[name="${Object.keys(next)[0]}"]`)
        ?.focus()
      return
    }
    setErrors({})
    // TODO(auth): update the donor row in Supabase with result.data.
    toast.warning("Changes were not saved", {
      description:
        "Accounts are not connected yet, so profiles can't be updated online.",
    })
  }

  const invalid = (field: string) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": `${field}-error` }
      : {}

  const error = (field: string) => (
    <FieldError id={`${field}-error`}>{errors[field]}</FieldError>
  )

  return (
    <Card
      id={PERSONAL_DETAILS_ID}
      className="scroll-mt-24 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]"
    >
      <CardHeader>
        <CardTitle>
          <h2 className="text-xl font-bold">Personal Details</h2>
        </CardTitle>
        <CardDescription>
          Keep these current so coordinators can reach you quickly.
        </CardDescription>
      </CardHeader>

      <form
        noValidate
        onSubmit={handleSubmit}
        onReset={() => setErrors({})}
        className="contents"
      >
        <CardContent>
          <FieldGroup className="grid gap-5 sm:grid-cols-2 sm:gap-x-4">
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="fullName">
                Full Name
                <Required />
              </FieldLabel>
              <InputGroup className={groupClass}>
                <InputGroupInput
                  id="fullName"
                  name="fullName"
                  autoComplete="name"
                  defaultValue={donor.fullName}
                  className={inputClass}
                  {...invalid("fullName")}
                />
                <InputGroupAddon>
                  <IconUser className={addonIcon} aria-hidden />
                </InputGroupAddon>
              </InputGroup>
              {error("fullName")}
            </Field>

            <Field>
              <FieldLabel htmlFor="phone">Mobile Number</FieldLabel>
              <InputGroup className={groupClass}>
                <InputGroupInput
                  id="phone"
                  readOnly
                  value={`${donor.phone.slice(0, 5)} ${donor.phone.slice(5)}`}
                  aria-describedby="phone-help"
                  className={`${inputClass} font-mono text-muted-foreground`}
                />
                <InputGroupAddon>
                  <InputGroupText className="font-mono">+91</InputGroupText>
                </InputGroupAddon>
                <InputGroupAddon align="inline-end">
                  <InputGroupText className="gap-1 font-semibold text-success">
                    <IconCircleCheckFilled className="size-4" aria-hidden />
                    Verified
                  </InputGroupText>
                </InputGroupAddon>
              </InputGroup>
              <FieldDescription id="phone-help">
                To change it, call{" "}
                <span className="whitespace-nowrap">{SITE.helpline}</span>.
              </FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="email">
                Email Address
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </FieldLabel>
              <InputGroup className={groupClass}>
                <InputGroupInput
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  defaultValue={donor.email}
                  className={inputClass}
                  {...invalid("email")}
                />
                <InputGroupAddon>
                  <IconMail className={addonIcon} aria-hidden />
                </InputGroupAddon>
              </InputGroup>
              {error("email")}
            </Field>

            <Field>
              <FieldLabel htmlFor="city">
                City
                <Required />
              </FieldLabel>
              <InputGroup className={groupClass}>
                <InputGroupInput
                  id="city"
                  name="city"
                  autoComplete="address-level2"
                  defaultValue={donor.city}
                  className={inputClass}
                  {...invalid("city")}
                />
                <InputGroupAddon>
                  <IconBuildingCommunity className={addonIcon} aria-hidden />
                </InputGroupAddon>
              </InputGroup>
              {error("city")}
            </Field>

            <Field>
              <FieldLabel htmlFor="area">
                Area / Locality
                <Required />
              </FieldLabel>
              <InputGroup className={groupClass}>
                <InputGroupInput
                  id="area"
                  name="area"
                  defaultValue={donor.area}
                  className={inputClass}
                  {...invalid("area")}
                />
                <InputGroupAddon>
                  <IconMapPin className={addonIcon} aria-hidden />
                </InputGroupAddon>
              </InputGroup>
              {error("area")}
            </Field>
          </FieldGroup>
        </CardContent>

        <CardFooter className="flex-col-reverse gap-3 border-t bg-transparent sm:flex-row sm:justify-end">
          <Button
            type="reset"
            variant="ghost"
            size="lg"
            className="h-11 w-full sm:w-auto"
          >
            Discard Changes
          </Button>
          <Button
            type="submit"
            size="lg"
            className="h-11 w-full px-5 sm:w-auto"
          >
            <IconDeviceFloppy aria-hidden />
            Save Profile
          </Button>
        </CardFooter>
      </form>
    </Card>
  )
}
