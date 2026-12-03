import type { Metadata } from "next"

import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { AidApplySection } from "@/components/medical-help/aid-apply-section"
import { AidFaq } from "@/components/medical-help/aid-faq"
import { AidHero } from "@/components/medical-help/aid-hero"
import { AidOverview } from "@/components/medical-help/aid-overview"
import { AID_FAQS } from "@/lib/medical-help-content"
import { SITE } from "@/lib/site-content"

const title = "Medical Emergency Financial Aid — Paid Directly to Hospitals"
const description =
  "Need urgent money for surgery or ICU treatment? Dhairya Foundation verifies your case and pays the hospital directly. Check eligibility, documents needed and apply online or call the 24/7 helpline."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/medical-help" },
  openGraph: {
    type: "website",
    url: "/medical-help",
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
      "@id": `${SITE.url}/medical-help#webpage`,
      url: `${SITE.url}/medical-help`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "FAQPage",
      mainEntity: AID_FAQS.map((faq) => ({
        "@type": "Question",
        name: faq.question,
        acceptedAnswer: { "@type": "Answer", text: faq.answer },
      })),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "Medical Help",
          item: `${SITE.url}/medical-help`,
        },
      ],
    },
  ],
}

export default function MedicalHelpPage() {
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
        <AidHero />
        <AidOverview />
        <AidApplySection />
        <AidFaq />
      </main>
      <Footer />
    </>
  )
}
