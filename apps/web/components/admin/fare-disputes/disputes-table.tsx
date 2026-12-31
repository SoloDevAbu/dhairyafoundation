"use client"

import * as React from "react"
import Link from "next/link"

import { Button } from "@workspace/ui/components/button"
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import { fareGaps, type DisputeRow } from "@/lib/admin/fare-disputes-meta"
import { formatDateTime, formatPaise } from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { DisputeSheet } from "./dispute-sheet"

const NUM = "text-right font-mono text-sm"

const money = (paise: number | null) =>
  paise === null ? "—" : formatPaise(paise)

/** Fare dispute queue; a row opens the full dispute in a side panel. */
export function DisputesTable({ items }: { items: DisputeRow[] }) {
  const [openId, setOpenId] = React.useState<string | null>(null)

  return (
    <>
      <AdminTableCard minWidth="76rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Booking</TableHead>
            <TableHead className={ADMIN_TH}>User</TableHead>
            <TableHead className={ADMIN_TH}>Driver</TableHead>
            {["Estimate", "Agreed", "Driver reported", "User paid"].map((h) => (
              <TableHead key={h} className={cn(ADMIN_TH, "text-right")}>
                {h}
              </TableHead>
            ))}
            <TableHead className={ADMIN_TH}>Difference</TableHead>
            <TableHead className={ADMIN_TH}>Payment</TableHead>
            <TableHead className={ADMIN_TH}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((d) => (
            <TableRow key={d.id}>
              <TableCell className="py-3">
                <Link
                  href={`/admin/bookings/${d.id}`}
                  className="font-mono text-xs text-primary hover:underline"
                >
                  {d.code}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {formatDateTime(d.completedAt)}
                </span>
              </TableCell>
              <TableCell>{d.user.name}</TableCell>
              <TableCell>{d.driver?.name ?? "—"}</TableCell>
              <TableCell className={NUM}>{money(d.estimatedPaise)}</TableCell>
              <TableCell className={NUM}>{money(d.agreedPaise)}</TableCell>
              <TableCell className={NUM}>{money(d.driverPaise)}</TableCell>
              <TableCell className={NUM}>{money(d.userPaise)}</TableCell>
              <TableCell className="max-w-[14rem] text-sm font-medium whitespace-normal text-primary">
                {fareGaps(d)[0]?.text ?? "—"}
              </TableCell>
              <TableCell>
                {d.paymentMethod === "cash" ? "Cash" : "Online"}
              </TableCell>
              <TableCell className="text-right">
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`View fare dispute for booking ${d.code}`}
                  onClick={() => setOpenId(d.id)}
                >
                  View
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </AdminTableCard>
      <DisputeSheet
        dispute={items.find((d) => d.id === openId) ?? null}
        onClose={() => setOpenId(null)}
      />
    </>
  )
}
