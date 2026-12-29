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
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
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

type Edits = Partial<Record<SettingKey, string>>

const drivers = (n: number) => `${n} driver${n === 1 ? "" : "s"}`

/** One card of settings. Saves only the changed fields, after a confirm. */
export function SettingsSectionForm({
  sectionId,
  saved,
}: {
  sectionId: string
  saved: SettingsValues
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
    setConfirming(result.changes)
    setOpen(true)
  }

  function save() {
    setFailure(null)
    start(async () => {
      const result = await saveServiceSettings(
        Object.fromEntries(
          confirming.map((c) => [c.field.key, c.after])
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
    <DashboardCard title={section.title} description={section.description}>
      <form onSubmit={review} noValidate className="grid gap-5">
        <div className="grid items-start gap-5 sm:grid-cols-2 xl:grid-cols-3">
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
        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
          {dirty ? (
            <Button
              type="button"
              variant="ghost"
              disabled={pending}
              onClick={reset}
            >
              Undo changes
            </Button>
          ) : null}
          <Button type="submit" disabled={!dirty || pending}>
            Save changes
          </Button>
        </div>
      </form>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Save {section.title} settings?</AlertDialogTitle>
            <AlertDialogDescription>{section.effect}</AlertDialogDescription>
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
            <Button type="button" disabled={pending} onClick={save}>
              {pending ? "Saving…" : "Save changes"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardCard>
  )
}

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
  const hint = field.hint ? (
    <FieldDescription id={`${id}-hint`}>{field.hint}</FieldDescription>
  ) : null

  if (field.kind === "switch") {
    return (
      <Field orientation="horizontal">
        <FieldContent>
          <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
          {hint}
        </FieldContent>
        <Switch
          id={id}
          checked={text === "on"}
          disabled={disabled}
          aria-describedby={describedBy}
          onCheckedChange={(on) => onChange(on ? "on" : "off")}
        />
      </Field>
    )
  }

  if (field.kind === "choice") {
    const options = [...new Set([...field.options, Number(text)])].sort(
      (a, b) => a - b
    )
    return (
      <Field>
        <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
        <NativeSelect
          id={id}
          className="w-full"
          value={text}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => (
            <NativeSelectOption key={option} value={String(option)}>
              {option} {field.unit}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        {hint}
      </Field>
    )
  }

  const prefix = field.kind === "number" ? field.prefix : undefined
  const unit = field.kind === "number" ? field.unit : undefined
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
      <InputGroup>
        {prefix ? (
          <InputGroupAddon>
            <InputGroupText>{prefix}</InputGroupText>
          </InputGroupAddon>
        ) : null}
        <InputGroupInput
          id={id}
          value={text}
          disabled={disabled}
          autoComplete="off"
          inputMode={
            field.kind === "number"
              ? "decimal"
              : field.kind === "phone"
                ? "tel"
                : undefined
          }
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
      {hint}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </Field>
  )
}
