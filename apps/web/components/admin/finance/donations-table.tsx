"use client"

import * as React from "react"
import { IconPlugConnected } from "@tabler/icons-react"
import { toast } from "sonner"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardAction,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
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
  RECEIPT_80G_META,
  type RazorpayDonation,
} from "@/lib/admin-finance-content"

import { formatValue } from "../format"
import { TONE_SOFT } from "../tone"

export function DonationsTable({
  donations,
}: {
  donations: RazorpayDonation[]
}) {
  // Payment IDs whose PAN-request link was sent from this screen.
  const [linkSent, setLinkSent] = React.useState<Set<string>>(new Set())

  // TODO(receipts): stream the stored 80G PDF from Supabase Storage.
  const downloadReceipt = (d: RazorpayDonation) =>
    toast.success(`Downloading ${d.receiptNo}`, {
      description: `${d.donor} · ${formatValue(d.amount, "inr")}`,
    })

  // TODO(receipts): send the PAN-collection link via SMS / WhatsApp.
  const sendPanLink = (d: RazorpayDonation) => {
    setLinkSent((prev) => new Set(prev).add(d.paymentId))
    toast.success(`PAN link sent to ${d.donor}`, {
      description: "The 80G receipt is issued once they add their PAN.",
    })
  }

  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="border-b">
        <CardTitle className="font-semibold">
          <h2>Razorpay Donations &amp; 80G Receipts</h2>
        </CardTitle>
        <CardAction>
          <Badge variant="outline" className="gap-1.5 text-muted-foreground">
            <IconPlugConnected className="text-success" aria-hidden />
            Live Webhook Synced
          </Badge>
        </CardAction>
      </CardHeader>

      <Table className="min-w-[44rem] [&_td:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:first-child]:pl-4 [&_th:last-child]:pr-4">
        <TableHeader className="bg-secondary/70">
          <TableRow className="hover:bg-transparent">
            <TableHead className="font-semibold">Payment ID</TableHead>
            <TableHead className="font-semibold">Donor</TableHead>
            <TableHead className="text-right font-semibold">Amount</TableHead>
            <TableHead className="font-semibold">80G Status</TableHead>
            <TableHead className="font-semibold">Receipt</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {donations.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={5}
                className="py-10 text-center text-muted-foreground"
              >
                No donations captured yet this month.
              </TableCell>
            </TableRow>
          ) : (
            donations.map((d) => {
              const meta = RECEIPT_80G_META[d.status]
              const sent = linkSent.has(d.paymentId)
              return (
                <TableRow key={d.paymentId}>
                  <TableCell className="py-3 font-mono text-sm">
                    {d.paymentId}
                  </TableCell>
                  <TableCell>
                    {d.donor} ({d.city})
                  </TableCell>
                  <TableCell className="text-right font-mono tabular-nums">
                    {formatValue(d.amount, "inr")}
                  </TableCell>
                  <TableCell>
                    <Badge
                      className={cn("font-semibold", TONE_SOFT[meta.tone])}
                    >
                      {meta.label}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {d.status === "issued" ? (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto px-0 font-semibold"
                        aria-label={`Download 80G receipt for ${d.donor}`}
                        onClick={() => downloadReceipt(d)}
                      >
                        Download PDF
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto px-0 font-semibold"
                        aria-label={`${sent ? "Resend" : "Send"} PAN link to ${d.donor}`}
                        onClick={() => sendPanLink(d)}
                      >
                        {sent ? "Resend Link" : "Send Link"}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              )
            })
          )}
        </TableBody>
      </Table>
    </Card>
  )
}
