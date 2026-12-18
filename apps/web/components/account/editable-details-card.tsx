"use client"

import * as React from "react"
import {
  type TablerIcon,
  IconCircleCheckFilled,
  IconDeviceFloppy,
  IconLock,
  IconPencil,
  IconX,
} from "@tabler/icons-react"
import { toast } from "sonner"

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
import { cn } from "@workspace/ui/lib/utils"

export type DetailValues = Record<string, string>

export type DetailField = {
  name: string
  label: string
  icon: TablerIcon
  type?: "text" | "email" | "tel"
  autoComplete?: string
  required?: boolean
  /** Shown but never editable here, e.g. a verified phone or a role. */
  locked?: boolean
  /** Shown under the field in edit mode, e.g. how to change a locked value. */
  help?: React.ReactNode
  /** Text before the value, e.g. "+91". */
  prefix?: string
  /** Shows a "Verified" tag next to the value. */
  verified?: boolean
  mono?: boolean
  /** Spans both columns. */
  wide?: boolean
  /** Formats the value for view mode. */
  display?: (value: string) => string
}

/** Any schema with zod's safeParse shape. Keeps this component free of a direct zod import. */
type Schema = {
  safeParse: (data: unknown) =>
    | { success: true }
    | {
        success: false
        error: { issues: { path: PropertyKey[]; message: string }[] }
      }
}

type DetailsContextValue = {
  values: DetailValues
  setValues: (values: DetailValues) => void
  editing: boolean
  setEditing: (editing: boolean) => void
}

const DetailsContext = React.createContext<DetailsContextValue | null>(null)

/** Shares saved values and edit mode between the details card and other parts of the page. */
export function AccountDetailsProvider({
  initialValues,
  children,
}: {
  initialValues: DetailValues
  children: React.ReactNode
}) {
  const [values, setValues] = React.useState(initialValues)
  const [editing, setEditing] = React.useState(false)
  const value = React.useMemo(
    () => ({ values, setValues, editing, setEditing }),
    [values, editing]
  )
  return <DetailsContext value={value}>{children}</DetailsContext>
}

export function useAccountDetails() {
  const context = React.useContext(DetailsContext)
  if (!context) {
    throw new Error(
      "useAccountDetails must be used inside AccountDetailsProvider"
    )
  }
  return context
}

/** Button that opens the details card in edit mode and scrolls to it. */
export function EditDetailsButton({
  targetId,
  className,
}: {
  targetId: string
  className?: string
}) {
  const { editing, setEditing } = useAccountDetails()

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className={cn("h-10", className)}
      disabled={editing}
      onClick={() => {
        setEditing(true)
        document
          .getElementById(targetId)
          ?.scrollIntoView({ behavior: "smooth", block: "start" })
      }}
    >
      <IconPencil aria-hidden />
      Edit Details
    </Button>
  )
}

const groupClass = "h-11 bg-secondary"
const addonIcon = "size-4.5 text-muted-foreground"

type EditableDetailsCardProps = {
  id: string
  title: string
  description: string
  fields: DetailField[]
  schema: Schema
  /**
   * Called with the edited values after they pass validation. Return (or
   * resolve to) an error message to keep the card open and show it.
   */
  onSave?: (
    values: DetailValues
  ) => void | string | null | Promise<void | string | null>
  /** Toast shown after saving. */
  savedMessage?: { title: string; description?: string }
  className?: string
}

/**
 * Details card with a read-only view and an edit mode.
 * Must sit inside AccountDetailsProvider.
 */
export function EditableDetailsCard({
  id,
  title,
  description,
  fields,
  schema,
  onSave,
  savedMessage = { title: "Details updated" },
  className,
}: EditableDetailsCardProps) {
  const { values, setValues, editing, setEditing } = useAccountDetails()
  const [errors, setErrors] = React.useState<Record<string, string>>({})
  const [saving, setSaving] = React.useState(false)
  const formRef = React.useRef<HTMLFormElement>(null)
  const editButtonRef = React.useRef<HTMLButtonElement>(null)
  const headingId = `${id}-title`

  // Focus the first editable field when edit mode opens.
  React.useEffect(() => {
    if (!editing) return
    formRef.current
      ?.querySelector<HTMLInputElement>("input:not([readonly])")
      ?.focus({ preventScroll: true })
  }, [editing])

  function close() {
    setErrors({})
    setEditing(false)
    requestAnimationFrame(() => editButtonRef.current?.focus())
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const submitted: DetailValues = {}
    for (const field of fields) {
      if (field.locked) continue
      const raw = new FormData(form).get(field.name)
      submitted[field.name] = typeof raw === "string" ? raw.trim() : ""
    }

    const result = schema.safeParse(submitted)
    if (!result.success) {
      const next: Record<string, string> = {}
      for (const issue of result.error.issues) {
        next[String(issue.path[0])] ??= issue.message
      }
      setErrors(next)
      form
        .querySelector<HTMLElement>(`[name="${Object.keys(next)[0]}"]`)
        ?.focus()
      return
    }

    const nextValues = { ...values, ...submitted }
    if (onSave) {
      setSaving(true)
      const failure = await onSave(nextValues)
      setSaving(false)
      if (failure) {
        toast.error("Changes not saved", { description: failure })
        return
      }
    }
    setValues(nextValues)
    toast.success(savedMessage.title, {
      description: savedMessage.description,
    })
    close()
  }

  return (
    <Card
      id={id}
      aria-labelledby={headingId}
      className={cn(
        "@container/details scroll-mt-24 [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(7)]",
        className
      )}
    >
      <CardHeader>
        <CardTitle>
          <h2 id={headingId} className="text-xl font-bold">
            {title}
          </h2>
        </CardTitle>
        <CardDescription>
          {editing ? "Update your details, then save." : description}
        </CardDescription>
        {editing ? null : (
          <CardAction>
            <Button
              ref={editButtonRef}
              type="button"
              variant="outline"
              onClick={() => setEditing(true)}
            >
              <IconPencil aria-hidden />
              Edit
            </Button>
          </CardAction>
        )}
      </CardHeader>

      {editing ? (
        <form
          ref={formRef}
          noValidate
          onSubmit={handleSubmit}
          className="contents"
        >
          <CardContent>
            <FieldGroup className="grid grid-cols-1 gap-5 @lg/details:grid-cols-2 @lg/details:gap-x-4">
              {fields.map((field) => (
                <EditField
                  key={field.name}
                  field={field}
                  value={values[field.name] ?? ""}
                  error={errors[field.name]}
                />
              ))}
            </FieldGroup>
          </CardContent>

          <CardFooter className="flex-col-reverse gap-3 border-t bg-transparent sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="ghost"
              size="lg"
              className="h-11 w-full sm:w-auto"
              onClick={close}
            >
              <IconX aria-hidden />
              Cancel
            </Button>
            <Button
              type="submit"
              size="lg"
              disabled={saving}
              className="h-11 w-full px-5 sm:w-auto"
            >
              <IconDeviceFloppy aria-hidden />
              {saving ? "Saving…" : "Save Changes"}
            </Button>
          </CardFooter>
        </form>
      ) : (
        <CardContent>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-3 @lg/details:grid-cols-2 @lg/details:gap-y-4">
            {fields.map((field) => (
              <ViewField
                key={field.name}
                field={field}
                value={values[field.name] ?? ""}
              />
            ))}
          </dl>
        </CardContent>
      )}
    </Card>
  )
}

function ViewField({ field, value }: { field: DetailField; value: string }) {
  const Icon = field.icon
  const shown = value ? (field.display?.(value) ?? value) : ""

  return (
    <div
      className={cn(
        "flex min-w-0 gap-3 rounded-lg border bg-secondary/40 p-3.5",
        field.wide && "@lg/details:col-span-2"
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary-container text-primary">
        <Icon className="size-4.5" aria-hidden />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-muted-foreground">
          {field.label}
        </dt>
        <dd
          className={cn(
            "mt-0.5 flex flex-wrap items-center gap-x-2 font-semibold [overflow-wrap:anywhere]",
            field.mono && "font-mono",
            !shown && "font-normal text-muted-foreground italic"
          )}
        >
          {shown
            ? `${field.prefix ? `${field.prefix} ` : ""}${shown}`
            : "Not added"}
          {field.verified && shown ? (
            <span className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-success">
              <IconCircleCheckFilled className="size-3.5" aria-hidden />
              Verified
            </span>
          ) : null}
        </dd>
      </div>
    </div>
  )
}

function EditField({
  field,
  value,
  error,
}: {
  field: DetailField
  value: string
  error?: string
}) {
  const Icon = field.icon
  const inputId = `detail-${field.name}`
  const helpId = field.help ? `${inputId}-help` : undefined
  const errorId = error ? `${inputId}-error` : undefined
  const describedBy = [helpId, errorId].filter(Boolean).join(" ") || undefined

  return (
    <Field className={cn(field.wide && "@lg/details:col-span-2")}>
      <FieldLabel htmlFor={inputId}>
        {field.label}
        {field.required && !field.locked ? (
          <span aria-hidden className="text-primary">
            *
          </span>
        ) : null}
        {!field.required && !field.locked ? (
          <span className="font-normal text-muted-foreground">(optional)</span>
        ) : null}
      </FieldLabel>
      <InputGroup className={cn(groupClass, field.locked && "bg-muted/60")}>
        <InputGroupInput
          id={inputId}
          name={field.locked ? undefined : field.name}
          type={field.type ?? "text"}
          autoComplete={field.autoComplete}
          defaultValue={field.locked ? undefined : value}
          value={
            field.locked
              ? field.display
                ? field.display(value)
                : value
              : undefined
          }
          readOnly={field.locked}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "md:text-base",
            field.mono && "font-mono",
            field.locked && "text-muted-foreground"
          )}
        />
        <InputGroupAddon>
          {field.prefix ? (
            <InputGroupText className="font-mono">
              {field.prefix}
            </InputGroupText>
          ) : (
            <Icon className={addonIcon} aria-hidden />
          )}
        </InputGroupAddon>
        {field.locked ? (
          <InputGroupAddon align="inline-end">
            {field.verified ? (
              <InputGroupText className="gap-1 font-semibold text-success">
                <IconCircleCheckFilled className="size-4" aria-hidden />
                Verified
              </InputGroupText>
            ) : (
              <IconLock className={addonIcon} aria-label="Locked" />
            )}
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      {field.help ? (
        <FieldDescription id={helpId}>{field.help}</FieldDescription>
      ) : null}
      {error ? <FieldError id={errorId}>{error}</FieldError> : null}
    </Field>
  )
}
