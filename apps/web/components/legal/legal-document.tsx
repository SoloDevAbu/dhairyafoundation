import Link from "next/link"
import {
  IconCircleCheck,
  IconFileText,
  IconMail,
  IconMapPin,
  IconPhone,
} from "@tabler/icons-react"

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"
import { Separator } from "@workspace/ui/components/separator"

import type {
  LegalDocument as LegalDocumentData,
  LegalSubsection,
} from "@/lib/legal-content"
import { GRIEVANCE_OFFICER } from "@/lib/legal-content"

type LegalDocumentProps = {
  document: LegalDocumentData
  /** Shown under the article, e.g. a link to the other legal page. */
  related: { label: string; href: string }
  /** Optional callout above the summary, e.g. an emergency notice. */
  notice?: React.ReactNode
}

function formatDate(iso: string) {
  return new Date(`${iso}T00:00:00+05:30`).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  })
}

function Paragraphs({ paragraphs }: { paragraphs?: string[] }) {
  return paragraphs?.map((text) => (
    <p key={text} className="text-muted-foreground">
      {text}
    </p>
  ))
}

function BulletList({ items }: { items?: string[] }) {
  if (!items?.length) return null
  return (
    <ul className="list-disc space-y-2 pl-5 text-muted-foreground marker:text-primary">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

function Subsection({ subsection }: { subsection: LegalSubsection }) {
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">{subsection.title}</h3>
      <Paragraphs paragraphs={subsection.paragraphs} />
      <BulletList items={subsection.items} />
    </div>
  )
}

/** Long-form legal page body: summary card, table of contents, numbered sections and grievance contact. */
export function LegalDocument({
  document,
  related,
  notice,
}: LegalDocumentProps) {
  const { sections, summary, intro, lastUpdated } = document
  const contactId = "grievance-officer"

  return (
    <div className="bg-blush">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:py-16">
        <aside className="hidden lg:block">
          <nav
            aria-label="On this page"
            className="sticky top-24 rounded-xl border bg-background p-5"
          >
            <p className="text-xs font-semibold tracking-wider text-primary uppercase">
              On this page
            </p>
            <ol className="mt-4 space-y-2 text-sm">
              {sections.map((section, index) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="flex gap-2 text-muted-foreground hover:text-foreground"
                  >
                    <span className="w-5 shrink-0 font-mono text-xs leading-5">
                      {index + 1}.
                    </span>
                    {section.title}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href={`#${contactId}`}
                  className="flex gap-2 text-muted-foreground hover:text-foreground"
                >
                  <span className="w-5 shrink-0 font-mono text-xs leading-5">
                    {sections.length + 1}.
                  </span>
                  Grievance Officer
                </a>
              </li>
            </ol>
          </nav>
        </aside>

        <article className="min-w-0 space-y-8">
          <header className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Last updated:{" "}
              <time
                dateTime={lastUpdated}
                className="font-medium text-foreground"
              >
                {formatDate(lastUpdated)}
              </time>
            </p>
            {intro.map((text) => (
              <p key={text} className="text-base sm:text-lg">
                {text}
              </p>
            ))}
          </header>

          {notice}

          <Card className="border-primary/20">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <IconFileText className="size-5 text-primary" aria-hidden />
                {summary.title}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-3 sm:grid-cols-2">
                {summary.points.map((point) => (
                  <li key={point} className="flex gap-2.5 text-sm">
                    <IconCircleCheck
                      className="mt-0.5 size-4 shrink-0 text-success"
                      aria-hidden
                    />
                    {point}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-10 py-2 leading-relaxed">
              {sections.map((section, index) => (
                <section
                  key={section.id}
                  id={section.id}
                  aria-labelledby={`${section.id}-title`}
                  className="scroll-mt-24 space-y-3"
                >
                  <h2
                    id={`${section.id}-title`}
                    className="text-xl font-bold tracking-tight sm:text-2xl"
                  >
                    <span className="mr-2 text-primary">{index + 1}.</span>
                    {section.title}
                  </h2>
                  <Paragraphs paragraphs={section.paragraphs} />
                  <BulletList items={section.items} />
                  {section.subsections?.length ? (
                    <div className="space-y-5 pt-1">
                      {section.subsections.map((subsection) => (
                        <Subsection
                          key={subsection.title}
                          subsection={subsection}
                        />
                      ))}
                    </div>
                  ) : null}
                </section>
              ))}

              <Separator />

              <section
                id={contactId}
                aria-labelledby={`${contactId}-title`}
                className="scroll-mt-24 space-y-3"
              >
                <h2
                  id={`${contactId}-title`}
                  className="text-xl font-bold tracking-tight sm:text-2xl"
                >
                  <span className="mr-2 text-primary">
                    {sections.length + 1}.
                  </span>
                  Grievance Officer
                </h2>
                <p className="text-muted-foreground">
                  For questions, requests about your data or complaints, contact
                  our Grievance Officer. We acknowledge complaints within 24
                  hours and aim to resolve them within 15 days.
                </p>
                <address className="grid gap-3 rounded-lg bg-muted/60 p-5 text-sm not-italic sm:grid-cols-2">
                  <p className="font-semibold sm:col-span-2">
                    {GRIEVANCE_OFFICER.name}
                  </p>
                  <a
                    href={`mailto:${GRIEVANCE_OFFICER.email}`}
                    className="flex items-center gap-2 hover:text-primary"
                  >
                    <IconMail className="size-4 text-primary" aria-hidden />
                    {GRIEVANCE_OFFICER.email}
                  </a>
                  <a
                    href={`tel:${GRIEVANCE_OFFICER.phone.replace(/[^\d+]/g, "")}`}
                    className="flex items-center gap-2 font-mono hover:text-primary"
                  >
                    <IconPhone className="size-4 text-primary" aria-hidden />
                    {GRIEVANCE_OFFICER.phone}
                  </a>
                  <span className="flex items-start gap-2 sm:col-span-2">
                    <IconMapPin
                      className="mt-0.5 size-4 shrink-0 text-primary"
                      aria-hidden
                    />
                    {GRIEVANCE_OFFICER.address} · {GRIEVANCE_OFFICER.hours}
                  </span>
                </address>
              </section>
            </CardContent>
          </Card>

          <p className="text-sm text-muted-foreground">
            See also our{" "}
            <Link
              href={related.href}
              className="font-medium text-primary hover:underline"
            >
              {related.label}
            </Link>{" "}
            or{" "}
            <Link
              href="/contact"
              className="font-medium text-primary hover:underline"
            >
              contact us
            </Link>{" "}
            with any questions.
          </p>
        </article>
      </div>
    </div>
  )
}
