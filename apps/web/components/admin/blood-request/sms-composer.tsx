import { useId, useState } from "react"
import { IconMessage, IconPhone } from "@tabler/icons-react"
import { toast } from "sonner"

import { Button } from "@workspace/ui/components/button"
import { Checkbox } from "@workspace/ui/components/checkbox"
import { Label } from "@workspace/ui/components/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { Textarea } from "@workspace/ui/components/textarea"

import {
  SMS_DELIVERY_META,
  SMS_RESPONSE_META,
  type BloodRequestDetail,
} from "@/lib/admin-blood-requests-content"

import { ADMIN_TH } from "../admin-table-card"
import { TonePill } from "../tone-pill"

/** GSM-7 SMS: 160 chars in one part, 153 per part once split. */
const smsParts = (length: number) =>
  length <= 160 ? 1 : Math.ceil(length / 153)

export function SmsComposer({
  request,
  widen,
  onWidenChange,
}: {
  request: BloodRequestDetail
  widen: boolean
  onWidenChange: (next: boolean) => void
}) {
  const id = useId()
  const [compatible, setCompatible] = useState(false)
  const [message, setMessage] = useState(request.smsTemplate)

  const { base, compatibleExtra, nearbyExtra } = request.smsAudience
  const audience =
    base + (compatible ? compatibleExtra : 0) + (widen ? nearbyExtra : 0)
  const scope = [
    compatible ? `${request.bloodGroup} + compatible` : request.bloodGroup,
    widen ? `${request.city} + nearby` : request.city,
    "eligible & available",
  ].join(", ")
  const parts = smsParts(message.length)

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="grid gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <h3 id={`${id}-title`} className="font-semibold">
            Send SMS to Matching Donors
          </h3>
          <p className="text-sm text-muted-foreground">
            <span className="font-mono font-semibold text-primary">
              {audience} matching donors
            </span>{" "}
            ({scope})
          </p>
        </div>
        <Button
          type="button"
          disabled={audience === 0 || !message.trim()}
          onClick={() =>
            // TODO(data): enqueue via the send-sms edge function.
            toast.success(`SMS queued for ${audience} donors`, {
              description: `${parts} SMS part${parts > 1 ? "s" : ""} each`,
            })
          }
        >
          <IconMessage data-icon="inline-start" aria-hidden />
          Send SMS
        </Button>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-compatible`}
            checked={compatible}
            onCheckedChange={(v) => setCompatible(v === true)}
          />
          <Label htmlFor={`${id}-compatible`} className="font-normal">
            Include compatible blood groups
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id={`${id}-widen`}
            checked={widen}
            onCheckedChange={(v) => onWidenChange(v === true)}
          />
          <Label htmlFor={`${id}-widen`} className="font-normal">
            Widen to nearby cities
          </Label>
        </div>
      </div>

      <div className="grid gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <Label htmlFor={`${id}-message`} className="text-xs font-semibold">
            Editable SMS Message Preview
          </Label>
          <span
            className="font-mono text-xs text-muted-foreground"
            aria-live="polite"
          >
            {message.length} / {parts * (parts > 1 ? 153 : 160)} chars ({parts}{" "}
            SMS)
          </span>
        </div>
        <Textarea
          id={`${id}-message`}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          className="font-mono text-sm"
        />
      </div>

      {request.smsRecipients.length > 0 ? (
        <div className="overflow-hidden rounded-lg ring-1 ring-foreground/10 [&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3 [&_thead]:bg-secondary/70">
          <Table className="min-w-[30rem]">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className={ADMIN_TH}>Donor</TableHead>
                <TableHead className={ADMIN_TH}>Delivery</TableHead>
                <TableHead className={ADMIN_TH}>Donor Response</TableHead>
                <TableHead className={`${ADMIN_TH} text-right`}>
                  Action
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {request.smsRecipients.map((r) => {
                const delivery = SMS_DELIVERY_META[r.delivery]
                const response = r.response
                  ? SMS_RESPONSE_META[r.response]
                  : null
                const canHelp = r.response === "can_help"
                return (
                  <TableRow key={r.name}>
                    <TableCell>
                      {r.name}{" "}
                      <span className="font-mono text-xs text-muted-foreground">
                        ({r.bloodGroup})
                      </span>
                    </TableCell>
                    <TableCell>
                      <TonePill tone={delivery.tone} size="sm">
                        {delivery.label}
                      </TonePill>
                    </TableCell>
                    <TableCell>
                      {response ? (
                        <TonePill tone={response.tone} size="sm">
                          {response.label}
                        </TonePill>
                      ) : (
                        <span aria-label="No response">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant={canHelp ? "default" : "outline"}
                        asChild
                      >
                        <a
                          href={`tel:+${r.phone.replace(/\D/g, "")}`}
                          aria-label={`Call ${r.name}`}
                        >
                          <IconPhone data-icon="inline-start" aria-hidden />
                          Call
                        </a>
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  )
}
