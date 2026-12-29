"use client"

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
  COMPLAINT_STATUS_META,
  complaintActions,
  complaintCategoryLabel,
  type ComplaintAction,
  type ComplaintRow,
} from "@/lib/admin/complaints-meta"
import { formatDateTime, formatPhone } from "@/lib/admin/rider-meta"

import { TonePill } from "../tone-pill"
import { ComplaintDialog } from "./complaint-dialog"

const LINK = "font-medium text-primary underline-offset-4 hover:underline"

/** Full complaint with its booking, driver, answer and next actions. */
export function ComplaintSheet({
  complaint: c,
  owners,
  onClose,
}: {
  complaint: ComplaintRow | null
  owners: { id: string; name: string }[]
  onClose: () => void
}) {
  return (
    <Sheet open={c !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        {c ? <Details complaint={c} owners={owners} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function Details({
  complaint: c,
  owners,
}: {
  complaint: ComplaintRow
  owners: { id: string; name: string }[]
}) {
  const status = COMPLAINT_STATUS_META[c.status]
  const actions = complaintActions(c.status)
  const button: Record<
    ComplaintAction,
    { label: string; variant: "default" | "outline" }
  > = {
    in_review: {
      label: c.status === "open" ? "Start review" : "Update",
      variant: "outline",
    },
    resolved: { label: "Resolve", variant: "default" },
    dismissed: { label: "Dismiss", variant: "outline" },
  }

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="text-lg font-semibold">
          {complaintCategoryLabel(c.category)}
        </SheetTitle>
        <SheetDescription>Sent {formatDateTime(c.createdAt)}</SheetDescription>
        <TonePill tone={status.tone} className="w-fit">
          {status.label}
        </TonePill>
      </SheetHeader>

      <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4">
        <section className="grid gap-1.5">
          <h3 className="font-semibold">What happened</h3>
          <p className="text-sm break-words whitespace-pre-wrap">
            {c.description}
          </p>
        </section>

        <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2.5 border-t pt-4 text-sm">
          <Item label="Reported by">
            <Link href={`/admin/users/${c.reporter.id}`} className={LINK}>
              {c.reporter.name}
            </Link>
            {c.reporter.phone ? (
              <a
                href={`tel:${c.reporter.phone}`}
                className="block font-mono text-xs text-muted-foreground hover:text-primary"
              >
                {formatPhone(c.reporter.phone)}
              </a>
            ) : null}
          </Item>
          <Item label="Booking">
            {c.booking ? (
              <Link href={`/admin/bookings/${c.booking.id}`} className={LINK}>
                {c.booking.code}
              </Link>
            ) : (
              "General complaint"
            )}
          </Item>
          <Item label="Driver">
            {c.driver ? (
              <Link href={`/admin/riders/${c.driver.id}`} className={LINK}>
                {c.driver.name}
              </Link>
            ) : (
              "—"
            )}
          </Item>
          <Item label="Handled by">{c.owner?.name ?? "Not assigned"}</Item>
          {c.resolvedAt ? (
            <Item label="Closed">
              {formatDateTime(c.resolvedAt)}
              {c.resolvedBy ? ` by ${c.resolvedBy}` : ""}
            </Item>
          ) : null}
        </dl>

        {c.notes ? (
          <section className="grid gap-1.5 border-t pt-4">
            <h3 className="font-semibold">Our answer</h3>
            <p className="text-sm break-words whitespace-pre-wrap">{c.notes}</p>
          </section>
        ) : null}
      </div>

      {actions.length > 0 ? (
        <SheetFooter className="flex-row flex-wrap justify-end border-t">
          {actions.map((action) => (
            <ComplaintDialog
              key={action}
              complaint={c}
              action={action}
              owners={owners}
              trigger={
                <Button variant={button[action].variant}>
                  {button[action].label}
                </Button>
              }
            />
          ))}
        </SheetFooter>
      ) : null}
    </>
  )
}

function Item({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  )
}
