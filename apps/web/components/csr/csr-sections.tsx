import Link from "next/link"
import {
  IconAmbulance,
  IconBuildingBank,
  IconCertificate,
  IconDroplet,
  IconFirstAidKit,
  IconHeartHandshake,
  IconMail,
  IconPhone,
} from "@tabler/icons-react"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@workspace/ui/components/accordion"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"

import { SectionHeading } from "@/components/home/section-heading"
import {
  CSR_CONTACT_EMAIL,
  CSR_FAQS,
  CSR_LEGAL_NAME,
  CSR_PROCESS_STEPS,
} from "@/lib/csr-content"
import { SITE } from "@/lib/site-content"

import { SponsorForm } from "./sponsor-form"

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

export function CsrIntro() {
  return (
    <Section id="csr-intro">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid gap-4">
          <h2
            id="csr-intro-title"
            className="text-2xl font-bold tracking-tight sm:text-3xl"
          >
            Support blood, ambulance and medical aid with your company&apos;s
            CSR
          </h2>
          <p className="text-muted-foreground">
            {CSR_LEGAL_NAME} runs a voluntary blood donor network, scheduled
            ambulance access and medical emergency aid. Your company can donate
            its CSR funds to this work.
          </p>
          <p className="text-muted-foreground">
            Send one short form. Our team calls you, shares the documents you
            need, and your company pays by bank transfer.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Button asChild size="lg">
              <a href="#sponsor">
                <IconHeartHandshake aria-hidden /> Donate as a company
              </a>
            </Button>
          </div>
        </div>
        <Card className="bg-blush">
          <CardContent className="grid gap-3">
            <h3 className="font-semibold">What your donation supports</h3>
            <ul className="grid gap-3 text-sm">
              {[
                { icon: IconDroplet, text: "Voluntary blood donation" },
                { icon: IconAmbulance, text: "Ambulance access for patients" },
                {
                  icon: IconFirstAidKit,
                  text: "Medical aid for families in need",
                },
                {
                  icon: IconCertificate,
                  text: "Health care work under Schedule VII, Companies Act 2013",
                },
                {
                  icon: IconBuildingBank,
                  text: "Paid by NEFT / RTGS only, to the foundation's account",
                },
              ].map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-2.5">
                  <Icon
                    className="mt-0.5 size-5 shrink-0 text-primary"
                    aria-hidden
                  />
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

export function CsrSponsorSection() {
  return (
    <Section id="sponsor" className="bg-blush">
      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="grid gap-6">
          <SectionHeading
            id="sponsor-title"
            eyebrow="Company donation"
            title="Donate as a Company"
            description="Fill in this short form and our team will contact you."
          />
          <Card>
            <CardContent>
              <SponsorForm />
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
                  <p className="text-sm text-muted-foreground">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          <p className="rounded-lg bg-background p-3 text-sm ring-1 ring-border">
            <strong>Bank transfers only.</strong> {CSR_LEGAL_NAME} accepts CSR
            funds by NEFT or RTGS to its own bank account. If anyone asks your
            company to pay in cash or to a personal account, call{" "}
            <a
              href={SITE.helplineHref}
              className="font-semibold text-primary hover:underline"
            >
              {SITE.helpline}
            </a>
            .
          </p>
        </aside>
      </div>
    </Section>
  )
}

export function CsrFaqSection() {
  return (
    <Section id="csr-faq">
      <SectionHeading
        id="csr-faq-title"
        eyebrow="FAQ"
        title="CSR Donation Questions"
        align="center"
      />
      <Accordion type="single" collapsible className="mx-auto mt-8 max-w-3xl">
        {CSR_FAQS.map((faq) => (
          <AccordionItem key={faq.question} value={faq.question}>
            <AccordionTrigger className="text-left text-base">
              {faq.question}
            </AccordionTrigger>
            <AccordionContent className="text-muted-foreground">
              {faq.answer}
            </AccordionContent>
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
        <h2
          id="csr-contact-title"
          className="text-2xl font-bold tracking-tight sm:text-3xl"
        >
          Prefer to talk first?
        </h2>
        <p className="max-w-2xl text-white/80">
          Call or email us with any question about donating your company&apos;s
          CSR funds.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild size="lg">
            <a href={`mailto:${CSR_CONTACT_EMAIL}`}>
              <IconMail aria-hidden /> {CSR_CONTACT_EMAIL}
            </a>
          </Button>
          <Button
            asChild
            size="lg"
            variant="outline"
            className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"
          >
            <a href={SITE.helplineHref}>
              <IconPhone aria-hidden /> {SITE.helpline}
            </a>
          </Button>
          <Button
            asChild
            size="lg"
            variant="ghost"
            className="text-white hover:bg-white/10 hover:text-white"
          >
            <Link href="/contact">Contact page</Link>
          </Button>
        </div>
      </div>
    </Section>
  )
}
