import Link from "next/link"
import {
  IconActivity,
  IconAlertTriangle,
  IconArrowRight,
  IconBan,
  IconCalendarTime,
  IconCircleCheck,
  IconClockHour4,
  IconDroplet,
  IconGenderFemale,
  IconGlassFull,
  IconHeartbeat,
  IconInfoCircle,
  IconMoodSmile,
  IconPhone,
  IconScale,
  IconStethoscope,
  IconTemperature,
  IconUser,
  IconVaccine,
  IconVirus,
} from "@tabler/icons-react"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import {
  BASIC_CRITERIA,
  DONATION_STEPS,
  ELIGIBILITY_FAQS,
  ELIGIBILITY_SOURCES,
  HEALTH_CHECKS,
  PERMANENT_DEFERRALS,
  TEMPORARY_DEFERRALS,
  USUALLY_OK,
  type BasicCriterion,
} from "@/lib/eligibility-content"
import { SITE } from "@/lib/site-content"

export const ELIGIBILITY_SECTIONS = [
  { id: "basic-criteria", label: "Who can donate" },
  { id: "temporary-deferrals", label: "When to wait" },
  { id: "permanent-deferrals", label: "Who cannot donate" },
  { id: "donation-day", label: "Donation day guide" },
  { id: "eligibility-faq", label: "FAQs" },
] as const

const BASIC_ICONS = [IconUser, IconScale, IconDroplet, IconCalendarTime]
const HEALTH_ICONS = [
  IconHeartbeat,
  IconActivity,
  IconTemperature,
  IconMoodSmile,
]
const GROUP_ICONS: Record<string, typeof IconVirus> = {
  illness: IconVirus,
  procedures: IconStethoscope,
  vaccines: IconVaccine,
  women: IconGenderFemale,
  lifestyle: IconGlassFull,
}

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
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        {children}
      </div>
    </section>
  )
}

function CriteriaCard({
  criterion,
  icon: Icon,
}: {
  criterion: BasicCriterion
  icon: typeof IconUser
}) {
  return (
    <Card className="h-full">
      <CardContent className="space-y-3">
        <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div>
          <h4 className="text-sm text-muted-foreground">{criterion.label}</h4>
          <p className="font-display text-xl font-semibold">
            {criterion.value}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{criterion.note}</p>
      </CardContent>
    </Card>
  )
}

/** Intro under the banner: who the page is for and quick links to each section. */
export function EligibilityIntro() {
  return (
    <div className="bg-blush">
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6">
        <p className="max-w-3xl text-base sm:text-lg">
          Most healthy adults can give blood. Use this guide to check whether
          you can donate today, or how long to wait. It follows the rules set by
          the Government of India and the National Blood Transfusion Council
          (NBTC).
        </p>
        <nav aria-label="On this page">
          <ul className="flex flex-wrap gap-2">
            {ELIGIBILITY_SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="inline-flex rounded-full border bg-background px-4 py-1.5 text-sm font-medium hover:border-primary hover:text-primary"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  )
}

export function BasicCriteriaSection() {
  return (
    <Section id="basic-criteria">
      <SectionHeading
        id="basic-criteria-title"
        eyebrow="Basic criteria"
        title="Who Can Donate Blood"
        description="You need to meet all four of these. The camp team checks them before every donation."
      />
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {BASIC_CRITERIA.map((criterion, index) => (
          <li key={criterion.label}>
            <CriteriaCard criterion={criterion} icon={BASIC_ICONS[index]!} />
          </li>
        ))}
      </ul>

      <h3 className="mt-12 font-display text-xl font-semibold">
        On the day, the doctor also checks
      </h3>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HEALTH_CHECKS.map((criterion, index) => (
          <li key={criterion.label}>
            <CriteriaCard criterion={criterion} icon={HEALTH_ICONS[index]!} />
          </li>
        ))}
      </ul>

      <h3 className="mt-12 font-display text-xl font-semibold">
        Usually not a problem
      </h3>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {USUALLY_OK.map((item) => (
          <li
            key={item.condition}
            className="flex gap-3 rounded-xl border bg-background p-4"
          >
            <IconCircleCheck
              className="mt-0.5 size-5 shrink-0 text-emerald-600"
              aria-hidden
            />
            <p>
              <span className="font-semibold">{item.condition}.</span>{" "}
              <span className="text-muted-foreground">{item.note}</span>
            </p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function TemporaryDeferralsSection() {
  return (
    <Section id="temporary-deferrals" className="bg-blush">
      <SectionHeading
        id="temporary-deferrals-title"
        eyebrow="Temporary deferral"
        title="When You Need to Wait"
        description="These don't stop you for good. Once the waiting period is over, you're welcome to donate."
      />
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        {TEMPORARY_DEFERRALS.map((group) => {
          const Icon = GROUP_ICONS[group.id] ?? IconClockHour4
          return (
            <Card key={group.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Icon className="size-5 text-primary" aria-hidden />
                  <h3>{group.title}</h3>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="divide-y">
                  {group.items.map((item) => (
                    <div
                      key={item.condition}
                      className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0"
                    >
                      <dt className="min-w-0">
                        <span className="font-medium">{item.condition}</span>
                        {item.detail ? (
                          <span className="block text-sm text-muted-foreground">
                            {item.detail}
                          </span>
                        ) : null}
                      </dt>
                      <dd className="shrink-0">
                        <Badge
                          variant="secondary"
                          className="h-auto py-1 text-right whitespace-normal"
                        >
                          <IconClockHour4 aria-hidden />
                          {item.wait}
                        </Badge>
                      </dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </Section>
  )
}

export function PermanentDeferralsSection() {
  return (
    <Section id="permanent-deferrals">
      <SectionHeading
        id="permanent-deferrals-title"
        eyebrow="Permanent deferral"
        title="Who Should Not Donate"
        description="To protect your health and the patient's, people with these conditions should not give blood."
      />
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PERMANENT_DEFERRALS.map((condition) => (
          <li
            key={condition}
            className="flex gap-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4"
          >
            <IconBan
              className="mt-0.5 size-5 shrink-0 text-destructive"
              aria-hidden
            />
            <span>{condition}</span>
          </li>
        ))}
      </ul>
      <Alert className="mt-8">
        <IconInfoCircle aria-hidden />
        <AlertTitle>Can't donate blood? You can still help.</AlertTitle>
        <AlertDescription>
          Bring a friend to a camp, volunteer, or support our medical aid fund.{" "}
          <Link href="/donate" className="font-medium text-primary underline">
            See ways to give
          </Link>
          .
        </AlertDescription>
      </Alert>
    </Section>
  )
}

export function DonationDaySection() {
  return (
    <Section id="donation-day" className="bg-blush">
      <SectionHeading
        id="donation-day-title"
        eyebrow="Instructions"
        title="Your Donation Day Guide"
        description="Simple steps for a safe and comfortable donation."
      />
      <ol className="mt-8 grid gap-6 lg:grid-cols-3">
        {DONATION_STEPS.map((step, index) => (
          <li key={step.title}>
            <Card className="h-full">
              <CardHeader>
                <CardTitle className="flex items-center gap-3 text-lg">
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary font-mono text-sm text-primary-foreground">
                    {index + 1}
                  </span>
                  <h3>{step.title}</h3>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-3">
                  {step.points.map((point) => (
                    <li key={point} className="flex gap-2.5 text-sm">
                      <IconCircleCheck
                        className="mt-0.5 size-4 shrink-0 text-primary"
                        aria-hidden
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </li>
        ))}
      </ol>
      <Alert variant="destructive" className="mt-8 bg-background">
        <IconAlertTriangle aria-hidden />
        <AlertTitle>Please be honest on the health form</AlertTitle>
        <AlertDescription>
          Some infections don't show up in tests for weeks. If you think your
          blood may not be safe, tell the doctor privately. Your answers are
          kept confidential.
        </AlertDescription>
      </Alert>
    </Section>
  )
}

export function EligibilityFaqSection() {
  return (
    <Section id="eligibility-faq">
      <div className="mx-auto max-w-3xl">
        <SectionHeading
          id="eligibility-faq-title"
          eyebrow="FAQs"
          title="Common Questions"
          align="center"
        />
        <Card className="mt-8">
          <CardContent>
            <Accordion type="single" collapsible defaultValue="faq-0">
              {ELIGIBILITY_FAQS.map((faq, index) => (
                <AccordionItem key={faq.question} value={`faq-${index}`}>
                  <AccordionTrigger className="py-4 text-base font-semibold hover:no-underline">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 text-muted-foreground">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      </div>
    </Section>
  )
}

/** Closing call to action, the medical disclaimer and the sources used. */
export function EligibilityCta({ lastReviewed }: { lastReviewed: string }) {
  return (
    <section
      aria-labelledby="eligibility-cta-title"
      className="border-t bg-blush"
    >
      <div className="mx-auto max-w-7xl space-y-8 px-4 py-14 sm:px-6 lg:py-20">
        <Card className="border-primary/20">
          <CardContent className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <h2
                id="eligibility-cta-title"
                className="font-display text-2xl font-semibold"
              >
                Ready to save a life?
              </h2>
              <p className="text-muted-foreground">
                Register in 3 minutes. Not sure about a condition or medicine?
                Call us and we'll check before you travel.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href="/become-donor">
                  Become a Donor
                  <IconArrowRight data-icon="inline-end" aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href={SITE.helplineHref}>
                  <IconPhone data-icon="inline-start" aria-hidden />
                  {SITE.helpline}
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3 text-sm text-muted-foreground">
          <p>
            <strong className="text-foreground">Medical note:</strong> this page
            is general guidance, not medical advice. The medical officer at the
            blood centre makes the final decision after checking you on the day.
            Last reviewed{" "}
            <time dateTime={lastReviewed}>
              {new Date(`${lastReviewed}T00:00:00+05:30`).toLocaleDateString(
                "en-IN",
                {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "Asia/Kolkata",
                }
              )}
            </time>
            .
          </p>
          <div>
            <p className="font-medium text-foreground">Based on</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {ELIGIBILITY_SOURCES.map((source) => (
                <li key={source}>{source}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}
