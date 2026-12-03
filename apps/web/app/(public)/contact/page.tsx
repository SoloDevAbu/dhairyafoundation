import type { Metadata } from "next"

import { ContactChannels } from "@/components/contact/contact-channels"
import { ContactDeskSection } from "@/components/contact/contact-desk-section"
import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { PageBanner } from "@/components/page-banner"
import { CONTACT_DESK, CONTACT_EMAIL } from "@/lib/contact-content"
import { HERO_SLIDES, SITE } from "@/lib/site-content"

const title = "Contact Us — Blood Desk & 24/7 Helpline"
const description = `Call our 24/7 helpline ${SITE.helpline}, email ${CONTACT_EMAIL} or visit the Yavatmal Coordination Desk. ${CONTACT_DESK.description}`

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/contact" },
  openGraph: {
    type: "website",
    url: "/contact",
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
      "@type": "ContactPage",
      "@id": `${SITE.url}/contact#webpage`,
      url: `${SITE.url}/contact`,
      name: `${title} | ${SITE.legalName}`,
      description,
      about: { "@id": `${SITE.url}/#organization` },
    },
    {
      "@type": "NGO",
      "@id": `${SITE.url}/#organization`,
      name: SITE.legalName,
      url: SITE.url,
      email: CONTACT_EMAIL,
      telephone: `+91-${SITE.helpline}`,
      address: {
        "@type": "PostalAddress",
        streetAddress: "Civil Lines, Near VNMC Hospital",
        addressLocality: "Yavatmal",
        postalCode: "445001",
        addressRegion: "Maharashtra",
        addressCountry: "IN",
      },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE.url },
        {
          "@type": "ListItem",
          position: 2,
          name: "Contact",
          item: `${SITE.url}/contact`,
        },
      ],
    },
  ],
}

export default function ContactPage() {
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
          title="Contact"
          breadcrumbs={[{ label: "Contact" }]}
          image={{ src: HERO_SLIDES[1]!.src, alt: "" }}
        />
        <ContactChannels />
        <ContactDeskSection />
      </main>
      <Footer />
    </>
  )
}
