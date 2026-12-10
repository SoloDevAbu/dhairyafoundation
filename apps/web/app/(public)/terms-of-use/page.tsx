import type { Metadata } from "next"
import { IconAlertTriangle } from "@tabler/icons-react"

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@workspace/ui/components/alert"

import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { LegalDocument } from "@/components/legal/legal-document"
import { PageBanner } from "@/components/page-banner"
import { TERMS_OF_USE } from "@/lib/legal-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const path = "/terms-of-use"
const title = "Terms of Use — Blood Donation, Aid & Donations"
const description =
  "The terms for using Dhairya Foundation's blood donor network, blood requests, ambulance service, medical aid and online donations, including 80G receipts and refunds."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: path },
  openGraph: {
    type: "website",
    url: path,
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
      "@id": `${SITE.url}${path}#webpage`,
      url: `${SITE.url}${path}`,
      name: `${title} | ${SITE.legalName}`,
      description,
      inLanguage: "en-IN",
      dateModified: TERMS_OF_USE.lastUpdated,
      publisher: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: TERMS_OF_USE.title,
          item: `${SITE.url}${path}`,
        },
      ],
    },
  ],
}

export default function TermsOfUsePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />
      <main>
        <PageBanner
          title={TERMS_OF_USE.title}
          breadcrumbs={[{ label: TERMS_OF_USE.title }]}
          image={{ src: HERO_SLIDES[0]!.src, alt: "" }}
        />
        <LegalDocument
          document={TERMS_OF_USE}
          related={{ label: "Privacy Policy", href: "/privacy-policy" }}
          notice={
            <Alert role="note" className="border-warning/30 bg-warning/10">
              <IconAlertTriangle className="text-warning" aria-hidden />
              <AlertTitle>In a medical emergency</AlertTitle>
              <AlertDescription>
                Call 108 for a government ambulance or go to the nearest
                hospital first. Then call our 24/7 helpline{" "}
                <a
                  href={SITE.helplineHref}
                  className="font-mono font-medium text-primary hover:underline"
                >
                  {SITE.helpline}
                </a>{" "}
                for blood donor support.
              </AlertDescription>
            </Alert>
          }
        />
      </main>
      <Footer />
    </>
  )
}
