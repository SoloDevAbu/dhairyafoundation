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
  AID_STATUS_META,
  URGENCY_META,
  type AidApplication,
} from "@/lib/admin/aid-meta"
import { formatDateTime, timeAgo } from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { formatValue } from "../format"
import { TonePill } from "../tone-pill"

/** Aid applications; the arrow (or the row) opens the case. */
export function AidApplicationsTable({ items }: { items: AidApplication[] }) {
  const router = useRouter()

  return (
    <AdminTableCard minWidth="62rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Patient</TableHead>
          <TableHead className={ADMIN_TH}>Treatment</TableHead>
          <TableHead className={ADMIN_TH}>Hospital</TableHead>
          <TableHead className={cn(ADMIN_TH, "text-right")}>
            Requested
          </TableHead>
          <TableHead className={ADMIN_TH}>Urgency</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Verifier</TableHead>
          <TableHead className={cn(ADMIN_TH, "w-12")}>
            <span className="sr-only">Open</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((app) => {
          const status = AID_STATUS_META[app.status]
          const urgency = URGENCY_META[app.urgency]
          const href = `/admin/aid-applications/${app.reference}`
          return (
            <TableRow
              key={app.id}
              className="group cursor-pointer"
              onClick={() => router.push(href)}
            >
              <TableCell className="py-3">
                <span className="grid min-w-0">
                  <span className="truncate font-semibold">{app.patient}</span>
                  <span className="text-xs text-muted-foreground">
                    <span className="font-mono">{app.reference}</span> ·{" "}
                    {app.source}
                  </span>
                </span>
              </TableCell>
              <TableCell className="max-w-56">
                <span className="line-clamp-2 text-sm">{app.treatment}</span>
              </TableCell>
              <TableCell className="max-w-64">
                <span className="grid min-w-0">
                  <span className="truncate text-sm">{app.hospital}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {app.city}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-right font-mono whitespace-nowrap tabular-nums">
                {formatValue(app.amountRequested, "inr")}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid justify-items-start gap-0.5">
                  <TonePill size="sm" tone={urgency.tone}>
                    {urgency.label}
                  </TonePill>
                  <span
                    className="text-xs text-muted-foreground"
                    title={formatDateTime(app.createdAt)}
                  >
                    {timeAgo(app.createdAt)}
                  </span>
                </span>
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={status.tone}>
                  {status.label}
                </TonePill>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {app.verifier ? (
                  <span className="text-sm">{app.verifier}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Not started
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
                    aria-label={`Open application ${app.reference} for ${app.patient}`}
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
