"use client"

import * as React from "react"
import { IconBan, IconMessages } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Field, FieldLabel } from "@workspace/ui/components/field"
import { Textarea } from "@workspace/ui/components/textarea"

import { formatCsrDate, formatInr } from "@/lib/csr-content"
import { CSR_REQUEST_STATUS_META, type CsrRequest } from "@/lib/csr-requests"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"
import { CsrPaymentDialog } from "./csr-payment-dialog"

function Panel({
  id,
  title,
  action,
  children,
}: {
  id: string
  title: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <section
      aria-labelledby={id}
      className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 text-sm sm:grid-cols-2">
      {rows.map(([label, value]) => (
        <div
          key={label}
          className="flex items-baseline justify-between gap-4 border-b py-2"
        >
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="min-w-0 text-right font-medium break-words">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * One company's CSR request: call the company, then record its bank transfer
 * or decline. Sample data: changes stay in this tab.
 * TODO(data): use the admin CSR RPCs once the backend exists.
 */
export function CsrRequestWorkspace({ initial }: { initial: CsrRequest }) {
  const [request, setRequest] = React.useState(initial)
  const [notes, setNotes] = React.useState(initial.adminNotes)
  const meta = CSR_REQUEST_STATUS_META[request.status]
  const { payment } = request
  const open = request.status === "new" || request.status === "in_discussion"

  const update = (patch: Partial<CsrRequest>) =>
    setRequest((previous) => ({ ...previous, ...patch }))

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid gap-5">
        <Panel
          id="company"
          title="Company details"
          action={<TonePill tone={meta.tone}>{meta.label}</TonePill>}
        >
          <Rows
            rows={[
              ["Company", request.companyName],
              ["Contact person", request.contactPerson],
              [
                "Email",
                <a
                  key="email"
                  href={`mailto:${request.email}`}
                  className="text-primary hover:underline"
                >
                  {request.email}
                </a>,
              ],
              [
                "Mobile",
                <a
                  key="phone"
                  href={`tel:${request.phone.replace(/\s/g, "")}`}
                  className="font-mono hover:text-primary"
                >
                  {request.phone}
                </a>,
              ],
              [
                "Proposed amount",
                <span key="amount" className="font-mono">
                  {formatInr(request.amountInr)}
                </span>,
              ],
              ["Sent on", formatCsrDate(request.createdAt)],
            ]}
          />
          {request.message ? (
            <div className="grid gap-1 rounded-lg bg-secondary/70 p-4 text-sm">
              <h3 className="text-xs font-semibold text-muted-foreground">
                Message
              </h3>
              <p className="whitespace-pre-wrap">{request.message}</p>
            </div>
          ) : null}
        </Panel>

        {payment ? (
          <Panel id="donation" title="Donation received">
            <Rows
              rows={[
                [
                  "Amount",
                  <span key="paid" className="font-mono">
                    {formatInr(payment.amountInr)}
                  </span>,
                ],
                ["Received on", formatCsrDate(payment.receivedOn)],
                [
                  "Bank reference (UTR)",
                  <span key="utr" className="font-mono">
                    {payment.bankReference}
                  </span>,
                ],
              ]}
            />
          </Panel>
        ) : null}
      </div>

      <div className="grid gap-5">
        <Panel id="next-step" title="Next step">
          {open ? (
            <>
              <p className="text-sm text-muted-foreground">
                {request.status === "new"
                  ? "Call the company and share the foundation's documents."
                  : "When the company has paid, record the bank transfer."}
              </p>
              <div className="grid gap-2">
                {request.status === "new" ? (
                  <Button
                    className="justify-start"
                    onClick={() => {
                      update({ status: "in_discussion" })
                      toast.success("Moved to In discussion")
                    }}
                  >
                    <IconMessages aria-hidden /> Start discussion
                  </Button>
                ) : (
                  <CsrPaymentDialog
                    proposedInr={request.amountInr}
                    onSave={(saved) => {
                      update({ status: "received", payment: saved })
                      toast.success("Donation recorded")
                    }}
                  />
                )}
                <ReasonDialog
                  trigger={
                    <Button variant="outline" className="justify-start">
                      <IconBan aria-hidden /> Decline
                    </Button>
                  }
                  title="Decline this request?"
                  description="The company is not told automatically. Please call or email them."
                  confirmLabel="Decline"
                  destructive
                  reasonHint="Added to the notes. Only admins can see it."
                  successMessage="Request declined"
                  onConfirm={async (reason) => {
                    const text = [request.adminNotes, `Declined: ${reason}`]
                      .filter(Boolean)
                      .join("\n")
                    update({ status: "declined", adminNotes: text })
                    setNotes(text)
                    return { ok: true }
                  }}
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nothing more to do for this request.
            </p>
          )}
        </Panel>

        <Panel id="notes" title="Notes">
          <Field>
            <FieldLabel htmlFor="csr-notes" className="sr-only">
              Notes
            </FieldLabel>
            <Textarea
              id="csr-notes"
              rows={5}
              placeholder="Call summary, next step…"
              value={notes}
              maxLength={1000}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            disabled={notes.trim() === request.adminNotes}
            onClick={() => {
              update({ adminNotes: notes.trim() })
              setNotes(notes.trim())
              toast.success("Notes saved")
            }}
          >
            Save notes
          </Button>
        </Panel>
      </div>
    </div>
  )
}
