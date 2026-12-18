import Image from "next/image"
import Link from "next/link"
import {
  IconBuildingBank,
  IconCalendarEvent,
  IconCertificate,
  IconDownload,
  IconFileTypePdf,
  IconHeartHandshake,
  IconMail,
  IconMapPin,
  IconPhone,
  IconReportAnalytics,
  IconTarget,
  IconUsersGroup,
} from "@tabler/icons-react"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import { Progress } from "@workspace/ui/components/progress"

import { TonePill } from "@/components/admin/tone-pill"
import { SectionHeading } from "@/components/home/section-heading"
import {
  CSR_CONTACT_EMAIL,
  CSR_FAQS,
  CSR_LEGAL_NAME,
  CSR_PROCESS_STEPS,
  CSR_STATUS_META,
  CSR_WAYS,
  type CompletedCsrEvent,
  type CsrItem,
  formatCsrDate,
  formatInrShort,
  fyLabel,
  fyRange,
  PUBLIC_ANNUAL_REPORTS,
  PUBLIC_COMPLETED_EVENTS,
  PUBLIC_CSR_ITEMS,
} from "@/lib/csr-content"
import { SITE } from "@/lib/site-content"

import { SponsorForm } from "./sponsor-form"
import { SponsorLink } from "./sponsor-link"

const WAY_ICONS = [IconHeartHandshake, IconTarget, IconCalendarEvent, IconUsersGroup]

function Section({
  id,
  className,
  children,
}: {
  id: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={`scroll-mt-28 border-t ${className ?? "bg-background"}`}
    >
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">{children}</div>
    </section>
  )
}

export function CsrIntro() {
  return (
    <Section id="csr-intro">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid gap-4">
          <h2 id="csr-intro-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
            Partner with us to keep blood, ambulances and medical aid within reach
          </h2>
          <p className="text-muted-foreground">
            {CSR_LEGAL_NAME} runs a voluntary blood donor network, scheduled
            ambulance access and medical emergency aid in Vidarbha and Pune. Companies
            can direct their CSR spend to this work: fund it as a whole, sponsor one
            project, or host a CSR event with their employees.
          </p>
          <p className="text-muted-foreground">
            Every rupee is received by bank transfer, spent against an agreed budget,
            and reported back with photos, numbers and a utilisation certificate.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild size="lg">
              <a href="#sponsor">
                <IconHeartHandshake aria-hidden /> Become a CSR partner
              </a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#reports">
                <IconReportAnalytics aria-hidden /> Annual impact reports
              </a>
            </Button>
          </div>
        </div>
        <Card className="bg-blush">
          <CardContent className="grid gap-3">
            <h3 className="font-semibold">Why companies choose us</h3>
            <ul className="grid gap-3 text-sm">
              {[
                { icon: IconCertificate, text: "Health care work under Schedule VII, Companies Act 2013" },
                { icon: IconBuildingBank, text: "Funds by NEFT / RTGS only, to the foundation's account" },
                { icon: IconReportAnalytics, text: "Progress reports, utilisation certificate and a yearly impact report" },
                { icon: IconUsersGroup, text: "Employee volunteering at camps and drives" },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-2.5">
                  <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
                  {text}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </Section>
  )
}

export function CsrWaysSection() {
  return (
    <Section id="ways" className="bg-blush">
      <SectionHeading
        id="ways-title"
        eyebrow="Ways to partner"
        title="How Your Company Can Help"
        align="center"
      />
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {CSR_WAYS.map((way, i) => {
          const Icon = WAY_ICONS[i] ?? IconHeartHandshake
          return (
            <li key={way.title}>
              <Card className="h-full">
                <CardContent className="grid gap-3">
                  <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="font-semibold">{way.title}</h3>
                  <p className="text-sm text-muted-foreground">{way.description}</p>
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function CsrItemCard({ item }: { item: CsrItem }) {
  const meta = CSR_STATUS_META[item.status]
  const pct = Math.min(100, Math.round((item.raisedInr / item.budgetInr) * 100))
  const needed = Math.max(0, item.budgetInr - item.raisedInr)
  return (
    <article aria-labelledby={`csr-${item.id}`} className="h-full">
      <Card className="h-full">
        <CardContent className="flex h-full flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-primary uppercase">
              {item.category}
            </span>
            <TonePill tone={meta.tone} size="sm">
              {meta.label}
            </TonePill>
          </div>
          <h4 id={`csr-${item.id}`} className="text-lg leading-snug font-semibold">
            {item.title}
          </h4>
          <dl className="grid gap-2 text-sm">
            <div className="flex gap-2">
              <dt>
                <IconTarget className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span className="sr-only">Goal</span>
              </dt>
              <dd>{item.goal}</dd>
            </div>
            <div className="flex gap-2">
              <dt>
                <IconMapPin className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span className="sr-only">Location</span>
              </dt>
              <dd>
                {item.location}, {item.city}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt>
                <IconCalendarEvent className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span className="sr-only">{item.kind === "event" ? "Event date" : "Planned start"}</span>
              </dt>
              <dd>
                <time dateTime={item.startDate}>{formatCsrDate(item.startDate)}</time>
                {item.kind === "project" ? " (planned start)" : null}
              </dd>
            </div>
          </dl>
          <div className="mt-auto grid gap-2">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span>
                Budget <strong className="font-mono">{formatInrShort(item.budgetInr)}</strong>
              </span>
              <span className="text-muted-foreground">
                {needed > 0 ? `${formatInrShort(needed)} still needed` : "Fully funded"}
              </span>
            </div>
            <Progress value={pct} aria-label={`${pct}% funded`} className="h-2" />
          </div>
          {needed > 0 ? <SponsorLink itemId={item.id} title={item.title} /> : null}
        </CardContent>
      </Card>
    </article>
  )
}

export function CsrProjectsSection() {
  const projects = PUBLIC_CSR_ITEMS.filter((i) => i.kind === "project")
  const events = PUBLIC_CSR_ITEMS.filter((i) => i.kind === "event")
  return (
    <Section id="projects">
      <SectionHeading
        id="projects-title"
        eyebrow="Sponsor a project"
        title="CSR Projects and Events Open for Sponsors"
        description="Fund a project in full or in part, or host one of our CSR events. Budgets include material, staff and reporting costs."
        align="center"
      />
      <div className="mt-10 grid gap-10">
        {[
          { id: "csr-projects", heading: "Projects", list: projects },
          { id: "csr-events", heading: "CSR events", list: events },
        ].map((group) => (
          <div key={group.id} className="grid gap-4">
            <h3 id={group.id} className="text-xl font-semibold">
              {group.heading}
            </h3>
            <ul aria-labelledby={group.id} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {group.list.map((item) => (
                <li key={item.id}>
                  <CsrItemCard item={item} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Section>
  )
}

export function CsrSponsorSection() {
  return (
    <Section id="sponsor" className="bg-blush">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid gap-6">
          <SectionHeading
            id="sponsor-title"
            eyebrow="Sponsor request"
            title="Tell Us What You Would Like to Fund"
            description="Send this short form. Our CSR team replies within 3 working days."
          />
          <Card>
            <CardContent>
              <SponsorForm items={PUBLIC_CSR_ITEMS} />
            </CardContent>
          </Card>
        </div>
        <aside aria-labelledby="next-steps-title" className="grid gap-4">
          <h3 id="next-steps-title" className="text-lg font-semibold">
            What happens next
          </h3>
          <ol className="grid gap-4">
            {CSR_PROCESS_STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary font-mono text-sm font-semibold text-primary-foreground">
                  {i + 1}
                </span>
                <div className="grid gap-1">
                  <h4 className="font-semibold">{step.title}</h4>
                  <p className="text-sm text-muted-foreground">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="rounded-lg bg-background p-3 text-sm ring-1 ring-border">
            <strong>Bank transfers only.</strong> {CSR_LEGAL_NAME} accepts CSR funds
            by NEFT or RTGS to the account named in the signed agreement. If anyone
            asks your company to pay in cash or to a personal account, call{" "}
            <a href={SITE.helplineHref} className="font-semibold text-primary hover:underline">
              {SITE.helpline}
            </a>
            .
          </p>
        </aside>
      </div>
    </Section>
  )
}

export function CsrReportsSection() {
  return (
    <Section id="reports">
      <SectionHeading
        id="reports-title"
        eyebrow="Transparency"
        title="Annual CSR Impact Reports"
        description="One report per financial year (April to March), covering every CSR project and event of that year, funds received and how they were used."
        align="center"
      />
      <ul className="mx-auto mt-10 grid max-w-3xl gap-3">
        {PUBLIC_ANNUAL_REPORTS.map((r) => (
          <li key={r.financialYear}>
            <Card>
              <CardContent className="flex flex-wrap items-center gap-4">
                <span className="grid size-12 place-items-center rounded-lg bg-primary/10 text-primary">
                  <IconFileTypePdf className="size-6" aria-hidden />
                </span>
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <h3 className="font-semibold">CSR Impact Report {fyLabel(r.financialYear)}</h3>
                  <p className="text-sm text-muted-foreground">
                    {fyRange(r.financialYear)} ·{" "}
                    {r.eventsCovered} events · {formatInrShort(r.amountUtilisedInr)} utilised
                    {r.uploadedAt ? (
                      <>
                        {" "}· published <time dateTime={r.uploadedAt}>{formatCsrDate(r.uploadedAt)}</time>
                      </>
                    ) : null}
                  </p>
                </div>
                <Button asChild variant="outline">
                  <a href={r.fileUrl} download={r.fileName} type="application/pdf">
                    <IconDownload aria-hidden /> Download PDF
                    <span className="sr-only"> for {fyLabel(r.financialYear)}</span>
                    {r.fileSizeKb ? (
                      <span className="text-xs text-muted-foreground">
                        ({r.fileSizeKb < 1024 ? `${r.fileSizeKb} KB` : `${(r.fileSizeKb / 1024).toFixed(1)} MB`})
                      </span>
                    ) : null}
                  </a>
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <p className="mx-auto mt-4 max-w-3xl text-center text-sm text-muted-foreground">
        The report for the current financial year is published after the year closes
        on 31 March and the accounts are audited.
      </p>
    </Section>
  )
}

function CompletedEventCard({ event }: { event: CompletedCsrEvent }) {
  const [cover, ...rest] = event.photos
  return (
    <article aria-labelledby={`done-${event.id}`} className="h-full">
      <Card className="h-full overflow-hidden pt-0">
        {cover ? (
          <div className="relative aspect-[16/9]">
            <Image
              src={cover.src}
              alt={cover.alt}
              fill
              sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
            {rest.length > 0 ? (
              <span className="absolute right-2 bottom-2 rounded-full bg-black/65 px-2 py-0.5 text-xs text-white">
                +{rest.length} photo{rest.length > 1 ? "s" : ""}
              </span>
            ) : null}
          </div>
        ) : null}
        <CardContent className="grid gap-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <IconCalendarEvent className="size-3.5" aria-hidden />
              <time dateTime={event.date}>{formatCsrDate(event.date)}</time>
            </span>
            <span className="inline-flex items-center gap-1">
              <IconMapPin className="size-3.5" aria-hidden />
              {event.location}, {event.city}
            </span>
          </p>
          <h3 id={`done-${event.id}`} className="text-lg font-semibold">
            {event.title}
          </h3>
          <p className="text-sm text-muted-foreground">{event.summary}</p>
          <dl className="grid grid-cols-3 gap-2 rounded-lg bg-secondary/60 p-3">
            {event.impact.slice(0, 3).map((m) => (
              <div key={m.label} className="grid gap-0.5 text-center">
                <dd className="order-first font-mono text-lg font-bold text-primary">{m.value}</dd>
                <dt className="text-xs text-muted-foreground">{m.label}</dt>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Sponsored by {event.partner} · in the {fyLabel(event.financialYear)} report
          </p>
        </CardContent>
      </Card>
    </article>
  )
}

export function CsrCompletedEventsSection() {
  return (
    <Section id="impact" className="bg-blush">
      <SectionHeading
        id="impact-title"
        eyebrow="Impact"
        title="Completed CSR Events"
        description="What our partners' funding achieved on the ground."
        align="center"
      />
      <ul className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {PUBLIC_COMPLETED_EVENTS.map((event) => (
          <li key={event.id}>
            <CompletedEventCard event={event} />
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function CsrFaqSection() {
  return (
    <Section id="csr-faq">
      <SectionHeading id="csr-faq-title" eyebrow="FAQ" title="CSR Partnership Questions" align="center" />
      <Accordion type="single" collapsible className="mx-auto mt-8 max-w-3xl">
        {CSR_FAQS.map((faq) => (
          <AccordionItem key={faq.question} value={faq.question}>
            <AccordionTrigger className="text-left text-base">{faq.question}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground">{faq.answer}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </Section>
  )
}

export function CsrCta() {
  return (
    <Section id="csr-contact" className="bg-charcoal text-white">
      <div className="flex flex-col items-center gap-4 text-center">
        <h2 id="csr-contact-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
          Talk to our CSR desk
        </h2>
        <p className="max-w-2xl text-white/80">
          Planning next year&apos;s CSR budget? We can share project proposals,
          budgets and past reports before you decide.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg">
            <a href={`mailto:${CSR_CONTACT_EMAIL}`}>
              <IconMail aria-hidden /> {CSR_CONTACT_EMAIL}
            </a>
          </Button>
          <Button asChild size="lg" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white">
            <a href={SITE.helplineHref}>
              <IconPhone aria-hidden /> {SITE.helpline}
            </a>
          </Button>
          <Button asChild size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white">
            <Link href="/contact">Contact page</Link>
          </Button>
        </div>
      </div>
    </Section>
  )
}

