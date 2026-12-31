import type { Metadata } from "next"

import {
  AmbulanceCta,
  AmbulanceFaqSection,
  AmbulanceIntro,
  CategoriesSection,
  CompareExampleSection,
  HowItWorksSection,
} from "@/components/ambulance/ambulance-sections"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import {
  AMBULANCE_FAQS,
  AMBULANCE_LAST_REVIEWED,
} from "@/lib/ambulance-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const path = "/ambulance"
const pageTitle = "Book an Ambulance"
const title = "Book a Verified Ambulance in Yavatmal, Pune, Nagpur & Amravati"
const description =
  "Schedule a verified ambulance for hospital transfers and treatment visits. Send one request, compare drivers' price per km, facilities and ratings, pick a free time and pay after the trip."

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
      lastReviewed: AMBULANCE_LAST_REVIEWED,
      publisher: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "Service",
      name: "Scheduled ambulance booking",
      serviceType: "Non-emergency ambulance transport",
      provider: { "@id": `${SITE.url}/#organization` },
      areaServed: ["Yavatmal", "Pune", "Nagpur", "Amravati"].map((name) => ({
        "@type": "City",
        name,
        containedInPlace: { "@type": "State", name: "Maharashtra" },
      })),
      description,
    },
    {
      "@type": "FAQPage",
      mainEntity: AMBULANCE_FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        { "@type": "ListItem", position: 2, name: pageTitle, item: `${SITE.url}${path}` },
      ],
    },
  ],
}

export default function AmbulancePage() {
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
          title={pageTitle}
          breadcrumbs={[{ label: pageTitle }]}
          image={{ src: HERO_SLIDES[0]!.src, alt: "" }}
        />
        <AmbulanceIntro />
        <HowItWorksSection />
        <CompareExampleSection />
        <CategoriesSection />
        <AmbulanceFaqSection />
        <AmbulanceCta />
      </main>
      <Footer />
    </>
  )
}
