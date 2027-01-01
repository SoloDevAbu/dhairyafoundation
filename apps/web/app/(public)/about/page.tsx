import type { Metadata } from "next"

import { AboutIntroSection } from "@/components/about/about-intro-section"
import { NetworkSection } from "@/components/about/network-section"
import { RegistrationSection } from "@/components/about/registration-section"
import { TeamSection } from "@/components/about/team-section"
import { TestimonialsSection } from "@/components/about/testimonials-section"
import { Footer } from "@/components/footer"
import { HighlightsSection } from "@/components/home/highlights-section"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import { ABOUT_IMAGES, ABOUT_INTRO } from "@/lib/about-content"
import { SITE } from "@/lib/site-content"

const title = "About Us — Voluntary Blood Donor Network"
const description = `${ABOUT_INTRO.description} Learn how our coordinators, partner blood banks and volunteers work together.`

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/about" },
  openGraph: {
    type: "website",
    url: "/about",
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
      "@type": "AboutPage",
      "@id": `${SITE.url}/about#webpage`,
      url: `${SITE.url}/about`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "About Us",
          item: `${SITE.url}/about`,
        },
      ],
    },
  ],
}

export default function AboutPage() {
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
          title="About Us"
          breadcrumbs={[{ label: "About Us" }]}
          image={ABOUT_IMAGES.banner}
        />
        <AboutIntroSection />
        <HighlightsSection overlap={false} />
        <NetworkSection />
        <RegistrationSection />
        <TeamSection />
        <TestimonialsSection />
      </main>
      <Footer />
    </>
  )
}
