"use client"

import * as React from "react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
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
import { cn } from "@workspace/ui/lib/utils"

import { reconcileDonation } from "@/lib/admin/donations-actions"
import {
  canReconcile,
  DONATION_STATUS_META,
  maskPan,
  type AdminDonation,
} from "@/lib/admin/donations-meta"
import {
  formatDateTime,
  formatDay,
  formatPaise,
  formatPhone,
} from "@/lib/admin/rider-meta"

import { ADMIN_TH, AdminTableCard } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** Donations list; a row opens the donor's details in a side panel. */
export function DonationsTable({ items }: { items: AdminDonation[] }) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const open = items.find((d) => d.id === openId) ?? null

  return (
    <>
      <AdminTableCard minWidth="70rem">
        <TableHeader>
          <TableRow>
            <TableHead className={ADMIN_TH}>Date</TableHead>
            <TableHead className={ADMIN_TH}>Donor</TableHead>
            <TableHead className={cn(ADMIN_TH, "text-right")}>Amount</TableHead>
            <TableHead className={ADMIN_TH}>80G / PAN</TableHead>
            <TableHead className={ADMIN_TH}>Status</TableHead>
            <TableHead className={ADMIN_TH}>Receipt</TableHead>
            <TableHead className={ADMIN_TH}>Razorpay order</TableHead>
            <TableHead className={ADMIN_TH}>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((d) => {
            const meta = DONATION_STATUS_META[d.status]
            return (
              <TableRow key={d.id}>
                <TableCell className="py-3 text-sm whitespace-nowrap">
                  {formatDay(d.createdAt)}
                </TableCell>
                <TableCell className="max-w-[14rem] truncate font-medium">
                  {d.donor}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {formatPaise(d.amountPaise)}
                </TableCell>
                <TableCell className="text-sm">
                  {d.requires80g ? "Yes" : "No"}
                  {d.pan ? (
                    <span className="block font-mono text-xs text-muted-foreground">
                      {maskPan(d.pan)}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>
                  <TonePill tone={meta.tone}>{meta.label}</TonePill>
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {d.receiptNumber ?? "—"}
                </TableCell>
                <TableCell className="font-mono text-xs">{d.orderId}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-2">
                    {canReconcile(d) ? <ReconcileButton donation={d} /> : null}
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`View donation from ${d.donor}`}
                      onClick={() => setOpenId(d.id)}
                    >
                      View
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </AdminTableCard>
      <Sheet open={open !== null} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          {open ? <Details donation={open} /> : null}
        </SheetContent>
      </Sheet>
    </>
  )
}

/** Asks Razorpay for the real state of an unfinished payment. */
function ReconcileButton({ donation: d }: { donation: AdminDonation }) {
  const [pending, startTransition] = React.useTransition()
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      aria-label={`Check payment from ${d.donor} with Razorpay`}
      onClick={() =>
        startTransition(async () => {
          const result = await reconcileDonation(d.orderId)
          if ("error" in result) toast.error(result.error)
          else if (result.status === "captured") {
            toast.success("Payment received")
          } else if (result.status === "failed") {
            toast.info("Razorpay says this payment failed")
          } else toast.info("Still not paid")
        })
      }
    >
      {pending ? "Checking…" : "Check payment"}
    </Button>
  )
}

function Details({ donation: d }: { donation: AdminDonation }) {
  const rows: [string, React.ReactNode][] = [
    ["Status", DONATION_STATUS_META[d.status].label],
    ["Started", formatDateTime(d.createdAt)],
    ["Received", d.capturedAt ? formatDateTime(d.capturedAt) : "—"],
    ["Receipt number", d.receiptNumber ?? "—"],
    ["80G receipt", d.requires80g ? "Yes" : "No"],
    ["PAN", d.pan ?? "—"],
    ["Email", d.email ?? "—"],
    ["Mobile", d.phone ? formatPhone(d.phone) : "—"],
    ["Address", d.address ?? "—"],
    ["Notes", d.notes ?? "—"],
    ["Razorpay order", d.orderId],
    ["Razorpay payment", d.paymentId ?? "—"],
    ...(d.failureReason
      ? [["Failure reason", d.failureReason] as [string, string]]
      : []),
  ]
  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="text-lg font-semibold">
          {formatPaise(d.amountPaise)}
        </SheetTitle>
        <SheetDescription>{d.donor}</SheetDescription>
      </SheetHeader>
      <dl className="px-4 pb-4 text-sm">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-4 border-b py-2.5 last:border-0"
          >
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium break-words">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}
