"use client"

import * as React from "react"
import { toast } from "sonner"

import type { AdminUpdateServiceSettingsInput } from "@workspace/shared"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@workspace/ui/components/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@workspace/ui/components/input-group"
import { Switch } from "@workspace/ui/components/switch"

import { saveServiceSettings } from "@/lib/admin/settings-actions"
import {
  readChanges,
  SETTINGS_SECTIONS,
  showSetting,
  toInput,
  type SettingChange,
  type SettingField,
  type SettingKey,
  type SettingsValues,
} from "@/lib/admin/settings-meta"

import { DashboardCard } from "../dashboard-card"

/** Label and box side by side; stacked on a phone. */
const SETTING_ROW =
  "grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_16rem] sm:items-center sm:gap-6"

type Edits = Partial<Record<SettingKey, string>>

const drivers = (n: number) => `${n} driver${n === 1 ? "" : "s"}`

/** One card of settings. Saves only the changed fields. */
export function SettingsSectionForm({
  sectionId,
  saved,
  children,
}: {
  sectionId: string
  saved: SettingsValues
  /** Extra row above the fields. */
  children?: React.ReactNode
}) {
  const section = SETTINGS_SECTIONS.find((s) => s.id === sectionId)!
  const [edits, setEdits] = React.useState<Edits>({})
  const [errors, setErrors] = React.useState<Edits>({})
  const [confirming, setConfirming] = React.useState<SettingChange[]>([])
  const [open, setOpen] = React.useState(false)
  const [failure, setFailure] = React.useState<string | null>(null)
  const [pending, start] = React.useTransition()

  const textOf = (field: SettingField) =>
    edits[field.key] ?? toInput(field, saved[field.key])
  const dirty = section.fields.some(
    (f) => textOf(f) !== toInput(f, saved[f.key])
  )

  function edit(key: SettingKey, value: string) {
    setEdits((current) => ({ ...current, [key]: value }))
    setErrors((current) => ({ ...current, [key]: undefined }))
  }

  function reset() {
    setEdits({})
    setErrors({})
    setFailure(null)
  }

  function review(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dirty || pending) return
    const result = readChanges(section, saved, edits)
    setErrors(result.errors)
    const firstError = section.fields.find((f) => result.errors[f.key])
    if (firstError) {
      document.getElementById(`setting-${firstError.key}`)?.focus()
      return
    }
    // Only spaces or formatting changed: nothing to save.
    if (result.changes.length === 0) return reset()
    setFailure(null)
    if (!section.confirm) return save(result.changes)
    setConfirming(result.changes)
    setOpen(true)
  }

  function save(changes: SettingChange[]) {
    setFailure(null)
    start(async () => {
      const result = await saveServiceSettings(
        Object.fromEntries(
          changes.map((c) => [c.field.key, c.after])
        ) as AdminUpdateServiceSettingsInput
      )
      if ("error" in result) {
        setFailure(result.error)
        return
      }
      const effects = [
        result.blocked ? `${drivers(result.blocked)} blocked` : "",
        result.unblocked ? `${drivers(result.unblocked)} unblocked` : "",
      ].filter(Boolean)
      toast.success(`${section.title} saved`, {
        description: effects.join(", ") || undefined,
      })
      reset()
      setOpen(false)
    })
  }

  return (
    <DashboardCard title={section.title} contentClassName="-my-3 pt-0">
      {children}
      <form onSubmit={review} noValidate>
        <div className="divide-y">
          {section.fields.map((field) => (
            <SettingInput
              key={field.key}
              field={field}
              text={textOf(field)}
              error={errors[field.key]}
              disabled={pending}
              onChange={(value) => edit(field.key, value)}
            />
          ))}
        </div>
        {dirty ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
            {failure && !open ? (
              <FieldError className="mr-auto">{failure}</FieldError>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={reset}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        ) : null}
      </form>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save {section.title}?</AlertDialogTitle>
            <AlertDialogDescription>{section.confirm}</AlertDialogDescription>
          </AlertDialogHeader>
          <dl className="grid max-h-72 gap-3 overflow-y-auto text-sm">
            {confirming.map(({ field, before, after }) => (
              <div
                key={field.key}
                className="grid gap-0.5 border-b pb-3 last:border-0 last:pb-0"
              >
                <dt className="text-muted-foreground">{field.label}</dt>
                <dd className="break-words">
                  <span className="text-muted-foreground line-through">
                    {showSetting(field, before)}
                  </span>{" "}
                  <span aria-hidden>→</span>{" "}
                  <span className="font-semibold">
                    {showSetting(field, after)}
                  </span>
                </dd>
              </div>
            ))}
          </dl>
          {failure ? <FieldError>{failure}</FieldError> : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <Button
              type="button"
              disabled={pending}
              onClick={() => save(confirming)}
            >
              {pending ? "Saving…" : "Save"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardCard>
  )
}

/** One row: the name on the left, the box on the right. */
function SettingInput({
  field,
  text,
  error,
  disabled,
  onChange,
}: {
  field: SettingField
  text: string
  error?: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  const id = `setting-${field.key}`
  const describedBy =
    [field.hint ? `${id}-hint` : "", error ? `${id}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined
  const isSwitch = field.kind === "switch"
  const prefix = field.kind === "number" ? field.prefix : undefined
  const unit = field.kind === "number" ? field.unit : undefined

  return (
    <Field
      data-invalid={error ? true : undefined}
      orientation={isSwitch ? "horizontal" : "vertical"}
      className={isSwitch ? "py-4" : SETTING_ROW}
    >
      <FieldContent>
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        {field.hint ? (
          <FieldDescription id={`${id}-hint`}>{field.hint}</FieldDescription>
        ) : null}
      </FieldContent>
      {isSwitch ? (
        <Switch
          id={id}
          checked={text === "on"}
          disabled={disabled}
          aria-describedby={describedBy}
          onCheckedChange={(on) => onChange(on ? "on" : "off")}
        />
      ) : (
        <div className="grid gap-1.5">
          <InputGroup>
            {prefix ? (
              <InputGroupAddon>
                <InputGroupText>{prefix}</InputGroupText>
              </InputGroupAddon>
            ) : null}
            <InputGroupInput
              id={id}
              value={text}
              placeholder={field.kind === "number" ? undefined : "Not set"}
              disabled={disabled}
              autoComplete="off"
              inputMode={field.kind === "number" ? "decimal" : undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              onChange={(event) => onChange(event.target.value)}
            />
            {unit ? (
              <InputGroupAddon align="inline-end">
                <InputGroupText>{unit}</InputGroupText>
              </InputGroupAddon>
            ) : null}
          </InputGroup>
          {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
        </div>
      )}
    </Field>
  )
}
