import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import {
  OPEN_STATUSES,
  type DonorApplication,
} from "@/lib/admin-donor-applications-content"

import { ApplicationStatusBadge } from "./application-status-badge"

type ApplicationTableProps = {
  items: DonorApplication[]
  activeId: string | null
  onOpen: (id: string) => void
  selected: Set<string>
  onToggle: (id: string, checked: boolean) => void
  onToggleAll: (checked: boolean) => void
}

export function ApplicationTable({
  items,
  activeId,
  onOpen,
  selected,
  onToggle,
  onToggleAll,
}: ApplicationTableProps) {
  // Only undecided applications can be bulk-approved.
  const selectable = items.filter((a) => OPEN_STATUSES.includes(a.status))
  const allChecked =
    selectable.length > 0 && selectable.every((a) => selected.has(a.id))
  const someChecked = selectable.some((a) => selected.has(a.id))

  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader className="bg-secondary/70">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10 pl-4">
              <Checkbox
                aria-label="Select all open applications"
                checked={
                  allChecked ? true : someChecked ? "indeterminate" : false
                }
                disabled={selectable.length === 0}
                onCheckedChange={(c) => onToggleAll(c === true)}
              />
            </TableHead>
            <TableHead className="font-semibold">Applicant</TableHead>
            <TableHead className="font-semibold">Group</TableHead>
            <TableHead className="hidden font-semibold sm:table-cell">
              City
            </TableHead>
            <TableHead className="pr-4 font-semibold">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={5}
                className="py-10 text-center text-muted-foreground"
              >
                No applications match these filters.
              </TableCell>
            </TableRow>
          ) : (
            items.map((app) => {
              const active = app.id === activeId
              const open = OPEN_STATUSES.includes(app.status)
              return (
                <TableRow
                  key={app.id}
                  data-state={active ? "selected" : undefined}
                  className={cn(
                    "cursor-pointer data-[state=selected]:bg-secondary/60",
                    active && "shadow-[inset_3px_0_0_var(--primary)]"
                  )}
                  onClick={() => onOpen(app.id)}
                >
                  <TableCell
                    className="pl-4"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Checkbox
                      aria-label={`Select ${app.name}`}
                      checked={selected.has(app.id)}
                      disabled={!open}
                      onCheckedChange={(c) => onToggle(app.id, c === true)}
                    />
                  </TableCell>
                  <TableCell className="py-4">
                    <button
                      type="button"
                      className="grid gap-1 text-left outline-none focus-visible:underline"
                      aria-current={active ? "true" : undefined}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpen(app.id)
                      }}
                    >
                      <span className="text-sm font-semibold">{app.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        #{app.id} · {app.phone}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="font-mono text-base font-bold text-primary">
                    {app.bloodGroup}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {app.city}
                  </TableCell>
                  <TableCell className="pr-4">
                    <ApplicationStatusBadge status={app.status} />
                  </TableCell>
                </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
    </div>
  )
}
