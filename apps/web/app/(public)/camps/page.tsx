import type { Metadata } from "next"

import { CampGallerySection } from "@/components/camps/camp-gallery-section"
import { FeaturedDriveSection } from "@/components/camps/featured-drive-section"
import { UpcomingCampsSection } from "@/components/camps/upcoming-camps-section"
import { Footer } from "@/components/footer"
import { HighlightsSection } from "@/components/home/highlights-section"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import {
  CAMP_PERKS,
  CAMPS,
  CAMPS_IMAGES,
  FEATURED_DRIVE,
} from "@/lib/camps-content"
import { SITE } from "@/lib/site-content"

const title = "Blood Donation Camps & Events Near You"
const description =
  "Find upcoming voluntary blood donation camps in Yavatmal, New Delhi and across India. Pre-register a slot, get a free health check and an NBTC-aligned donor certificate."

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/camps" },
  openGraph: {
    type: "website",
    url: "/camps",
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

const events = [
  {
    name: FEATURED_DRIVE.title,
    description: FEATURED_DRIVE.description,
    startDate: FEATURED_DRIVE.startDate,
    endDate: FEATURED_DRIVE.endDate,
    venue: FEATURED_DRIVE.venue,
    address: FEATURED_DRIVE.venue,
    city: FEATURED_DRIVE.city,
  },
  ...CAMPS.map((camp) => ({
    name: camp.name,
    description: `Voluntary blood donation camp with ${camp.partner}.`,
    startDate: camp.startDate,
    endDate: camp.endDate,
    venue: camp.address,
    address: camp.address,
    city: camp.city,
  })),
]

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "CollectionPage",
      "@id": `${SITE.url}/camps#webpage`,
      url: `${SITE.url}/camps`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
    },
    ...events.map((event) => ({
      "@type": "Event",
      name: event.name,
      description: event.description,
      startDate: event.startDate,
      endDate: event.endDate,
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      eventStatus: "https://schema.org/EventScheduled",
      isAccessibleForFree: true,
      location: {
        "@type": "Place",
        name: event.venue,
        address: {
          "@type": "PostalAddress",
          streetAddress: event.address,
          addressLocality: event.city,
          addressCountry: "IN",
        },
      },
      organizer: { "@id": `${SITE.url}/#organization` },
    })),
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "Camps & Events",
          item: `${SITE.url}/camps`,
        },
      ],
    },
  ],
}

export default function CampsPage() {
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
          title="Camps & Events"
          breadcrumbs={[{ label: "Camps & Events" }]}
          image={CAMPS_IMAGES.banner}
        />
        <FeaturedDriveSection />
        <HighlightsSection
          overlap={false}
          items={CAMP_PERKS}
          label="What every donor gets"
          className="max-w-7xl pt-8 pb-14 lg:pt-10 lg:pb-20"
        />
        <UpcomingCampsSection />
        <CampGallerySection />
      </main>
      <Footer />
    </>
  )
}
