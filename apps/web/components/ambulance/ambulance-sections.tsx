import Link from "next/link"
import {
  IconAlertTriangle,
  IconAmbulance,
  IconCalendarTime,
  IconCash,
  IconMapPin,
  IconMapRoute,
  IconPhone,
  IconSend,
  IconShieldCheck,
  IconUsersGroup,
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
import { Card, CardContent } from "@workspace/ui/components/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"

import { SectionHeading } from "@/components/home/section-heading"
import {
  AMBULANCE_CATEGORIES,
  AMBULANCE_FAQS,
  BOOKING_STEPS,
  EXAMPLE_QUOTES,
  EXAMPLE_ROUTE,
} from "@/lib/ambulance-content"
import { SITE } from "@/lib/site-content"

const STEP_ICONS = [IconMapPin, IconSend, IconUsersGroup, IconCalendarTime, IconMapRoute]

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

/** Intro with the emergency disclaimer up front. */
export function AmbulanceIntro() {
  return (
    <Section id="ambulance-intro">
      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid gap-4">
          <h2 id="ambulance-intro-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
            Book a verified ambulance at a price you choose
          </h2>
          <p className="text-muted-foreground">
            Planned hospital trips are stressful enough. With the Dhairya Foundation app
            you send one request, see which verified drivers can help, compare their
            prices and facilities, and pick the driver and time that suit you. No
            middleman decides for you, and you pay only after the trip.
          </p>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {[
              { icon: IconShieldCheck, text: "Every driver and ambulance verified" },
              { icon: IconCash, text: "Pay after the trip · no base fare" },
              { icon: IconMapRoute, text: "Shortest road route, tracked live" },
              { icon: IconCalendarTime, text: "Book up to 30 days ahead" },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2">
                <Icon className="size-5 shrink-0 text-primary" aria-hidden />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <Alert variant="destructive">
          <IconAlertTriangle aria-hidden />
          <AlertTitle>Medical emergency?</AlertTitle>
          <AlertDescription>
            <p>
              This service is for scheduled journeys. For an emergency, call{" "}
              <a href="tel:108" className="font-semibold underline">108</a> or{" "}
              <a href="tel:112" className="font-semibold underline">112</a> now.
            </p>
          </AlertDescription>
        </Alert>
      </div>
    </Section>
  )
}

export function HowItWorksSection() {
  return (
    <Section id="how-it-works" className="bg-blush">
      <SectionHeading id="how-it-works-title" eyebrow="How it works" title="Five Steps From Request to Ride" align="center" />
      <ol className="mt-10 grid gap-4 md:grid-cols-5">
        {BOOKING_STEPS.map((step, i) => {
          const Icon = STEP_ICONS[i] ?? IconAmbulance
          return (
            <li key={step.title}>
              <Card className="h-full">
                <CardContent className="grid gap-3">
                  <div className="flex items-center justify-between">
                    <span className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
                      <Icon className="size-5" aria-hidden />
                    </span>
                    <span className="font-mono text-sm text-muted-foreground">0{i + 1}</span>
                  </div>
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">{step.description}</p>
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ol>
    </Section>
  )
}

/** Worked example of the comparison the user sees in the app. */
export function CompareExampleSection() {
  return (
    <Section id="compare">
      <SectionHeading
        id="compare-title"
        eyebrow="Transparent pricing"
        title="Compare Before You Choose"
        description={`Example: ${EXAMPLE_ROUTE.from} to ${EXAMPLE_ROUTE.to}, ${EXAMPLE_ROUTE.km} km by road. Fare = km × the driver's rate. Names are illustrative.`}
        align="center"
      />
      <Card className="mx-auto mt-8 max-w-4xl">
        <CardContent className="overflow-x-auto">
          <Table>
            <caption className="sr-only">Example driver quotes for a {EXAMPLE_ROUTE.km} km trip</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Driver</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Facilities</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Total fare</TableHead>
                <TableHead>Rating</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {EXAMPLE_QUOTES.map((q, i) => (
                <TableRow key={q.driver}>
                  <TableCell className="font-medium">
                    {q.driver}
                    {i === 0 ? <Badge variant="secondary" className="ml-2">Lowest price</Badge> : null}
                  </TableCell>
                  <TableCell>{q.category}</TableCell>
                  <TableCell className="text-muted-foreground">{q.facilities}</TableCell>
                  <TableCell className="text-right font-mono">₹{q.rate}/km</TableCell>
                  <TableCell className="text-right font-mono font-semibold">
                    ₹{(q.rate * EXAMPLE_ROUTE.km).toLocaleString("en-IN")}
                  </TableCell>
                  <TableCell>{q.rating}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </Section>
  )
}

export function CategoriesSection() {
  return (
    <Section id="ambulance-types" className="bg-blush">
      <SectionHeading id="ambulance-types-title" eyebrow="Ambulance types" title="Pick the Care Level You Need" align="center" />
      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {AMBULANCE_CATEGORIES.map((c) => (
          <Card key={c.name}>
            <CardContent className="grid gap-2">
              <IconAmbulance className="size-7 text-primary" aria-hidden />
              <h3 className="text-lg font-semibold">{c.name}</h3>
              <p className="text-sm text-muted-foreground">{c.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="mx-auto mt-6 max-w-2xl text-center text-sm text-muted-foreground">
        A type alone does not promise equipment. The app shows each ambulance&apos;s
        facilities only after our team verifies them.
      </p>
    </Section>
  )
}

export function AmbulanceFaqSection() {
  return (
    <Section id="ambulance-faq">
      <div className="mx-auto max-w-3xl">
        <SectionHeading id="ambulance-faq-title" eyebrow="FAQs" title="Common Questions" align="center" />
        <Card className="mt-8">
          <CardContent>
            <Accordion type="single" collapsible defaultValue="faq-0">
              {AMBULANCE_FAQS.map((faq, index) => (
                <AccordionItem key={faq.question} value={`faq-${index}`}>
                  <AccordionTrigger className="py-4 text-base font-semibold hover:no-underline">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 text-muted-foreground">{faq.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      </div>
    </Section>
  )
}

export function AmbulanceCta() {
  return (
    <section aria-labelledby="ambulance-cta-title" className="border-t bg-blush">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
        <Card className="border-primary/20">
          <CardContent className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="grid gap-2">
              <h2 id="ambulance-cta-title" className="text-2xl font-bold tracking-tight">
                Book from the Dhairya Foundation app
              </h2>
              <p className="text-muted-foreground">
                Ambulance booking is available in our Android app. Need help booking?
                Our coordination desk will guide you.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <a href={SITE.helplineHref}>
                  <IconPhone aria-hidden /> Call {SITE.helpline}
                </a>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/contact">Contact us</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
