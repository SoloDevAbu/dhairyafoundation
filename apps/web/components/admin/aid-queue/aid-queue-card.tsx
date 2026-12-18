import Link from "next/link"
import {
  IconArrowRight,
  IconBuildingHospital,
  IconCalendarClock,
  IconFileText,
  IconPhone,
  IconUserCheck,
} from "@tabler/icons-react"

import { Button } from "@workspace/ui/components/button"
import { Progress } from "@workspace/ui/components/progress"
import { cn } from "@workspace/ui/lib/utils"

import {
  AID_STATUS_META,
  CHECKLIST_ITEMS,
  URGENCY_META,
  type AidQueueItem,
} from "@/lib/admin/aid-meta"
import { formatDateTime, formatPhone, timeAgo } from "@/lib/admin/rider-meta"

import { formatValue } from "../format"
import { TonePill } from "../tone-pill"

const inr = (value: number) => formatValue(value, "inr")
const TOTAL_CHECKS = CHECKLIST_ITEMS.length

/** Small label + value pair used in the card's facts grid. */
function Fact({
  label,
  children,
  className,
}: {
  label: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={cn("grid content-start gap-1", className)}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

function DocumentCounts({ item }: { item: AidQueueItem }) {
  const { verified, pending, rejected } = item.documents
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <IconFileText className="size-4 text-muted-foreground" aria-hidden />
      <span className="font-mono tabular-nums">{verified}</span>
      <span className="text-muted-foreground">verified</span>
      {pending > 0 ? (
        <TonePill size="sm" tone="warning">
          {pending} to check
        </TonePill>
      ) : null}
      {rejected > 0 ? (
        <TonePill size="sm" tone="primary">
          {rejected} re-upload
        </TonePill>
      ) : null}
    </span>
  )
}

function ChecklistProgress({ done }: { done: number }) {
  const complete = done === TOTAL_CHECKS
  return (
    <span className="grid gap-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-mono tabular-nums">
          {done}/{TOTAL_CHECKS}
        </span>
        <span
          className={cn(
            "text-xs",
            complete ? "font-semibold text-success" : "text-muted-foreground"
          )}
        >
          {complete ? "Complete" : `${TOTAL_CHECKS - done} left`}
        </span>
      </span>
      <Progress
        value={(done / TOTAL_CHECKS) * 100}
        aria-label={`Checklist ${done} of ${TOTAL_CHECKS} done`}
        className={cn("h-1.5", complete && "[&>div]:bg-success")}
      />
    </span>
  )
}

/** Days since the case last changed; amber after two days, red after five. */
function Waiting({ since, label }: { since: string; label: string }) {
  const days = Math.max(
    0,
    Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000)
  )
  const tone = days >= 5 ? "primary" : days >= 2 ? "warning" : "neutral"
  return (
    <span
      className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
      title={formatDateTime(since)}
    >
      <IconCalendarClock className="size-4" aria-hidden />
      {label}
      <TonePill size="sm" tone={tone}>
        {days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"}`}
      </TonePill>
    </span>
  )
}

type Variant = "verification" | "committee" | "decided"

function nextStep(item: AidQueueItem, variant: Variant) {
  if (variant === "verification") {
    if (item.status === "new")
      return { label: "Start verification", tab: "checklist" }
    if (item.checklistDone === TOTAL_CHECKS)
      return { label: "Route to committee", tab: "committee" }
    return { label: "Continue checklist", tab: "checklist" }
  }
  if (variant === "committee")
    return { label: "Review & decide", tab: "committee" }
  if (item.status === "approved" || item.status === "partially_approved")
    return { label: "Pay hospital", tab: "payment" }
  return { label: "View case", tab: "overview", outline: true }
}

/** One case in the verification or committee queue. */
export function AidQueueCard({
  item,
  variant,
}: {
  item: AidQueueItem
  variant: Variant
}) {
  const status = AID_STATUS_META[item.status]
  const urgency = URGENCY_META[item.urgency]
  const step = nextStep(item, variant)
  const href = `/admin/aid-applications/${item.reference}?tab=${step.tab}`
  const share =
    item.estimate > 0
      ? Math.round((item.amountRequested / item.estimate) * 100)
      : 0
  const perPerson =
    item.familyMembers > 0
      ? Math.round(item.monthlyIncome / item.familyMembers)
      : item.monthlyIncome

  return (
    <article
      className={cn(
        "grid gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-5",
        item.urgency === "critical" && "ring-primary/40"
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <TonePill size="sm" tone={urgency.tone}>
              {urgency.label}
            </TonePill>
            <TonePill size="sm" tone={status.tone}>
              {status.label}
            </TonePill>
            <span className="font-mono text-xs text-muted-foreground">
              {item.reference}
            </span>
          </div>
          <h3 className="truncate text-base font-semibold">
            <Link
              href={href}
              className="underline-offset-4 hover:text-primary hover:underline"
            >
              {item.patient}
            </Link>
          </h3>
          <p className="line-clamp-2 text-sm text-muted-foreground">
            {item.treatment}
          </p>
        </div>
        {variant === "decided" ? (
          item.decidedAt ? (
            <span
              className="text-xs text-muted-foreground"
              title={formatDateTime(item.decidedAt)}
            >
              Decided {timeAgo(item.decidedAt)}
            </span>
          ) : null
        ) : (
          <Waiting
            since={variant === "committee" ? item.updatedAt : item.createdAt}
            label={variant === "committee" ? "With committee" : "Waiting"}
          />
        )}
      </header>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-border/70 py-4 lg:grid-cols-4">
        <Fact label="Hospital">
          <span className="flex items-start gap-1.5">
            <IconBuildingHospital
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <span className="grid min-w-0">
              <span className="truncate">{item.hospital}</span>
              <span className="text-xs text-muted-foreground">
                {item.city} ·{" "}
                {item.admission === "admitted" ? "Admitted" : "Scheduled"}
              </span>
            </span>
          </span>
        </Fact>

        {variant === "verification" ? (
          <>
            <Fact label="Requested">
              <span className="font-mono font-semibold tabular-nums">
                {inr(item.amountRequested)}
              </span>
              <span className="block text-xs text-muted-foreground">
                of {inr(item.estimate)} estimate
              </span>
            </Fact>
            <Fact label="Checklist">
              <ChecklistProgress done={item.checklistDone} />
            </Fact>
            <Fact label="Documents">
              <DocumentCounts item={item} />
            </Fact>
          </>
        ) : variant === "committee" ? (
          <>
            <Fact label="Requested">
              <span className="font-mono font-semibold tabular-nums">
                {inr(item.amountRequested)}
              </span>
              <span className="block text-xs text-muted-foreground">
                {share}% of {inr(item.estimate)} estimate
              </span>
            </Fact>
            <Fact label="Family income">
              <span className="font-mono tabular-nums">
                {inr(item.monthlyIncome)}
              </span>
              <span className="text-muted-foreground"> / month</span>
              <span className="block text-xs text-muted-foreground">
                {item.familyMembers} members · {inr(perPerson)} each
              </span>
            </Fact>
            <Fact label="Verification">
              <span className="flex items-center gap-1.5">
                <IconUserCheck className="size-4 text-success" aria-hidden />
                {item.checklistDone}/{TOTAL_CHECKS} checks
              </span>
              <span className="block text-xs text-muted-foreground">
                {item.verifier ? `by ${item.verifier}` : "No verifier"}
              </span>
            </Fact>
          </>
        ) : (
          <>
            <Fact label="Requested">
              <span className="font-mono tabular-nums">
                {inr(item.amountRequested)}
              </span>
            </Fact>
            <Fact label="Sanctioned">
              {item.approvedAmount ? (
                <span className="font-mono font-semibold text-success tabular-nums">
                  {inr(item.approvedAmount)}
                </span>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </Fact>
            <Fact label="Committee notes">
              <span className="line-clamp-2 text-muted-foreground">
                {item.decisionNotes || "No notes"}
              </span>
            </Fact>
          </>
        )}
      </dl>

      <footer className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <a
            href={`tel:${item.phone}`}
            className="inline-flex items-center gap-1.5 hover:text-primary"
          >
            <IconPhone className="size-4" aria-hidden />
            <span className="font-mono">{formatPhone(item.phone)}</span>
          </a>
          {variant === "verification" ? (
            <span>
              {item.verifier ? `Verifier: ${item.verifier}` : "Not started"}
            </span>
          ) : (
            <span>Received {timeAgo(item.createdAt)}</span>
          )}
        </div>
        <Button
          size="sm"
          variant={step.outline ? "outline" : "default"}
          asChild
        >
          <Link href={href}>
            {step.label}
            <IconArrowRight data-icon="inline-end" aria-hidden />
          </Link>
        </Button>
      </footer>
    </article>
  )
}
