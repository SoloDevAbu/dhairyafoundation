import type { Metadata } from "next"

import {
  CsrCta,
  CsrFaqSection,
  CsrIntro,
  CsrSponsorSection,
} from "@/components/csr/csr-sections"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import { CSR_FAQS, CSR_LAST_REVIEWED } from "@/lib/csr-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const path = "/csr"
const pageTitle = "CSR Partnership"
const title = "CSR Partnership — Donate to Blood, Ambulance & Medical Aid"
const description =
  "Donate your company's CSR funds to Dhairya Social Welfare Foundation. Support blood donation, ambulance access and medical aid. Send one short form and pay by NEFT or RTGS."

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
      lastReviewed: CSR_LAST_REVIEWED,
      publisher: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "FAQPage",
      mainEntity: CSR_FAQS.map((faq) => ({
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
          name: pageTitle,
          item: `${SITE.url}${path}`,
        },
      ],
    },
  ],
}

export default function CsrPage() {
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
          image={{ src: HERO_SLIDES[2]!.src, alt: "" }}
        />
        <CsrIntro />
        <CsrSponsorSection />
        <CsrFaqSection />
        <CsrCta />
      </main>
      <Footer />
    </>
  )
}
