import type { Metadata } from "next"

import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { LegalDocument } from "@/components/legal/legal-document"
import { PageBanner } from "@/components/page-banner"
import { PRIVACY_POLICY } from "@/lib/legal-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const path = "/privacy-policy"
const title = "Privacy Policy — How We Protect Donor & Patient Data"
const description =
  "How Dhairya Foundation collects, uses and protects the personal and health data of blood donors, patients, donors and ambulance users, and your rights under India's DPDP Act."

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
      dateModified: PRIVACY_POLICY.lastUpdated,
      publisher: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: PRIVACY_POLICY.title,
          item: `${SITE.url}${path}`,
        },
      ],
    },
  ],
}

export default function PrivacyPolicyPage() {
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
          title={PRIVACY_POLICY.title}
          breadcrumbs={[{ label: PRIVACY_POLICY.title }]}
          image={{ src: HERO_SLIDES[2]!.src, alt: "" }}
        />
        <LegalDocument
          document={PRIVACY_POLICY}
          related={{ label: "Terms of Use", href: "/terms-of-use" }}
        />
      </main>
      <Footer />
    </>
  )
}
