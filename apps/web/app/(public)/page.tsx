import type { Metadata } from "next"

import { NGO_REGISTRATION } from "@workspace/shared/constants"

import { CampsSection } from "@/components/home/camps-section"
import { DonorMatchSection } from "@/components/home/donor-match-section"
import { HeroSection } from "@/components/home/hero-section"
import { HighlightsSection } from "@/components/home/highlights-section"
import { HowItWorksSection } from "@/components/home/how-it-works-section"
import { MedicalAidSection } from "@/components/home/medical-aid-section"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { StatsSection } from "@/components/home/stats-section"
import { campEventJsonLd, type Camp } from "@/lib/camps"
import { listUpcomingCamps } from "@/lib/public-camps"
import { SITE, SOCIAL_LINKS } from "@/lib/site-content"

const title = "Donate Blood, Request Blood & Medical Aid in India"

/** Seconds until the page is rebuilt, so finished camps drop off by themselves. */
export const revalidate = 300

export const metadata: Metadata = {
  title,
  description: SITE.description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE.legalName,
    title: `${title} | ${SITE.legalName}`,
    description: SITE.description,
    locale: "en_IN",
  },
  twitter: {
    card: "summary_large_image",
    title: `${title} | ${SITE.legalName}`,
    description: SITE.description,
  },
}

const jsonLd = (camps: Camp[]) => ({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "NGO",
      "@id": `${SITE.url}/#organization`,
      name: SITE.legalName,
      identifier: {
        "@type": "PropertyValue",
        name: "Registration No.",
        value: NGO_REGISTRATION.number,
      },
      url: SITE.url,
      description: SITE.description,
      email: SITE.email,
      address: SITE.postalAddress,
      areaServed: "IN",
      sameAs: SOCIAL_LINKS.filter(({ label }) => label !== "WhatsApp").map(
        ({ href }) => href
      ),
      contactPoint: {
        "@type": "ContactPoint",
        telephone: SITE.helplineE164,
        contactType: "emergency",
        availableLanguage: ["en", "hi"],
        hoursAvailable: "Mo-Su 00:00-23:59",
      },
    },
    ...camps.map(campEventJsonLd),
  ],
})

export default async function HomePage() {
  const camps = await listUpcomingCamps()

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd(camps)).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />
      <main>
        <HeroSection />
        <HighlightsSection />
        <StatsSection />
        <DonorMatchSection />
        <MedicalAidSection />
        <HowItWorksSection />
        <CampsSection camps={camps} />
      </main>
      <Footer />
    </>
  )
}
