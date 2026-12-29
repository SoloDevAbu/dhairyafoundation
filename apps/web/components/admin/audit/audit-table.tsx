"use client"

import * as React from "react"
import Link from "next/link"

import { Button } from "@workspace/ui/components/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui/components/sheet"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import type { AuditRow } from "@/lib/admin/audit-meta"
import { formatDateTime, timeAgo } from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"

const summary = (row: AuditRow) =>
  row.changes.length === 0
    ? "—"
    : row.changes.length === 1
      ? `${row.changes[0]!.label}: ${row.changes[0]!.after}`
      : `${row.changes[0]!.label} and ${row.changes.length - 1} more`

/** Audit log rows; "Details" opens what changed in a side panel. */
export function AuditTable({ items }: { items: AuditRow[] }) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const open = items.find((row) => row.id === openId) ?? null

  return (
    <>
      <AdminTableCard minWidth="56rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>When</TableHead>
            <TableHead className={ADMIN_TH}>Who</TableHead>
            <TableHead className={ADMIN_TH}>Activity</TableHead>
            <TableHead className={ADMIN_TH}>Changed</TableHead>
            <TableHead className={ADMIN_TH}>
              <span className="sr-only">Details</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="py-3">
                <span className="block">{formatDateTime(row.at)}</span>
                <span className="text-xs text-muted-foreground">
                  {timeAgo(row.at)}
                </span>
              </TableCell>
              <TableCell className="max-w-48 truncate font-medium">
                {row.actor}
              </TableCell>
              <TableCell className="max-w-80 whitespace-normal">
                <span className="block">{row.title}</span>
                {row.reason ? (
                  <span className="line-clamp-2 text-xs break-words text-muted-foreground">
                    {row.reason}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="max-w-72 truncate text-muted-foreground">
                {summary(row)}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setOpenId(row.id)}
                  aria-label={`Details: ${row.title} by ${row.actor}`}
                >
                  Details
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </AdminTableCard>

      <Sheet
        open={open !== null}
        onOpenChange={(next) => !next && setOpenId(null)}
      >
        <SheetContent className="w-full gap-0 sm:max-w-lg">
          {open ? (
            <>
              <SheetHeader className="border-b">
                <SheetTitle>{open.title}</SheetTitle>
                <SheetDescription>
                  {open.actor} · {formatDateTime(open.at)}
                </SheetDescription>
              </SheetHeader>
              <div className="grid flex-1 content-start gap-5 overflow-y-auto p-4 text-sm">
                {open.reason ? (
                  <div className="grid gap-1">
                    <h3 className="font-semibold">Reason</h3>
                    <p className="break-words">{open.reason}</p>
                  </div>
                ) : null}
                <div className="grid gap-3">
                  <h3 className="font-semibold">What changed</h3>
                  {open.changes.length === 0 ? (
                    <p className="text-muted-foreground">
                      No field changes were saved for this activity.
                    </p>
                  ) : (
                    <dl className="grid gap-3">
                      {open.changes.map((change) => (
                        <div
                          key={change.label}
                          className="grid gap-1 rounded-lg bg-secondary/60 p-3"
                        >
                          <dt className="text-xs font-medium text-muted-foreground">
                            {change.label}
                          </dt>
                          <dd className="break-words">
                            <span className="text-muted-foreground">
                              {change.before}
                            </span>{" "}
                            <span aria-label="changed to">→</span>{" "}
                            <span className="font-semibold">
                              {change.after}
                            </span>
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              </div>
              {open.href ? (
                <SheetFooter className="border-t">
                  <Button asChild variant="outline">
                    <Link href={open.href}>Open page</Link>
                  </Button>
                </SheetFooter>
              ) : null}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
