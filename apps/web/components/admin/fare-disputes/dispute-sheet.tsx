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
  DISPUTE_STATUS_META,
  disputeActions,
  fareGaps,
  type DisputeRow,
} from "@/lib/admin/fare-disputes-meta"
import {
  formatDateTime,
  formatPaise,
  formatPhone,
} from "@/lib/admin/rider-meta"

import { EventTimeline } from "../ambulance/event-timeline"
import { FareChanges } from "../ambulance/fare-changes"
import { TonePill } from "../tone-pill"
import { DisputeDialog } from "./dispute-dialog"

const LINK = "font-medium text-primary underline-offset-4 hover:underline"

const money = (paise: number | null) =>
  paise === null ? "Not given" : formatPaise(paise)

/** One fare dispute: every amount, fare changes, history and next actions. */
export function DisputeSheet({
  dispute: d,
  onClose,
}: {
  dispute: DisputeRow | null
  onClose: () => void
}) {
  return (
    <Sheet open={d !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        {d ? <Details dispute={d} /> : null}
      </SheetContent>
    </Sheet>
  )
}

function Details({ dispute: d }: { dispute: DisputeRow }) {
  const status = DISPUTE_STATUS_META[d.status]
  const gaps = fareGaps(d)
  const actions = disputeActions(d.status)

  return (
    <>
      <SheetHeader className="border-b pr-12">
        <SheetTitle className="text-lg font-semibold">
          Fare for {d.code}
        </SheetTitle>
        <SheetDescription>
          Trip completed {formatDateTime(d.completedAt)}
        </SheetDescription>
        <TonePill tone={status.tone} className="w-fit">
          {status.label}
        </TonePill>
      </SheetHeader>

      <div className="grid min-h-0 flex-1 content-start gap-5 overflow-y-auto p-4">
        <Section title="Amounts">
          <dl className="text-sm">
            <Row label="Estimate" value={formatPaise(d.estimatedPaise)} mono />
            <Row label="Agreed fare" value={money(d.agreedPaise)} mono />
            <Row label="Driver reported" value={money(d.driverPaise)} mono />
            <Row label="User paid" value={money(d.userPaise)} mono />
            <Row
              label="Payment"
              value={d.paymentMethod === "cash" ? "Cash" : "Online"}
            />
          </dl>
          {gaps.length > 0 ? (
            <ul className="grid gap-1 text-sm font-medium text-primary">
              {gaps.map((g) => (
                <li key={g.text}>{g.text}</li>
              ))}
            </ul>
          ) : null}
        </Section>

        <Section title="People">
          <dl className="text-sm">
            <Row
              label="Booking"
              value={
                <Link href={`/admin/bookings/${d.id}`} className={LINK}>
                  {d.code}
                </Link>
              }
            />
            <Row
              label="User"
              value={
                <Person
                  href={`/admin/users/${d.user.id}`}
                  name={d.user.name}
                  phone={d.user.phone}
                />
              }
            />
            <Row
              label="Driver"
              value={
                d.driver ? (
                  <Person
                    href={`/admin/riders/${d.driver.id}`}
                    name={d.driver.name}
                    phone={d.driver.phone}
                  />
                ) : (
                  "—"
                )
              }
            />
          </dl>
        </Section>

        <Section title="Fare changes asked by the driver">
          <FareChanges items={d.fareChanges} />
        </Section>

        {d.notes ? (
          <Section title="Admin notes">
            <p className="text-sm break-words whitespace-pre-wrap">{d.notes}</p>
            {d.resolvedAt ? (
              <p className="text-xs text-muted-foreground">
                Resolved {formatDateTime(d.resolvedAt)}
                {d.resolvedBy ? ` by ${d.resolvedBy}` : ""}
              </p>
            ) : null}
          </Section>
        ) : null}

        <Section title="Fare history">
          <EventTimeline events={d.events} />
        </Section>
      </div>

      {actions.length > 0 ? (
        <SheetFooter className="flex-row flex-wrap justify-end border-t">
          {actions.map((action) => (
            <DisputeDialog
              key={action}
              bookingId={d.id}
              currentNotes={d.notes}
              action={action}
              trigger={
                <Button variant={action === "resolved" ? "default" : "outline"}>
                  {action === "resolved"
                    ? "Resolve"
                    : d.status === "flagged"
                      ? "Start review"
                      : "Update notes"}
                </Button>
              }
            />
          ))}
        </SheetFooter>
      ) : null}
    </>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="grid gap-2">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function Row({
  label,
  value,
  mono,
}: {
  label: string
  value: React.ReactNode
  mono?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-2 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={mono ? "text-right font-mono" : "text-right font-medium"}>
        {value}
      </dd>
    </div>
  )
}

function Person({
  href,
  name,
  phone,
}: {
  href: string
  name: string
  phone: string | null
}) {
  return (
    <>
      <Link href={href} className={LINK}>
        {name}
      </Link>
      {phone ? (
        <a
          href={`tel:${phone}`}
          className="block font-mono text-xs font-normal text-muted-foreground hover:text-primary"
        >
          {formatPhone(phone)}
        </a>
      ) : null}
    </>
  )
}
