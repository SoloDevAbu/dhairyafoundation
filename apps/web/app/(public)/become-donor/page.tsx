import type { Metadata } from "next"
import Link from "next/link"
import { IconChevronRight } from "@tabler/icons-react"

import { DonorRegistrationForm } from "@/components/become-donor/donor-registration-form"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { SITE } from "@/lib/site-content"

const title = "Become a Voluntary Blood Donor — Register in 3 Minutes"
const description =
  "Register as a voluntary blood donor with Dhairya Foundation. Check your eligibility, choose a nearby camp or partner blood bank, and get alerted when a patient near you needs your blood group."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/become-donor" },
  openGraph: {
    type: "website",
    url: "/become-donor",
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
      "@id": `${SITE.url}/become-donor#webpage`,
      url: `${SITE.url}/become-donor`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
      potentialAction: {
        "@type": "RegisterAction",
        target: `${SITE.url}/become-donor`,
        object: {
          "@type": "Thing",
          name: "Voluntary blood donor registration",
        },
      },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "Become a Donor",
          item: `${SITE.url}/become-donor`,
        },
      ],
    },
  ],
}

export default function BecomeDonorPage() {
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
                Become a Donor
              </li>
            </ol>
          </nav>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            Apply to Become a Voluntary Blood Donor
          </h1>
          <p className="mt-3 text-muted-foreground sm:text-lg">
            Takes under 3 minutes. Your details remain confidential and are used
            only for verified donation coordination.
          </p>

          <div className="mt-8">
            <DonorRegistrationForm />
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
