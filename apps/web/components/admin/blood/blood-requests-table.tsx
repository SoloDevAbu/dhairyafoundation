"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { IconBell, IconChevronRight } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import type { BloodRequestRow } from "@/lib/admin/blood"
import { formatDateTime, formatPhone, timeAgo } from "@/lib/admin/rider-meta"
import {
  BLOOD_REQUEST_STATUS_META,
  formatBloodGroup,
  URGENCY_LABELS,
  URGENCY_TONES,
} from "@/lib/blood-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Blood requests; the arrow (or the row) opens the request. */
export function BloodRequestsTable({ items }: { items: BloodRequestRow[] }) {
  const router = useRouter()

  return (
    <AdminTableCard minWidth="60rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Patient</TableHead>
          <TableHead className={ADMIN_TH}>Blood</TableHead>
          <TableHead className={ADMIN_TH}>Hospital</TableHead>
          <TableHead className={ADMIN_TH}>Urgency</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Donor alert</TableHead>
          <TableHead className={cn(ADMIN_TH, "w-12")}>
            <span className="sr-only">Open</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => {
          const status = BLOOD_REQUEST_STATUS_META[r.status]
          const href = `/admin/blood-requests/${r.id}`
          return (
            <TableRow
              key={r.id}
              className="group cursor-pointer"
              onClick={() => router.push(href)}
            >
              <TableCell className="py-3">
                <span className="grid min-w-0">
                  <span className="truncate font-semibold">
                    {r.patientName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.requesterName} ·{" "}
                    <span className="font-mono">
                      {formatPhone(r.requesterPhone)}
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid">
                  <span className="font-bold text-primary">
                    {formatBloodGroup(r.bloodGroup)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.units} unit{r.units === 1 ? "" : "s"}
                  </span>
                </span>
              </TableCell>
              <TableCell className="max-w-64">
                <span className="grid min-w-0">
                  <span className="truncate text-sm">{r.hospitalName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {r.hospitalAddress}
                  </span>
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid justify-items-start gap-0.5">
                  <TonePill size="sm" tone={URGENCY_TONES[r.urgency]}>
                    {URGENCY_LABELS[r.urgency]}
                  </TonePill>
                  <span
                    className="text-xs text-muted-foreground"
                    title={formatDateTime(r.createdAt)}
                  >
                    {timeAgo(r.createdAt)}
                  </span>
                </span>
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={status.tone}>
                  {status.label}
                </TonePill>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {r.broadcastAt ? (
                  <span className="inline-flex items-center gap-1.5 text-sm">
                    <IconBell className="size-4 text-success" aria-hidden />
                    {r.notifiedCount} notified
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Not sent
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  asChild
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground group-hover:bg-secondary group-hover:text-primary"
                >
                  <Link
                    href={href}
                    aria-label={`Open request for ${r.patientName}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <IconChevronRight aria-hidden />
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </AdminTableCard>
  )
}
