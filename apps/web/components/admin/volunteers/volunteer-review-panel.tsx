import {
  IconCertificate,
  IconCircleCheckFilled,
  IconEye,
  IconMail,
  IconPhone,
  IconSend,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@workspace/ui/components/dialog"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"

import {
  VOLUNTEER_STATUS_META,
  type VolunteerApplication,
  type VolunteerStatus,
} from "@/lib/admin-volunteers-content"
import {
  VOLUNTEER_AVAILABILITY_LABELS,
  VOLUNTEER_INTEREST_LABELS,
} from "@/lib/volunteer-content"

import { TonePill } from "../tone-pill"
import { VolunteerCertificate } from "./volunteer-certificate"
import { formatShortDate } from "./volunteer-table"

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-sm">{value}</dd>
    </div>
  )
}

export function VolunteerReviewPanel({
  volunteer: v,
  previewCertificateNo,
  onNotesChange,
  onDecide,
  onSendCertificate,
}: {
  volunteer: VolunteerApplication
  /** Number the certificate will get when it is sent (preview only). */
  previewCertificateNo: string
  onNotesChange: (notes: string) => void
  onDecide: (status: VolunteerStatus) => void
  onSendCertificate: () => void
}) {
  const notesId = `notes-${v.id}`
  const meta = VOLUNTEER_STATUS_META[v.status]
  const certificateNo = v.certificateNo ?? previewCertificateNo
  const issuedOn = v.certificateSentOn ?? new Date().toISOString().slice(0, 10)

  return (
    <section
      aria-labelledby="volunteer-heading"
      className="grid gap-5 rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6"
    >
      <header className="flex items-start justify-between gap-3 border-b pb-4">
        <div className="grid gap-1">
          <p className="font-mono text-sm font-semibold text-primary">
            #{v.id}
          </p>
          <h2 id="volunteer-heading" className="text-2xl font-semibold">
            {v.name}
          </h2>
          <p className="text-xs text-muted-foreground">
            Applied {formatShortDate(v.appliedOn)}
          </p>
        </div>
        <TonePill tone={meta.tone}>{meta.label}</TonePill>
      </header>

      <div className="grid gap-2 text-sm">
        <a
          href={`mailto:${v.email}`}
          className="inline-flex items-center gap-2 hover:text-primary"
        >
          <IconMail className="size-4 text-muted-foreground" aria-hidden />
          {v.email}
        </a>
        <a
          href={`tel:${v.phone.replace(/\s/g, "")}`}
          className="inline-flex items-center gap-2 font-mono hover:text-primary"
        >
          <IconPhone className="size-4 text-muted-foreground" aria-hidden />
          {v.phone}
        </a>
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        <Detail label="City / Area" value={v.city} />
        <Detail label="Date of Birth" value={formatShortDate(v.dateOfBirth)} />
        <Detail label="Occupation" value={v.occupation || "—"} />
        <Detail
          label="Availability"
          value={VOLUNTEER_AVAILABILITY_LABELS[v.availability]}
        />
      </dl>

      <div className="grid gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Wants to help with
        </h3>
        <ul className="flex flex-wrap gap-1.5">
          {v.interests.map((i) => (
            <li
              key={i}
              className="rounded-full bg-secondary px-2.5 py-1 text-xs font-medium"
            >
              {VOLUNTEER_INTEREST_LABELS[i]}
            </li>
          ))}
        </ul>
      </div>

      <div className="grid gap-2 rounded-xl bg-secondary/70 p-4">
        <h3 className="text-xs font-semibold text-muted-foreground">
          Why they want to volunteer
        </h3>
        <p className="text-sm">{v.motivation}</p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor={notesId} className="font-semibold">
          Coordinator Notes
        </Label>
        <Textarea
          id={notesId}
          rows={3}
          placeholder="Add notes from your call with the volunteer…"
          value={v.notes}
          onChange={(e) => onNotesChange(e.target.value)}
          className="bg-card"
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Button
          type="button"
          size="lg"
          className="h-11 bg-success text-white hover:bg-success/90"
          disabled={v.status === "approved"}
          onClick={() => onDecide("approved")}
        >
          Approve
        </Button>
        <Button
          type="button"
          size="lg"
          variant="destructive"
          className="h-11"
          disabled={v.status === "rejected"}
          onClick={() => onDecide("rejected")}
        >
          Reject
        </Button>
      </div>

      <div className="grid gap-3 rounded-xl border p-4">
        <div className="flex items-center gap-2">
          <IconCertificate className="size-5 text-primary" aria-hidden />
          <h3 className="text-sm font-semibold">Volunteer Certificate</h3>
        </div>

        {v.status !== "approved" ? (
          <p className="text-sm text-muted-foreground">
            Approve this application to send the certificate.
          </p>
        ) : v.certificateSentOn ? (
          <p className="inline-flex items-center gap-1.5 text-sm text-success">
            <IconCircleCheckFilled className="size-4" aria-hidden />
            Sent to {v.email} on {formatShortDate(v.certificateSentOn)}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Not sent yet. It will be emailed to {v.email}.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <Dialog>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" size="lg">
                <IconEye data-icon="inline-start" aria-hidden />
                Preview
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-2xl">
              <DialogHeader>
                <DialogTitle>Certificate preview</DialogTitle>
                <DialogDescription>
                  This is how {v.name}&apos;s certificate will look.
                </DialogDescription>
              </DialogHeader>
              <VolunteerCertificate
                name={v.name}
                certificateNo={certificateNo}
                issuedOn={issuedOn}
              />
            </DialogContent>
          </Dialog>
          <Button
            type="button"
            size="lg"
            disabled={v.status !== "approved"}
            onClick={onSendCertificate}
          >
            <IconSend data-icon="inline-start" aria-hidden />
            {v.certificateSentOn ? "Resend Certificate" : "Send Certificate"}
          </Button>
        </div>
      </div>
    </section>
  )
}
