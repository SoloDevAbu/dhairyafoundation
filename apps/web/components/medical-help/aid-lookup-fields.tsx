import { Field, FieldError, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"

export type LookupErrors = Partial<Record<string, string>>

const inputClass = "h-11 bg-secondary px-3.5 font-mono md:text-base"

/** Application ID and phone number: together they identify an application. */
export function AidLookupFields({
  idPrefix,
  errors,
}: {
  idPrefix: string
  errors: LookupErrors
}) {
  const field = (name: string) => ({
    id: `${idPrefix}-${name}`,
    name,
    className: inputClass,
    ...(errors[name]
      ? {
          "aria-invalid": true as const,
          "aria-describedby": `${idPrefix}-${name}-error`,
        }
      : {}),
  })
  return (
    <>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-applicationId`}>
          Application ID
        </FieldLabel>
        <Input
          {...field("applicationId")}
          placeholder="AID-2026-0001"
          autoCapitalize="characters"
          autoComplete="off"
        />
        <FieldError id={`${idPrefix}-applicationId-error`}>
          {errors.applicationId}
        </FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-phone`}>
          Phone number on the application
        </FieldLabel>
        <Input
          {...field("phone")}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="10-digit mobile number"
        />
        <FieldError id={`${idPrefix}-phone-error`}>{errors.phone}</FieldError>
      </Field>
    </>
  )
}
