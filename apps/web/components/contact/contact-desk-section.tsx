import { Card, CardContent } from "@workspace/ui/components/card"
import { Separator } from "@workspace/ui/components/separator"

import { SectionEyebrow } from "@/components/home/section-heading"
import { CONTACT_DESK } from "@/lib/contact-content"

import { ContactForm } from "./contact-form"

export function ContactDeskSection() {
  return (
    <section aria-labelledby="contact-desk-title" className="bg-blush">
      <div className="mx-auto grid max-w-7xl items-start gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[2fr_3fr] lg:gap-12 lg:py-20">
        <Card className="bg-secondary [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
          <CardContent>
            <SectionEyebrow>{CONTACT_DESK.eyebrow}</SectionEyebrow>
            <h2
              id="contact-desk-title"
              className="mt-2 text-2xl font-bold tracking-tight text-balance sm:text-3xl"
            >
              {CONTACT_DESK.title}
            </h2>
            <p className="mt-3 text-muted-foreground sm:text-base">
              {CONTACT_DESK.description}
            </p>
            <Separator className="my-6" />
            <ul className="space-y-5">
              {CONTACT_DESK.details.map(({ title, icon: Icon, lines }) => (
                <li key={title} className="flex gap-3">
                  <Icon
                    className="mt-0.5 size-5 shrink-0 text-primary"
                    aria-hidden
                  />
                  <div>
                    <h3 className="font-semibold">{title}</h3>
                    {lines.map((line) => (
                      <p key={line} className="mt-1 text-muted-foreground">
                        {line}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <ContactForm />
      </div>
    </section>
  )
}
