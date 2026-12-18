import type { Metadata } from "next"

import {
  CsrCompletedEventsSection,
  CsrCta,
  CsrFaqSection,
  CsrIntro,
  CsrProjectsSection,
  CsrReportsSection,
  CsrSponsorSection,
  CsrWaysSection,
} from "@/components/csr/csr-sections"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import {
  CSR_FAQS,
  CSR_LAST_REVIEWED,
  fyLabel,
  PUBLIC_ANNUAL_REPORTS,
  PUBLIC_CSR_ITEMS,
} from "@/lib/csr-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const path = "/csr"
const pageTitle = "CSR Partnership"
const title = "CSR Partnership — Fund Blood, Ambulance & Medical Aid Projects"
const description =
  "Partner with Dhairya Social Welfare Foundation for your company's CSR. Sponsor blood donation, ambulance access and medical aid projects in Maharashtra, fund by NEFT/RTGS and download annual CSR impact reports."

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
    ...PUBLIC_CSR_ITEMS.filter((i) => i.kind === "event").map((e) => ({
      "@type": "Event",
      name: e.title,
      description: e.goal,
      startDate: e.startDate,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: {
        "@type": "Place",
        name: e.location,
        address: {
          "@type": "PostalAddress",
          addressLocality: e.city,
          addressRegion: "Maharashtra",
          addressCountry: "IN",
        },
      },
      organizer: { "@id": `${SITE.url}/#organization` },
    })),
    ...PUBLIC_ANNUAL_REPORTS.map((r) => ({
      "@type": "DigitalDocument",
      name: `CSR Impact Report ${fyLabel(r.financialYear)}`,
      encodingFormat: "application/pdf",
      url: `${SITE.url}${r.fileUrl}`,
      datePublished: r.uploadedAt,
      publisher: { "@id": `${SITE.url}/#organization` },
    })),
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
        { "@type": "ListItem", position: 2, name: pageTitle, item: `${SITE.url}${path}` },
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
        <CsrWaysSection />
        <CsrProjectsSection />
        <CsrSponsorSection />
        <CsrReportsSection />
        <CsrCompletedEventsSection />
        <CsrFaqSection />
        <CsrCta />
      </main>
      <Footer />
    </>
  )
}
