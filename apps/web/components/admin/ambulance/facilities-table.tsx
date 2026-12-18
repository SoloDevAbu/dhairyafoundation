"use client"

import * as React from "react"
import { IconPlus } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components/dialog"
import { Field, FieldDescription, FieldLabel } from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import { Switch } from "@workspace/ui/components/switch"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import type { Facility } from "@/lib/admin-ambulance-content"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"

const CODE_RE = /^[a-z][a-z0-9_]{1,31}$/

/**
 * Facility catalogue (W11): drivers declare facilities from this list and
 * admins verify each one per ambulance. Mock until `admin_manage_facility`.
 */
export function FacilitiesTable({ initial }: { initial: Facility[] }) {
  const [items, setItems] = React.useState(initial)
  const [open, setOpen] = React.useState(false)
  const [code, setCode] = React.useState("")
  const [label, setLabel] = React.useState("")

  const codeTaken = items.some((f) => f.code === code)
  const valid = CODE_RE.test(code) && !codeTaken && label.trim().length >= 2

  const add = () => {
    if (!valid) return
    setItems((list) => [...list, { code, label: label.trim(), active: true, verifiedAmbulances: 0 }])
    toast.success(`${label.trim()} added to the catalogue`)
    setCode("")
    setLabel("")
    setOpen(false)
  }

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <IconPlus aria-hidden /> Add facility
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add facility</DialogTitle>
              <DialogDescription>
                Drivers can declare it; it shows to users only after you verify it on an ambulance.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="facility-label">Label</FieldLabel>
              <Input
                id="facility-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Neonatal incubator"
              />
            </Field>
            <Field data-invalid={code !== "" && (!CODE_RE.test(code) || codeTaken)}>
              <FieldLabel htmlFor="facility-code">Code</FieldLabel>
              <Input
                id="facility-code"
                className="font-mono"
                value={code}
                onChange={(e) => setCode(e.target.value.toLowerCase())}
                placeholder="neonatal"
              />
              <FieldDescription>
                {codeTaken
                  ? "This code already exists."
                  : "Lowercase letters, numbers and _ . Cannot be changed later."}
              </FieldDescription>
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={add} disabled={!valid}>
                Add
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <AdminTableCard minWidth="36rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Facility</TableHead>
            <TableHead className={ADMIN_TH}>Code</TableHead>
            <TableHead className={`${ADMIN_TH} text-right`}>Verified ambulances</TableHead>
            <TableHead className={ADMIN_TH}>Active</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((f) => (
            <TableRow key={f.code}>
              <TableCell className="font-medium">{f.label}</TableCell>
              <TableCell className="font-mono text-sm text-muted-foreground">{f.code}</TableCell>
              <TableCell className="text-right font-mono">{f.verifiedAmbulances}</TableCell>
              <TableCell>
                <Switch
                  checked={f.active}
                  onCheckedChange={(active) => {
                    setItems((list) =>
                      list.map((x) => (x.code === f.code ? { ...x, active } : x))
                    )
                    toast.success(`${f.label} ${active ? "activated" : "hidden from new declarations"}`)
                  }}
                  aria-label={`${f.label} active`}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </AdminTableCard>
    </div>
  )
}
