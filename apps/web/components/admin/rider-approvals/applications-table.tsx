"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { IconChevronRight } from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import {
  APPLICATION_SOURCE_LABELS,
  formatDay,
  formatPhone,
  RIDER_STATUS_META,
  timeAgo,
  vehicleTypeLabel,
} from "@/lib/admin/rider-meta"
import type { RiderApplicationRow } from "@/lib/admin/riders"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { RiderAvatar } from "../riders/rider-avatar"

/** Rider applications; the arrow (or the row) opens the review page. */
export function ApplicationsTable({ items }: { items: RiderApplicationRow[] }) {
  const router = useRouter()

  return (
    <AdminTableCard minWidth="52rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Applicant</TableHead>
          <TableHead className={ADMIN_TH}>Vehicle</TableHead>
          <TableHead className={ADMIN_TH}>Area</TableHead>
          <TableHead className={ADMIN_TH}>Applied</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={cn(ADMIN_TH, "w-12")}>
            <span className="sr-only">Review</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((a) => {
          const status = RIDER_STATUS_META[a.status]
          const href = `/admin/rider-approvals/${a.id}`
          return (
            <TableRow
              key={a.id}
              className="group cursor-pointer"
              // Mouse convenience; keyboard users tab to the arrow link.
              onClick={() => router.push(href)}
            >
              <TableCell className="py-3">
                <span className="flex min-w-0 items-center gap-3">
                  <RiderAvatar name={a.name} />
                  <span className="grid min-w-0">
                    <span className="truncate font-semibold">{a.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatPhone(a.phone)}
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid">
                  <span className="font-mono text-sm">{a.vehicleNumber}</span>
                  <span className="text-xs text-muted-foreground">
                    {vehicleTypeLabel(a.vehicleType)}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-sm">
                <span className="grid">
                  <span>{a.cityArea}</span>
                  <span className="text-xs text-muted-foreground">
                    {APPLICATION_SOURCE_LABELS[a.source] ?? a.source}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                <span className="grid">
                  <span>{formatDay(a.createdAt)}</span>
                  <span className="text-xs text-muted-foreground">
                    {timeAgo(a.createdAt)}
                  </span>
                </span>
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={status.tone}>
                  {status.label}
                </TonePill>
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
                    aria-label={`Review application of ${a.name}`}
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
