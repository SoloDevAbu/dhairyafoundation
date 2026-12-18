import type { Metadata } from "next"
import Link from "next/link"
import { IconChevronRight } from "@tabler/icons-react"

import { VolunteerForm } from "@/components/become-volunteer/volunteer-form"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { SITE } from "@/lib/site-content"
import { VOLUNTEER_MIN_AGE, VOLUNTEER_STEPS } from "@/lib/volunteer-content"

const title = "Become a Volunteer — Help at Blood Camps & Emergencies"
const description =
  "Volunteer with Dhairya Foundation at blood donation camps, ambulance support, medical aid and awareness drives. Apply online and receive a volunteer certificate by email once approved."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/become-volunteer" },
  openGraph: {
    type: "website",
    url: "/become-volunteer",
    siteName: SITE.legalName,
    title: `${title} | ${SITE.legalName}`,
    description,
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | ${SITE.legalName}`,
    description,
  },
}

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${SITE.url}/become-volunteer#webpage`,
      url: `${SITE.url}/become-volunteer`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
      potentialAction: {
        "@type": "RegisterAction",
        target: `${SITE.url}/become-volunteer`,
        object: { "@type": "Thing", name: "Volunteer application" },
      },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "Become a Volunteer",
          item: `${SITE.url}/become-volunteer`,
        },
      ],
    },
  ],
}

export default function BecomeVolunteerPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />
      <main className="bg-blush">
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:py-14">
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <li>
                <Link href="/" className="hover:text-primary">
                  Home
                </Link>
              </li>
              <li aria-hidden>
                <IconChevronRight className="size-3.5" />
              </li>
              <li aria-current="page" className="font-medium text-primary">
                Become a Volunteer
              </li>
            </ol>
          </nav>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Become a Dhairya Foundation Volunteer
          </h1>
          <p className="mt-3 text-muted-foreground sm:text-lg">
            Give a few hours a month at blood camps, emergencies and awareness
            drives. Volunteers must be {VOLUNTEER_MIN_AGE}+ years old.
          </p>

          <section aria-labelledby="how-it-works" className="mt-8">
            <h2 id="how-it-works" className="sr-only">
              How volunteering works
            </h2>
            <ol className="grid gap-3 sm:grid-cols-3">
              {VOLUNTEER_STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="grid content-start gap-2 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
                >
                  <span className="flex items-center gap-2">
                    <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                      <step.icon className="size-4.5" aria-hidden />
                    </span>
                    <span className="text-xs font-semibold text-muted-foreground">
                      Step {index + 1}
                    </span>
                  </span>
                  <h3 className="font-semibold">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">{step.body}</p>
                </li>
              ))}
            </ol>
          </section>

          <div className="mt-8">
            <VolunteerForm />
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
