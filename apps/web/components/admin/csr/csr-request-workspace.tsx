"use client"

import * as React from "react"
import {
  IconBan,
  IconCircleCheck,
  IconFileText,
  IconMessages,
  IconPlus,
  IconSend,
  IconUpload,
} from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components/dialog"
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@workspace/ui/components/field"
import { Input } from "@workspace/ui/components/input"
import {
  NativeSelect,
  NativeSelectOption,
} from "@workspace/ui/components/native-select"
import { Progress } from "@workspace/ui/components/progress"
import { Textarea } from "@workspace/ui/components/textarea"

import {
  CSR_REQUEST_STATUS_META,
  type CsrDocument,
  type CsrRequest,
  type CsrTransfer,
  formatCsrDate,
  formatInr,
} from "@/lib/csr-content"

import { ReasonDialog } from "../reason-dialog"
import { TonePill } from "../tone-pill"

const DOC_LABEL: Record<CsrDocument["kind"], string> = {
  agreement: "Agreement (MoU)",
  verification: "Verification",
  utilisation: "Utilisation certificate",
  progress: "Progress report",
}

const today = () => new Date().toISOString().slice(0, 10)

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
    <section aria-labelledby={id} className="grid gap-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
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

/** Hidden file input behind a button; returns the picked file's name. */
function FilePickButton({
  label,
  accept = "application/pdf",
  onPick,
}: {
  label: string
  accept?: string
  onPick: (file: File) => void
}) {
  const ref = React.useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onPick(file)
          e.target.value = ""
        }}
      />
      <Button size="sm" variant="outline" onClick={() => ref.current?.click()}>
        <IconUpload aria-hidden /> {label}
      </Button>
    </>
  )
}

function AddTransferDialog({ onAdd }: { onAdd: (t: CsrTransfer) => void }) {
  const [open, setOpen] = React.useState(false)
  const [date, setDate] = React.useState(today())
  const [mode, setMode] = React.useState<CsrTransfer["mode"]>("RTGS")
  const [reference, setReference] = React.useState("")
  const [amount, setAmount] = React.useState("")
  const refOk = /^[A-Z0-9]{8,22}$/.test(reference)
  const amountOk = Number(amount) > 0
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <IconPlus aria-hidden /> Record transfer
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record a bank transfer</DialogTitle>
          <DialogDescription>
            Only after the amount shows in the foundation&apos;s bank statement. NEFT or RTGS only.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="tr-date">Credit date</FieldLabel>
            <Input id="tr-date" type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field>
            <FieldLabel htmlFor="tr-mode">Mode</FieldLabel>
            <NativeSelect id="tr-mode" className="w-full" value={mode} onChange={(e) => setMode(e.target.value as CsrTransfer["mode"])}>
              <NativeSelectOption value="RTGS">RTGS</NativeSelectOption>
              <NativeSelectOption value="NEFT">NEFT</NativeSelectOption>
            </NativeSelect>
          </Field>
          <Field data-invalid={reference !== "" && !refOk}>
            <FieldLabel htmlFor="tr-ref">UTR / reference</FieldLabel>
            <Input id="tr-ref" className="font-mono" value={reference} onChange={(e) => setReference(e.target.value.toUpperCase().replace(/\s/g, ""))} />
            <FieldDescription>8–22 letters or digits from the bank statement.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="tr-amount">Amount (₹)</FieldLabel>
            <Input id="tr-amount" inputMode="numeric" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={!refOk || !amountOk || !date}
            onClick={() => {
              onAdd({ date, mode, reference, amountInr: Number(amount) })
              setReference("")
              setAmount("")
              setOpen(false)
            }}
          >
            Save transfer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * CSR request review and partnership record: status changes with reasons,
 * internal notes, agreement, verification, bank transfers, documents and
 * progress reports for the company. Mock: local state only.
 * TODO(data): CSR RPCs (status changes, transfers) + private Storage bucket.
 */
export function CsrRequestWorkspace({ initial, itemTitle }: { initial: CsrRequest; itemTitle: string }) {
  const [r, setR] = React.useState(initial)
  const [note, setNote] = React.useState("")
  const meta = CSR_REQUEST_STATUS_META[r.status]
  const target = r.agreedAmountInr ?? r.proposedAmountInr
  const received = r.transfers.reduce((sum, t) => sum + t.amountInr, 0)
  const pct = Math.min(100, Math.round((received / target) * 100))
  const verified = r.verification.every((v) => v.done)
  const partnership = r.status === "approved" || r.status === "funded"
  const closed = r.status === "declined"

  const update = (patch: Partial<CsrRequest>) => setR((x) => ({ ...x, ...patch }))
  const addNote = (text: string, author = "You") =>
    setR((x) => ({ ...x, notes: [{ at: new Date().toISOString(), author, text }, ...x.notes] }))
  const addDoc = (kind: CsrDocument["kind"], name: string) =>
    setR((x) => ({ ...x, documents: [...x.documents, { kind, name, uploadedAt: today() }] }))

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid gap-5">
        <Panel id="proposal" title="Company and proposal" action={<TonePill tone={meta.tone}>{meta.label}</TonePill>}>
          <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
            {[
              ["Company", r.company],
              ["Contact person", r.contactPerson],
              ["Email", <a key="e" href={`mailto:${r.email}`} className="text-primary hover:underline">{r.email}</a>],
              ["Mobile", <a key="p" href={`tel:${r.phone.replace(/\s/g, "")}`} className="font-mono hover:text-primary">{r.phone}</a>],
              ["Project / event", itemTitle],
              ["Proposed amount", <span key="a" className="font-mono">{formatInr(r.proposedAmountInr)}</span>],
              ["Received", formatCsrDate(r.createdAt)],
              ["Agreed amount", r.agreedAmountInr ? <span key="g" className="font-mono">{formatInr(r.agreedAmountInr)}</span> : "—"],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex items-baseline justify-between gap-4 border-b py-2">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          {r.declineReason ? (
            <p className="rounded-lg bg-muted p-3 text-sm">
              <strong>Declined:</strong> {r.declineReason}
            </p>
          ) : null}
        </Panel>

        {!closed ? (
          <>
            <Panel
              id="agreement"
              title="Agreement and verification"
              action={
                <FilePickButton
                  label={r.agreementSignedAt ? "Replace signed MoU" : "Upload signed MoU"}
                  onPick={(f) => {
                    update({ agreementSignedAt: today() })
                    addDoc("agreement", f.name)
                    toast.success(`${f.name} attached as the signed agreement`)
                  }}
                />
              }
            >
              <p className="text-sm">
                {r.agreementSignedAt ? (
                  <>Agreement signed on <strong>{formatCsrDate(r.agreementSignedAt)}</strong>.</>
                ) : (
                  <span className="text-muted-foreground">No signed agreement yet. Funds must not be accepted before it.</span>
                )}
              </p>
              <ul className="grid gap-2">
                {r.verification.map((v, i) => (
                  <li key={v.label}>
                    <Field orientation="horizontal">
                      <Checkbox
                        id={`ver-${i}`}
                        checked={v.done}
                        onCheckedChange={(done) =>
                          update({
                            verification: r.verification.map((x, j) => (j === i ? { ...x, done: done === true } : x)),
                          })
                        }
                      />
                      <FieldLabel htmlFor={`ver-${i}`} className="font-normal">
                        {v.label}
                      </FieldLabel>
                    </Field>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel id="funding" title="Funding by bank transfer" action={partnership ? <AddTransferDialog onAdd={(t) => {
              setR((x) => ({ ...x, transfers: [...x.transfers, t] }))
              addNote(`${t.mode} of ${formatInr(t.amountInr)} recorded (UTR ${t.reference}).`, "Accounts")
              toast.success("Transfer recorded")
            }} /> : null}>
              <div className="grid gap-2">
                <div className="flex items-baseline justify-between text-sm">
                  <span>
                    <strong className="font-mono">{formatInr(received)}</strong> of{" "}
                    <span className="font-mono">{formatInr(target)}</span> received
                  </span>
                  <span className="text-muted-foreground">{pct}%</span>
                </div>
                <Progress value={pct} className="h-2" aria-label={`${pct}% of agreed amount received`} />
              </div>
              {r.transfers.length > 0 ? (
                <ul className="divide-y text-sm">
                  {r.transfers.map((t) => (
                    <li key={t.reference} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        {formatCsrDate(t.date)} · {t.mode}
                        <span className="block font-mono text-xs text-muted-foreground">UTR {t.reference}</span>
                      </span>
                      <span className="font-mono font-semibold">{formatInr(t.amountInr)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {partnership
                    ? "No transfer received yet."
                    : "Transfers can be recorded after the request is approved and the agreement is signed."}
                </p>
              )}
            </Panel>

            <Panel
              id="documents"
              title="Documents"
              action={
                <FilePickButton
                  label="Upload document"
                  onPick={(f) => {
                    addDoc(/utili[sz]ation/i.test(f.name) ? "utilisation" : "verification", f.name)
                    toast.success(`${f.name} uploaded`)
                  }}
                />
              }
            >
              {r.documents.length > 0 ? (
                <ul className="divide-y text-sm">
                  {r.documents.map((d, i) => (
                    <li key={`${d.name}-${i}`} className="flex items-center gap-3 py-2">
                      <IconFileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="min-w-0 flex-1 truncate">{d.name}</span>
                      <span className="text-xs text-muted-foreground">{DOC_LABEL[d.kind]}</span>
                      <span className="text-xs whitespace-nowrap text-muted-foreground">{formatCsrDate(d.uploadedAt)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No documents yet.</p>
              )}
            </Panel>

            {partnership ? (
              <Panel
                id="progress"
                title="Progress reports for the company"
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setR((x) => ({
                        ...x,
                        progressReports: [
                          ...x.progressReports,
                          { id: `pr-${Date.now()}`, title: `Progress update ${x.progressReports.length + 1}`, due: today(), sentAt: null },
                        ],
                      }))
                    }
                  >
                    <IconPlus aria-hidden /> Add report
                  </Button>
                }
              >
                {r.progressReports.length > 0 ? (
                  <ul className="divide-y text-sm">
                    {r.progressReports.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center gap-3 py-2">
                        <span className="min-w-0 flex-1">
                          <span className="font-medium">{p.title}</span>
                          <span className="block text-xs text-muted-foreground">
                            {p.sentAt ? `Sent ${formatCsrDate(p.sentAt)}` : `Due ${formatCsrDate(p.due)}`}
                          </span>
                        </span>
                        {p.sentAt ? (
                          <TonePill tone="success" size="sm">Sent</TonePill>
                        ) : (
                          <>
                            <FilePickButton
                              label="Attach PDF"
                              onPick={(f) => {
                                addDoc("progress", f.name)
                                toast.success(`${f.name} attached to ${p.title}`)
                              }}
                            />
                            <Button
                              size="sm"
                              onClick={() => {
                                setR((x) => ({
                                  ...x,
                                  progressReports: x.progressReports.map((y) => (y.id === p.id ? { ...y, sentAt: today() } : y)),
                                }))
                                toast.success(`${p.title} marked as sent to ${r.email} (preview only, no email sent)`)
                              }}
                            >
                              <IconSend aria-hidden /> Send to company
                            </Button>
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No progress reports planned.</p>
                )}
              </Panel>
            ) : null}
          </>
        ) : null}
      </div>

      <div className="grid gap-5">
        <Panel id="decision" title="Decision">
          <p className="text-sm text-muted-foreground">
            Approve only after the call with the company and the verification checks.
            Every change is recorded in the notes.
          </p>
          <div className="grid gap-2">
            {r.status === "new" ? (
              <Button
                variant="outline"
                className="justify-start"
                onClick={() => {
                  update({ status: "in_discussion" })
                  addNote("Moved to discussion. Contact person to be called within 3 working days.")
                  toast.success("Moved to In discussion")
                }}
              >
                <IconMessages aria-hidden /> Start discussion
              </Button>
            ) : null}
            {r.status === "new" || r.status === "in_discussion" ? (
              <>
                <ReasonDialog
                  trigger={
                    <Button className="justify-start">
                      <IconCircleCheck aria-hidden /> Approve partnership
                    </Button>
                  }
                  title="Approve this CSR partnership?"
                  description={`The company can then sign the agreement and transfer ${formatInr(r.proposedAmountInr)} by NEFT/RTGS.`}
                  confirmLabel="Approve"
                  reason="optional"
                  reasonHint="Internal note, not shown to the company."
                  successMessage="Partnership approved"
                  onConfirm={async (reason) => {
                    update({ status: "approved", agreedAmountInr: r.agreedAmountInr ?? r.proposedAmountInr })
                    addNote(`Approved.${reason ? ` ${reason}` : ""}`)
                    return { ok: true }
                  }}
                />
                <ReasonDialog
                  trigger={
                    <Button variant="outline" className="justify-start">
                      <IconBan aria-hidden /> Decline
                    </Button>
                  }
                  title="Decline this request?"
                  description="The company is told politely that we cannot take this up now."
                  confirmLabel="Decline"
                  destructive
                  reasonHint="Kept on record; share it with the company only if appropriate."
                  successMessage="Request declined"
                  onConfirm={async (reason) => {
                    update({ status: "declined", declineReason: reason })
                    addNote(`Declined: ${reason}`)
                    return { ok: true }
                  }}
                />
              </>
            ) : null}
            {r.status === "approved" ? (
              <>
                <Button
                  disabled={received < target || !r.agreementSignedAt || !verified}
                  className="justify-start"
                  onClick={() => {
                    update({ status: "funded" })
                    addNote("Marked as funded: full agreed amount received.", "Accounts")
                    toast.success("Partnership marked as funded")
                  }}
                >
                  <IconCircleCheck aria-hidden /> Mark as funded
                </Button>
                <p className="text-xs text-muted-foreground">
                  Needs the signed agreement, all verification checks and the full agreed amount received.
                </p>
              </>
            ) : null}
            {r.status === "funded" || closed ? (
              <p className="text-sm">No further decision needed.</p>
            ) : null}
          </div>
        </Panel>

        <Panel id="notes" title="Notes">
          <Field>
            <FieldLabel htmlFor="csr-note" className="sr-only">Add a note</FieldLabel>
            <Textarea id="csr-note" rows={3} placeholder="Call summary, next step…" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <Button
            size="sm"
            variant="outline"
            className="w-fit"
            disabled={note.trim().length < 3}
            onClick={() => {
              addNote(note.trim())
              setNote("")
            }}
          >
            Add note
          </Button>
          {r.notes.length > 0 ? (
            <ol className="grid gap-3">
              {r.notes.map((n, i) => (
                <li key={`${n.at}-${i}`} className="grid gap-0.5 border-l-2 border-primary/30 pl-3 text-sm">
                  <span className="text-xs text-muted-foreground">
                    {n.author} · {formatCsrDate(n.at)}
                  </span>
                  {n.text}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted-foreground">No notes yet.</p>
          )}
        </Panel>
      </div>
    </div>
  )
}
