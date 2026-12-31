import type { Metadata } from "next"

import { CampGallerySection } from "@/components/camps/camp-gallery-section"
import { FeaturedDriveSection } from "@/components/camps/featured-drive-section"
import { UpcomingCampsSection } from "@/components/camps/upcoming-camps-section"
import { Footer } from "@/components/footer"
import { HighlightsSection } from "@/components/home/highlights-section"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import { campEventJsonLd, type Camp } from "@/lib/camps"
import { CAMP_PERKS, CAMPS_IMAGES } from "@/lib/camps-content"
import { listUpcomingCamps } from "@/lib/public-camps"
import { SITE } from "@/lib/site-content"

const title = "Blood Donation Camps & Events Near You"
const description =
  "Find upcoming voluntary blood donation camps in Yavatmal and across India. See the date, venue and partner blood bank, get a free health check and an NBTC-aligned donor certificate."

/** Seconds until the page is rebuilt, so finished camps drop off by themselves. */
export const revalidate = 300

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

const jsonLd = (camps: Camp[]) => ({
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
    ...camps.map(campEventJsonLd),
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
})

export default async function CampsPage() {
  const camps = await listUpcomingCamps()
  const featured = camps.find((c) => c.featured)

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
        <PageBanner
          title="Camps & Events"
          breadcrumbs={[{ label: "Camps & Events" }]}
          image={CAMPS_IMAGES.banner}
        />
        {featured ? <FeaturedDriveSection camp={featured} /> : null}
        <HighlightsSection
          overlap={false}
          items={CAMP_PERKS}
          label="What every donor gets"
          className="max-w-7xl pt-8 pb-14 lg:pt-10 lg:pb-20"
        />
        <UpcomingCampsSection
          camps={camps.filter((c) => c !== featured)}
          hasFeatured={Boolean(featured)}
        />
        <CampGallerySection />
      </main>
      <Footer />
    </>
  )
}
