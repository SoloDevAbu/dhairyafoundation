import { IconCertificate } from "@tabler/icons-react"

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
  VOLUNTEER_STATUS_META,
  type VolunteerApplication,
} from "@/lib/admin-volunteers-content"

import { TonePill } from "../tone-pill"

export function formatShortDate(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
}

export function VolunteerTable({
  items,
  activeId,
  onOpen,
}: {
  items: VolunteerApplication[]
  activeId: string | null
  onOpen: (id: string) => void
}) {
  return (
    <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
      <Table>
        <TableHeader className="bg-secondary/70">
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-4 font-semibold">Volunteer</TableHead>
            <TableHead className="hidden font-semibold sm:table-cell">
              City
            </TableHead>
            <TableHead className="hidden font-semibold md:table-cell">
              Applied
            </TableHead>
            <TableHead className="pr-4 font-semibold">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={4}
                className="py-10 text-center text-muted-foreground"
              >
                No volunteer applications match these filters.
              </TableCell>
            </TableRow>
          ) : (
            items.map((v) => {
              const active = v.id === activeId
              const meta = VOLUNTEER_STATUS_META[v.status]
              return (
                <TableRow
                  key={v.id}
                  data-state={active ? "selected" : undefined}
                  className={cn(
                    "cursor-pointer data-[state=selected]:bg-secondary/60",
                    active && "shadow-[inset_3px_0_0_var(--primary)]"
                  )}
                  onClick={() => onOpen(v.id)}
                >
                  <TableCell className="py-4 pl-4">
                    <button
                      type="button"
                      className="grid gap-1 text-left outline-none focus-visible:underline"
                      aria-current={active ? "true" : undefined}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpen(v.id)
                      }}
                    >
                      <span className="text-sm font-semibold">{v.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">
                        #{v.id} · {v.phone}
                      </span>
                    </button>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {v.city}
                  </TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">
                    {formatShortDate(v.appliedOn)}
                  </TableCell>
                  <TableCell className="pr-4">
                    <span className="inline-flex items-center gap-1.5">
                      <TonePill tone={meta.tone}>{meta.label}</TonePill>
                      {v.certificateSentOn ? (
                        <IconCertificate
                          className="size-4 text-success"
                          aria-label="Certificate sent"
                        />
                      ) : null}
                    </span>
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
