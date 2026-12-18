import type { Metadata } from "next"

import {
  BasicCriteriaSection,
  DonationDaySection,
  EligibilityCta,
  EligibilityFaqSection,
  EligibilityIntro,
  PermanentDeferralsSection,
  TemporaryDeferralsSection,
} from "@/components/eligibility/eligibility-sections"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import {
  ELIGIBILITY_FAQS,
  ELIGIBILITY_LAST_REVIEWED,
} from "@/lib/eligibility-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const path = "/donor-eligibility"
const pageTitle = "Donor Eligibility"
const title = "Blood Donor Eligibility in India — Who Can Donate Blood"
const description =
  "Can you donate blood? Check age (18–65), weight (45 kg+), haemoglobin (12.5 g/dL), donation gap, waiting periods after tattoos, surgery, vaccines or illness, and tips for donation day, as per NBTC guidelines."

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
      lastReviewed: ELIGIBILITY_LAST_REVIEWED,
      publisher: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "FAQPage",
      mainEntity: ELIGIBILITY_FAQS.map((faq) => ({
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

export default function DonorEligibilityPage() {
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
        <EligibilityIntro />
        <BasicCriteriaSection />
        <TemporaryDeferralsSection />
        <PermanentDeferralsSection />
        <DonationDaySection />
        <EligibilityFaqSection />
        <EligibilityCta lastReviewed={ELIGIBILITY_LAST_REVIEWED} />
      </main>
      <Footer />
    </>
  )
}
