"use client"

import * as React from "react"
import { IconPencil, IconPlus } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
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
import { Switch } from "@workspace/ui/components/switch"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { Textarea } from "@workspace/ui/components/textarea"

import {
  CSR_CATEGORIES,
  CSR_STATUS_META,
  type CsrCategory,
  type CsrItem,
  type CsrItemKind,
  type CsrItemStatus,
  formatCsrDate,
  formatInrShort,
} from "@/lib/csr-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

type FormValues = {
  kind: CsrItemKind
  title: string
  category: CsrCategory
  goal: string
  location: string
  city: string
  budgetInr: string
  raisedInr: string
  status: CsrItemStatus
  startDate: string
  published: boolean
}
type Errors = Partial<Record<keyof FormValues, string>>

const EMPTY: FormValues = {
  kind: "project",
  title: "",
  category: "Blood donation",
  goal: "",
  location: "",
  city: "Yavatmal",
  budgetInr: "",
  raisedInr: "0",
  status: "open",
  startDate: "",
  published: false,
}

const toValues = (i: CsrItem): FormValues => ({
  ...i,
  budgetInr: String(i.budgetInr),
  raisedInr: String(i.raisedInr),
})

function validate(v: FormValues): Errors {
  const e: Errors = {}
  if (v.title.trim().length < 5) e.title = "At least 5 characters."
  if (v.goal.trim().length < 10) e.goal = "Say what the money achieves."
  if (v.location.trim().length < 2) e.location = "Required."
  if (v.city.trim().length < 2) e.city = "Required."
  const budget = Number(v.budgetInr)
  if (!Number.isInteger(budget) || budget <= 0)
    e.budgetInr = "Whole rupees, above 0."
  const raised = Number(v.raisedInr)
  if (!Number.isInteger(raised) || raised < 0) e.raisedInr = "Whole rupees."
  else if (budget > 0 && raised > budget)
    e.raisedInr = "Cannot exceed the budget."
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.startDate)) e.startDate = "Pick a date."
  return e
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)

type Filter = "all" | CsrItemKind

/**
 * CSR projects and events catalogue: create, edit and publish to /csr.
 * Mock: local state only. TODO(data): CSR item RPCs + revalidatePath("/csr").
 */
export function CsrProjectsWorkspace({ initial }: { initial: CsrItem[] }) {
  const [items, setItems] = React.useState(initial)
  const [filter, setFilter] = React.useState<Filter>("all")
  const [editing, setEditing] = React.useState<string | "new" | null>(null)
  const [values, setValues] = React.useState<FormValues>(EMPTY)
  const [errors, setErrors] = React.useState<Errors>({})

  const open = (item?: CsrItem) => {
    setValues(item ? toValues(item) : EMPTY)
    setErrors({})
    setEditing(item ? item.id : "new")
  }

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }))

  const save = () => {
    const e = validate(values)
    setErrors(e)
    if (Object.keys(e).length > 0) return
    const next: Omit<CsrItem, "id"> = {
      ...values,
      title: values.title.trim(),
      goal: values.goal.trim(),
      location: values.location.trim(),
      city: values.city.trim(),
      budgetInr: Number(values.budgetInr),
      raisedInr: Number(values.raisedInr),
    }
    if (editing === "new") {
      let id = slug(next.title) || "csr-item"
      while (items.some((i) => i.id === id)) id = `${id}-2`
      setItems((list) => [{ id, ...next }, ...list])
      toast.success(
        `${next.title} created${next.published ? " and published" : " as a draft"}`
      )
    } else {
      setItems((list) =>
        list.map((i) => (i.id === editing ? { ...i, ...next } : i))
      )
      toast.success("Changes saved")
    }
    setEditing(null)
  }

  const shown =
    filter === "all" ? items : items.filter((i) => i.kind === filter)
  const count = (f: Filter) =>
    f === "all" ? items.length : items.filter((i) => i.kind === f).length

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1" role="group" aria-label="Filter by type">
          {(["all", "project", "event"] as const).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "ghost"}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All" : f === "project" ? "Projects" : "Events"}
              <span className="font-mono text-xs opacity-70">{count(f)}</span>
            </Button>
          ))}
        </div>
        <Button onClick={() => open()}>
          <IconPlus aria-hidden /> New project or event
        </Button>
      </div>

      <AdminTableCard minWidth="64rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Title</TableHead>
            <TableHead className={ADMIN_TH}>Type</TableHead>
            <TableHead className={ADMIN_TH}>City</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Budget</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Raised</TableHead>
            <TableHead className={ADMIN_TH}>Status</TableHead>
            <TableHead className={ADMIN_TH}>Date</TableHead>
            <TableHead className={ADMIN_TH}>On website</TableHead>
            <TableHead className={ADMIN_TH}>
              <span className="sr-only">Edit</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((i) => {
            const meta = CSR_STATUS_META[i.status]
            return (
              <TableRow key={i.id}>
                <TableCell className="max-w-80">
                  <p className="truncate font-medium">{i.title}</p>
                  <p className="text-xs text-muted-foreground">{i.category}</p>
                </TableCell>
                <TableCell className="text-sm capitalize">{i.kind}</TableCell>
                <TableCell className="text-sm">{i.city}</TableCell>
                <TableCell className="text-right font-mono">
                  {formatInrShort(i.budgetInr)}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {formatInrShort(i.raisedInr)}
                </TableCell>
                <TableCell>
                  <TonePill tone={meta.tone}>{meta.label}</TonePill>
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap">
                  {formatCsrDate(i.startDate)}
                </TableCell>
                <TableCell>
                  <Switch
                    checked={i.published}
                    onCheckedChange={(published) => {
                      setItems((list) =>
                        list.map((x) =>
                          x.id === i.id ? { ...x, published } : x
                        )
                      )
                      toast.success(
                        published
                          ? `${i.title} is live on /csr`
                          : `${i.title} hidden from the website`
                      )
                    }}
                    aria-label={`Show ${i.title} on the website`}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    onClick={() => open(i)}
                    aria-label={`Edit ${i.title}`}
                  >
                    <IconPencil aria-hidden />
                  </Button>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </AdminTableCard>

      <Dialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing === "new"
                ? "New CSR project or event"
                : "Edit CSR project or event"}
            </DialogTitle>
            <DialogDescription>
              Published items show on the public CSR page with their budget and
              progress.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="csr-kind">Type</FieldLabel>
                <NativeSelect
                  id="csr-kind"
                  className="w-full"
                  value={values.kind}
                  onChange={(e) => set("kind", e.target.value as CsrItemKind)}
                >
                  <NativeSelectOption value="project">
                    Project
                  </NativeSelectOption>
                  <NativeSelectOption value="event">
                    CSR event
                  </NativeSelectOption>
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="csr-category">Category</FieldLabel>
                <NativeSelect
                  id="csr-category"
                  className="w-full"
                  value={values.category}
                  onChange={(e) =>
                    set("category", e.target.value as CsrCategory)
                  }
                >
                  {CSR_CATEGORIES.map((c) => (
                    <NativeSelectOption key={c} value={c}>
                      {c}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <Field data-invalid={!!errors.title}>
              <FieldLabel htmlFor="csr-title">Title</FieldLabel>
              <Input
                id="csr-title"
                value={values.title}
                onChange={(e) => set("title", e.target.value)}
                aria-invalid={!!errors.title}
              />
              <FieldError>{errors.title}</FieldError>
            </Field>
            <Field data-invalid={!!errors.goal}>
              <FieldLabel htmlFor="csr-goal">Goal</FieldLabel>
              <Textarea
                id="csr-goal"
                rows={3}
                value={values.goal}
                onChange={(e) => set("goal", e.target.value)}
                aria-invalid={!!errors.goal}
              />
              <FieldError>{errors.goal}</FieldError>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.location}>
                <FieldLabel htmlFor="csr-location">Location</FieldLabel>
                <Input
                  id="csr-location"
                  value={values.location}
                  onChange={(e) => set("location", e.target.value)}
                  aria-invalid={!!errors.location}
                />
                <FieldError>{errors.location}</FieldError>
              </Field>
              <Field data-invalid={!!errors.city}>
                <FieldLabel htmlFor="csr-city">City</FieldLabel>
                <Input
                  id="csr-city"
                  value={values.city}
                  onChange={(e) => set("city", e.target.value)}
                  aria-invalid={!!errors.city}
                />
                <FieldError>{errors.city}</FieldError>
              </Field>
              <Field data-invalid={!!errors.budgetInr}>
                <FieldLabel htmlFor="csr-budget">Budget (₹)</FieldLabel>
                <Input
                  id="csr-budget"
                  inputMode="numeric"
                  className="font-mono"
                  value={values.budgetInr}
                  onChange={(e) =>
                    set("budgetInr", e.target.value.replace(/\D/g, ""))
                  }
                  aria-invalid={!!errors.budgetInr}
                />
                <FieldError>{errors.budgetInr}</FieldError>
              </Field>
              <Field data-invalid={!!errors.raisedInr}>
                <FieldLabel htmlFor="csr-raised">Raised so far (₹)</FieldLabel>
                <Input
                  id="csr-raised"
                  inputMode="numeric"
                  className="font-mono"
                  value={values.raisedInr}
                  onChange={(e) =>
                    set("raisedInr", e.target.value.replace(/\D/g, ""))
                  }
                  aria-invalid={!!errors.raisedInr}
                />
                <FieldError>{errors.raisedInr}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="csr-status">Status</FieldLabel>
                <NativeSelect
                  id="csr-status"
                  className="w-full"
                  value={values.status}
                  onChange={(e) =>
                    set("status", e.target.value as CsrItemStatus)
                  }
                >
                  {(Object.keys(CSR_STATUS_META) as CsrItemStatus[]).map(
                    (s) => (
                      <NativeSelectOption key={s} value={s}>
                        {CSR_STATUS_META[s].label}
                      </NativeSelectOption>
                    )
                  )}
                </NativeSelect>
              </Field>
              <Field data-invalid={!!errors.startDate}>
                <FieldLabel htmlFor="csr-date">
                  {values.kind === "event" ? "Event date" : "Planned start"}
                </FieldLabel>
                <Input
                  id="csr-date"
                  type="date"
                  value={values.startDate}
                  onChange={(e) => set("startDate", e.target.value)}
                  aria-invalid={!!errors.startDate}
                />
                <FieldError>{errors.startDate}</FieldError>
              </Field>
            </div>
            <Field orientation="horizontal">
              <Switch
                id="csr-published"
                checked={values.published}
                onCheckedChange={(v) => set("published", v)}
              />
              <FieldLabel htmlFor="csr-published">
                Show on the public CSR page
              </FieldLabel>
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button onClick={save}>
              {editing === "new" ? "Create" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
