"use client"

import * as React from "react"
import Link from "next/link"
import {
  IconAlertTriangle,
  IconCircleCheckFilled,
  IconClock,
  IconLoader2,
  IconPhone,
  IconPrinter,
} from "@tabler/icons-react"

import type { DonationReceipt } from "@workspace/shared"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"

import { formatDay, formatPaise } from "@/lib/admin/rider-meta"
import {
  RECEIPT_POLL_MS,
  receiptState,
  type ReceiptState,
} from "@/lib/donation-receipt"
import { SITE } from "@/lib/site-content"
import { createClient } from "@/lib/supabase/client"

/**
 * Waits for the backend to confirm the payment, then shows the receipt.
 * The browser never decides that a payment succeeded.
 */
export function ReceiptStatus({
  donationId,
  orderId,
}: {
  donationId: string
  orderId: string
}) {
  const [state, setState] = React.useState<ReceiptState>({ status: "waiting" })
  const [attempt, setAttempt] = React.useState(0)

  React.useEffect(() => {
    const supabase = createClient()
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false

    async function check() {
      const result = await supabase.rpc("get_donation_receipt", {
        p_donation_id: donationId,
        p_razorpay_order_id: orderId,
      })
      if (stopped) return
      const next = receiptState(result, Date.now() - startedAt)
      setState(next)
      if (next.status === "waiting") {
        timer = setTimeout(() => void check(), RECEIPT_POLL_MS)
      }
    }
    void check()

    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [donationId, orderId, attempt])

  if (state.status === "ready") return <Receipt receipt={state.receipt} />

  return (
    <Card>
      <CardContent
        role="status"
        className="grid justify-items-center gap-3 py-8 text-center"
      >
        {state.status === "waiting" ? (
          <>
            <IconLoader2
              className="size-10 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden
            />
            <h1 className="text-2xl font-bold">Confirming your payment…</h1>
            <p className="text-muted-foreground">
              This usually takes a few seconds. Please keep this page open.
            </p>
          </>
        ) : state.status === "slow" ? (
          <>
            <IconClock className="size-10 text-warning" aria-hidden />
            <h1 className="text-2xl font-bold">Still processing</h1>
            <p className="max-w-md text-muted-foreground">
              We have not received the payment confirmation yet. If money left
              your account, do not pay again: save this page&apos;s link and
              check later, or call us.
            </p>
            <Button
              size="lg"
              onClick={() => {
                setState({ status: "waiting" })
                setAttempt((n) => n + 1)
              }}
            >
              Check again
            </Button>
            <CallButton />
          </>
        ) : (
          <InvalidReceipt />
        )}
      </CardContent>
    </Card>
  )
}

/** Broken or incomplete receipt link. */
export function InvalidReceipt() {
  return (
    <div className="grid justify-items-center gap-3 text-center">
      <IconAlertTriangle className="size-10 text-primary" aria-hidden />
      <h1 className="text-2xl font-bold">We could not open this receipt</h1>
      <p className="max-w-md text-muted-foreground">
        The link looks incomplete. Please open it again from where you saved it,
        or call us for help.
      </p>
      <CallButton />
    </div>
  )
}

function CallButton() {
  return (
    <Button asChild variant="outline" size="lg">
      <a href={SITE.helplineHref}>
        <IconPhone aria-hidden />
        Call {SITE.helpline}
      </a>
    </Button>
  )
}

function Receipt({ receipt: r }: { receipt: DonationReceipt }) {
  const rows: [string, string | null][] = [
    ["Receipt number", r.receipt_number],
    ["Date", formatDay(r.captured_at)],
    ["Donor", r.donor_name],
    ["PAN", r.donor_pan_masked],
    ["Address", r.donor_address],
    ["80G registration number", r.ngo_80g_registration_number],
    ["NGO PAN", r.ngo_pan],
    ["Payment ID", r.razorpay_payment_id],
  ]

  return (
    <Card>
      <CardContent className="grid gap-6 py-4 sm:px-8">
        <div className="grid justify-items-center gap-2 text-center">
          <IconCircleCheckFilled className="size-10 text-success" aria-hidden />
          <h1 className="text-2xl font-bold">Thank you for your donation</h1>
          <p className="text-3xl font-bold text-primary">
            {formatPaise(r.amount_paise)}
          </p>
          <p className="text-sm text-muted-foreground">
            {r.requires_80g
              ? "Donation receipt (Section 80G)"
              : "Donation receipt"}{" "}
            · {SITE.legalName}
          </p>
        </div>
        <dl className="text-sm">
          {rows.map(([label, value]) =>
            value ? (
              <div
                key={label}
                className="flex items-baseline justify-between gap-6 border-b py-2.5 last:border-0"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium break-words">{value}</dd>
              </div>
            ) : null
          )}
        </dl>
        <div className="flex flex-wrap justify-center gap-2 print:hidden">
          <Button size="lg" onClick={() => window.print()}>
            <IconPrinter aria-hidden />
            Print or save as PDF
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/">Go to home page</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
