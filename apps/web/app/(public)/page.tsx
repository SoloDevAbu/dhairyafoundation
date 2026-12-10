import type { Metadata } from "next"

import { CampsSection } from "@/components/home/camps-section"
import { DonorMatchSection } from "@/components/home/donor-match-section"
import { HeroSection } from "@/components/home/hero-section"
import { HighlightsSection } from "@/components/home/highlights-section"
import { HowItWorksSection } from "@/components/home/how-it-works-section"
import { MedicalAidSection } from "@/components/home/medical-aid-section"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { StatsSection } from "@/components/home/stats-section"
import { SITE, SOCIAL_LINKS, UPCOMING_CAMPS } from "@/lib/site-content"

const title = "Donate Blood, Request Blood & Medical Aid in India"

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

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "NGO",
      "@id": `${SITE.url}/#organization`,
      name: SITE.legalName,
      url: SITE.url,
      description: SITE.description,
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
    ...UPCOMING_CAMPS.map((camp) => ({
      "@type": "Event",
      name: camp.name,
      startDate: camp.startDate,
      endDate: camp.endDate,
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      eventStatus: "https://schema.org/EventScheduled",
      isAccessibleForFree: true,
      location: {
        "@type": "Place",
        name: camp.name,
        address: {
          "@type": "PostalAddress",
          streetAddress: camp.address,
          addressLocality: camp.city,
          addressCountry: "IN",
        },
      },
      organizer: { "@id": `${SITE.url}/#organization` },
    })),
  ],
}

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\u003c"),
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
        <CampsSection />
      </main>
      <Footer />
    </>
  )
}
