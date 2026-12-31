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

import { CATEGORY_LABELS, ratePerKm } from "@/lib/admin/driver-review-meta"
import {
  formatPaise,
  formatPhone,
  RIDER_STATUS_META,
  timeAgo,
  vehicleTypeLabel,
} from "@/lib/admin/rider-meta"
import type { RiderRow } from "@/lib/admin/riders"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"
import { RiderAvatar } from "./rider-avatar"

/** Riders; the arrow (or the row) opens the rider's profile. */
export function RidersTable({ items }: { items: RiderRow[] }) {
  const router = useRouter()

  return (
    <AdminTableCard minWidth="62rem">
      <TableHeader>
        <TableRow>
          <TableHead className={ADMIN_TH}>Rider</TableHead>
          <TableHead className={ADMIN_TH}>Vehicle</TableHead>
          <TableHead className={ADMIN_TH}>City</TableHead>
          <TableHead className={ADMIN_TH}>Status</TableHead>
          <TableHead className={ADMIN_TH}>Availability</TableHead>
          <TableHead className={ADMIN_TH}>Dues</TableHead>
          <TableHead className={cn(ADMIN_TH, "w-12")}>
            <span className="sr-only">Open</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((r) => {
          const status = RIDER_STATUS_META[r.approvalStatus]
          const href = `/admin/riders/${r.id}`
          return (
            <TableRow
              key={r.id}
              className="group cursor-pointer"
              // Mouse convenience; keyboard users tab to the arrow link.
              onClick={() => router.push(href)}
            >
              <TableCell className="py-3">
                <span className="flex min-w-0 items-center gap-3">
                  <RiderAvatar name={r.name} />
                  <span className="grid min-w-0">
                    <span className="truncate font-semibold">{r.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatPhone(r.phone)}
                    </span>
                  </span>
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid">
                  <span className="font-mono text-sm">
                    {r.ambulance?.registrationNumber ?? r.vehicleNumber ?? "—"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.ambulance
                      ? `${CATEGORY_LABELS[r.ambulance.category]}${
                          r.ratePaisePerKm
                            ? ` · ${ratePerKm(r.ratePaisePerKm)}`
                            : ""
                        }`
                      : vehicleTypeLabel(r.vehicleType)}
                  </span>
                </span>
              </TableCell>
              <TableCell className="text-sm">
                {r.cities.join(", ") || "—"}
              </TableCell>
              <TableCell>
                <TonePill size="sm" tone={status.tone}>
                  {status.label}
                </TonePill>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid justify-items-start gap-0.5">
                  {r.ambulance ? (
                    <TonePill
                      size="sm"
                      tone={r.requestsEnabled ? "success" : "neutral"}
                    >
                      {r.requestsEnabled ? "Requests on" : "Requests off"}
                    </TonePill>
                  ) : (
                    <TonePill
                      size="sm"
                      tone={r.isOnline ? "success" : "neutral"}
                    >
                      {r.isOnline ? "Online" : "Offline"}
                    </TonePill>
                  )}
                  <span className="text-xs text-muted-foreground">
                    Location {timeAgo(r.lastLocationAt)}
                  </span>
                </span>
              </TableCell>
              <TableCell className="whitespace-nowrap">
                <span className="grid justify-items-start gap-0.5">
                  <span className="text-sm tabular-nums">
                    {formatPaise(r.commissionDuePaise)}
                  </span>
                  {r.isDuesBlocked ? (
                    <TonePill size="sm" tone="primary">
                      Blocked for dues
                    </TonePill>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {r.unpaidCashRides} unpaid cash ride
                      {r.unpaidCashRides === 1 ? "" : "s"}
                    </span>
                  )}
                </span>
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
                    aria-label={`Open profile of ${r.name}`}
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
