import type { Metadata } from "next"
import Link from "next/link"
import { IconChevronRight } from "@tabler/icons-react"

import { Footer } from "@/components/footer"
import { SiteHeader } from "@/components/home/site-header"
import { BloodRequestForm } from "@/components/request-blood/blood-request-form"
import { VoiceSupportCard } from "@/components/request-blood/voice-support-card"
import { SITE } from "@/lib/site-content"

const title = "Emergency Blood Request — Find Donors Near You"
const description = `Submit patient details for an emergency blood request. Our 24/7 coordination team verifies your request and contacts matching voluntary donors near you. Helpline ${SITE.helpline}.`

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/request-blood" },
  openGraph: {
    type: "website",
    url: "/request-blood",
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
      "@id": `${SITE.url}/request-blood#webpage`,
      url: `${SITE.url}/request-blood`,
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
          name: "Request Blood",
          item: `${SITE.url}/request-blood`,
        },
      ],
    },
  ],
}

export default function RequestBloodPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <SiteHeader />
      <main className="bg-blush">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <li>
                <Link href="/" className="hover:text-primary">
                  Home
                </Link>
              </li>
              <li aria-hidden>
                <IconChevronRight className="size-3.5" />
              </li>
              <li aria-current="page" className="font-medium text-primary">
                Request Blood
              </li>
            </ol>
          </nav>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Emergency Blood Request
          </h1>
          <p className="mt-3 max-w-2xl text-muted-foreground sm:text-lg">
            Submit patient details below. Our 24/7 coordination team verifies
            your request and contacts matching donors near you.
          </p>

          {/* The call card comes first on phones and tablets, so help is one
              tap away; on desktop it moves to a sticky sidebar. */}
          <div className="mt-6 grid items-start gap-6 sm:mt-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8 xl:grid-cols-[minmax(0,1fr)_380px]">
            <aside
              aria-label="Emergency voice support"
              className="grid gap-6 lg:sticky lg:top-32 lg:order-last"
            >
              <VoiceSupportCard />
            </aside>
            <BloodRequestForm />
          </div>
        </div>
      </main>
      <Footer />
    </>
  )
}
