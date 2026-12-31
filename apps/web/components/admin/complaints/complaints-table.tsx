"use client"

import * as React from "react"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import {
  COMPLAINT_STATUS_META,
  complaintCategoryLabel,
  type ComplaintRow,
} from "@/lib/admin/complaints-meta"
import { formatDateTime, timeAgo } from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { ComplaintSheet } from "./complaint-sheet"

/** Complaint inbox; a row opens the full complaint in a side panel. */
export function ComplaintsTable({
  items,
  owners,
}: {
  items: ComplaintRow[]
  owners: { id: string; name: string }[]
}) {
  const [openId, setOpenId] = React.useState<string | null>(null)

  return (
    <>
      <AdminTableCard minWidth="62rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Complaint</TableHead>
            <TableHead className={ADMIN_TH}>Reported by</TableHead>
            <TableHead className={ADMIN_TH}>Driver</TableHead>
            <TableHead className={ADMIN_TH}>Booking</TableHead>
            <TableHead className={ADMIN_TH}>Status</TableHead>
            <TableHead className={ADMIN_TH}>Sent</TableHead>
            <TableHead className={ADMIN_TH}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((c) => {
            const status = COMPLAINT_STATUS_META[c.status]
            const category = complaintCategoryLabel(c.category)
            return (
              <TableRow key={c.id}>
                <TableCell className="max-w-[22rem] py-3">
                  <span className="block font-semibold">{category}</span>
                  <span className="line-clamp-2 text-sm break-words whitespace-normal text-muted-foreground">
                    {c.description}
                  </span>
                </TableCell>
                <TableCell>{c.reporter.name}</TableCell>
                <TableCell>{c.driver?.name ?? "—"}</TableCell>
                <TableCell>
                  {c.booking ? (
                    <span className="font-mono text-xs">{c.booking.code}</span>
                  ) : (
                    "General complaint"
                  )}
                </TableCell>
                <TableCell>
                  <TonePill size="sm" tone={status.tone}>
                    {status.label}
                  </TonePill>
                </TableCell>
                <TableCell
                  className="text-muted-foreground"
                  title={formatDateTime(c.createdAt)}
                >
                  {timeAgo(c.createdAt)}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`View ${category} complaint from ${c.reporter.name}`}
                    onClick={() => setOpenId(c.id)}
                  >
                    View
                  </Button>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </AdminTableCard>
      <ComplaintSheet
        complaint={items.find((c) => c.id === openId) ?? null}
        owners={owners}
        onClose={() => setOpenId(null)}
      />
    </>
  )
}
